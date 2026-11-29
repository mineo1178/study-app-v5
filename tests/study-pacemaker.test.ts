import { describe, expect, it } from 'vitest';
import { scheduleFixture, scheduleTask } from './schedule-fixture';
import { emptyPlan, type PlanningTask } from '../src/planning/model';
import { oldItem } from '../src/planning/official-schedule';
import { nextSavedStudy, todayStudyChoices } from '../src/planning/study-pacemaker';
import type { TutorPhase } from '../src/planning/tutor-workflow';

const today = '2026-11-29';
const yesterday = '2026-11-28';
const tomorrow = '2026-11-30';
const now = Date.parse(today + 'T09:00:00+09:00');
const task = (id: string, props: Partial<PlanningTask> = {}): PlanningTask => ({
  ...scheduleTask, id, unit: '第99回', planning: { ...emptyPlan(), deadline: today }, ...props,
});
const step = (task: PlanningTask, phase: TutorPhase, day: string) => ({
  ...oldItem(task), tutor: { scope: null, steps: [{ phase, day, minutes: 10, estimated: true, conditional: false }] },
});
const ids = (entries: { task: PlanningTask }[]) => entries.map(({ task }) => task.id);

describe('study plan when no work is scheduled today', () => {
  it('shows at most three usable choices from saved tasks, in deadline and phase order', () => {
    const correction = task('correction', {
      status: 'in_progress', planning: { ...emptyPlan(), deadline: today,
        tutorProgress: { assessment: { at: now - 3, count: 1, questions: ['4(2)'] } } },
    });
    const urgent = task('urgent', { planning: { ...emptyPlan(), deadline: yesterday } });
    const deferred = task('deferred', { planning: { ...emptyPlan(), tutorProgress: { deferredAt: now } } });
    const retry = task('retry', { planning: { ...emptyPlan(), tutorProgress: {
      assessment: { at: now - 3, count: 0, questions: [] }, check: { at: now - 2, passed: false },
    } } });
    const passed = task('passed', { planning: { ...emptyPlan(), tutorProgress: {
      assessment: { at: now - 3, count: 0, questions: [] }, check: { at: now - 2, passed: true },
    } } });
    const results = todayStudyChoices([
      task('exercise-a'), task('exercise-z'), correction, urgent, deferred, retry, passed, task('complete', { status: 'completed' }),
    ], null, today);
    expect(ids(results.recommendations)).toEqual(['correction', 'exercise-a', 'exercise-z']);
    expect(results.recoveryWaiting).toBe(true);
    expect(results.recommendations[0].state.phases[0]).toBe('correction');
    expect(results.reviewTomorrow?.id).toBe('retry');
    expect(results.deferred).toBe(true);
  });

  it('carries only pending phases and clears duplicates after the next revision', () => {
    const unfinished = task('unfinished');
    const alreadyDone = task('already-done', { planning: { ...emptyPlan(), deadline: today, tutorProgress: { exerciseAt: now - 10 } } });
    const unscheduled = task('unscheduled');
    const plan = { ...scheduleFixture(), revision: 8, items: [
      step(unfinished, 'exercise', yesterday), step(alreadyDone, 'exercise', yesterday),
    ] };
    const previous = todayStudyChoices([unfinished, alreadyDone, unscheduled], plan, today);
    expect(ids(previous.carryover)).toEqual(['unfinished']);
    expect(previous.carryover[0].missed.day).toBe(yesterday);
    expect(ids(previous.recommendations)).toEqual(['already-done', 'unscheduled']);
    const current = todayStudyChoices([unfinished, alreadyDone, unscheduled], {
      ...plan, revision: 9, items: [step(unfinished, 'exercise', today), step(alreadyDone, 'grading', tomorrow)],
    }, today);
    expect(ids(current.due)).toEqual(['unfinished']);
    expect(current.carryover).toEqual([]);
    expect(current.recommendations).toEqual([]);
    const rescheduled = todayStudyChoices([unfinished], { ...plan, revision: 9, items: [step(unfinished, 'exercise', tomorrow)] }, today);
    expect(rescheduled.carryover).toEqual([]);
    expect(rescheduled.recommendations).toEqual([]);
    expect(rescheduled.next?.day).toBe(tomorrow);
  });

  it('keeps manual assignments first and gives a preview when the next manual day is in the future', () => {
    const scheduled = task('manual', { planning: { ...emptyPlan(), ranges: [{
      id: 'manual-range', day: today, label: '練習問題', units: 2, minutes: 12,
      done: false, graded: false, corrected: false, actualDay: null, actualSeconds: null,
    }] } });
    const selected = todayStudyChoices([scheduled, task('unscheduled')], null, today);
    expect(ids(selected.manual)).toEqual(['manual']);
    expect(selected.recommendations).toEqual([]);
    expect(nextSavedStudy([scheduled], null, yesterday)).toMatchObject({ task: { id: 'manual' }, day: today, isEnd: false });
  });
});
