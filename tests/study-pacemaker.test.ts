import { describe, expect, it } from 'vitest';
import { scheduleFixture, scheduleTask } from './schedule-fixture';
import { emptyPlan, type PlanningTask } from '../src/planning/model';
import { oldItem } from '../src/planning/official-schedule';
import { nextSavedStudy, todayStudyChoices, todayTutorFocus } from '../src/planning/study-pacemaker';
import { DEFAULT_CALENDAR } from '../src/planning/events';
import { projectTutorDates } from '../src/planning/tutor-dates';
import type { TutorPhase, TutorStep } from '../src/planning/tutor-workflow';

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

describe('today’s attainable and optional tutor work', () => {
  const deadline = '2026-12-03';
  const exam = '2026-12-05';
  const calendar = { ...DEFAULT_CALENDAR, deadlines: [],
    events: [{ ...DEFAULT_CALENDAR.events[0], day: exam, rounds: ['第14回'] }] };
  const focusTask = (id: string, progress?: NonNullable<PlanningTask['planning']>['tutorProgress']) =>
    task(id, { unit: '第14回', planning: { ...emptyPlan(), deadline, tutorProgress: progress } });
  const wbsItem = (row: PlanningTask, priority: 'P1' | 'P2' | 'P3' = 'P1', startDay = tomorrow) => ({
    ...oldItem(row),
    tutor: { scope: null, steps: [] as TutorStep[],
      remaining: [{ phase: 'exercise' as const, minutes: 12, conditional: false, estimated: true }],
      wbs: { priority, startDay, targetDay: deadline, hints: [] } },
  });

  it('offers at most two actionable tasks when the November 30 provisional 10 minutes are booked', () => {
    const booked = focusTask('adopted');
    const manual = focusTask('manual');
    manual.planning!.ranges = [{ id: 'manual-1', day: tomorrow, minutes: 5, units: 1, label: '手動範囲',
      done: false, graded: false, corrected: false, actualDay: null, actualSeconds: null }];
    const correction = focusTask('needs-correction', { assessment: { at: now, count: 1, questions: ['1'] } });
    const grading = focusTask('needs-grading', { exerciseAt: now });
    const exercise = focusTask('needs-exercise');
    const deferred = focusTask('deferred', { deferredAt: Date.parse(tomorrow + 'T08:00:00+09:00') });
    const plan = { ...scheduleFixture(), calendar, capacities: { [tomorrow]: 10, [deadline]: 50 },
      items: [
        { ...wbsItem(booked), tutor: { ...wbsItem(booked).tutor,
          steps: [{ ...step(booked, 'exercise', tomorrow).tutor.steps[0], minutes: 5 }] } },
        wbsItem(manual), wbsItem(correction), wbsItem(grading), wbsItem(exercise), wbsItem(deferred),
      ],
    };
    const tasks = [exercise, grading, correction, booked, manual, deferred];
    const original = structuredClone({ tasks, plan });
    const occupied = new Set([booked.id, manual.id]);
    const project = (confirmed: Record<string, number> = {}) => projectTutorDates(tasks, plan, tomorrow, confirmed);
    const pick = (projection: ReturnType<typeof project>) => todayTutorFocus(projection, calendar, tomorrow, occupied, 2, 0);
    const result = pick(project());

    expect(result.required).toEqual([]);
    expect(result.optional.map(({ task, phase }) => [task.id, phase])).toEqual([
      [correction.id, 'correction'],
      [grading.id, 'grading'],
    ]);
    for (const confirmed of [{ [tomorrow]: 0 }, { [tomorrow]: 10 }]) {
      expect(pick(project(confirmed))).toEqual({ required: [], optional: [] });
    }
    expect({ tasks, plan }).toEqual(original);
  });

  it('fits a live understanding check and keeps future and overdue work out of today’s choices', () => {
    const check = focusTask('needs-check', { assessment: { at: now, count: 0, questions: [] } });
    const future = focusTask('future');
    const late = task('late', { unit: '第13回', planning: { ...emptyPlan(), deadline: yesterday } });
    const routine = focusTask('routine-P3');
    const tasks = [future, routine, check, late];
    const plan = { ...scheduleFixture(), calendar, capacities: { [tomorrow]: 4, [deadline]: 30, [exam]: 60 },
      items: [wbsItem(future, 'P1', deadline), wbsItem(routine, 'P3'), wbsItem(check, 'P1'), wbsItem(late)] };
    const projection = projectTutorDates(tasks, plan, tomorrow, {});
    const result = todayTutorFocus(projection, calendar, tomorrow, new Set(), 1, 0);

    expect(result.required).toMatchObject([{ task: { id: check.id }, phase: 'check', minutes: 4 }]);
    expect(result.optional).toEqual([]);
    const examProjection = projectTutorDates(tasks, plan, exam, {});
    expect(todayTutorFocus(examProjection, calendar, exam, new Set(), 0, 0)).toEqual({ required: [], optional: [] });
  });

  it('uses confirmed remaining time with a small formal booking, without a pre-rendered draft marker', () => {
    const booked = focusTask('booked');
    const grading = focusTask('new-grading', { exerciseAt: now });
    const routine = focusTask('routine', { assessment: { at: now, count: 0, questions: [] } });
    const plan = { ...scheduleFixture(), calendar, capacities: { [tomorrow]: 30 },
      items: [{ ...step(booked, 'exercise', tomorrow), tutor: {
        ...step(booked, 'exercise', tomorrow).tutor,
        steps: [{ ...step(booked, 'exercise', tomorrow).tutor.steps[0], minutes: 2 }],
      } }, wbsItem(grading), wbsItem(routine, 'P3')] };
    const tasks = [booked, grading, routine];
    const projected = projectTutorDates(tasks, plan, tomorrow, { [tomorrow]: 30 });
    const choices = todayTutorFocus(projected, calendar, tomorrow, new Set([booked.id]), 1, 5, new Map());
    expect(choices.required).toMatchObject([{ task: { id: grading.id }, phase: 'grading' }]);
    expect(choices.optional).toMatchObject([{ task: { id: routine.id }, phase: 'check', needsTime: false }]);
    const paused = projectTutorDates(tasks, plan, tomorrow, { [tomorrow]: 0 });
    expect(todayTutorFocus(paused, calendar, tomorrow, new Set([booked.id]), 1, 0)).toEqual({ required: [], optional: [] });
  });
});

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
