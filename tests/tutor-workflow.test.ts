import { expect, it } from 'vitest';
import { emptyPlan, type PlanningTask } from '../src/planning/model';
import { recordTutorAction, tutorWorkflow, type TutorAction } from '../src/planning/tutor-workflow';
import { mergeTutorSchedule } from '../src/planning/schedule-sync';
import { tutorInput, validateTutorPlan } from '../scripts/schedule-sync/replan';
import { scheduleTask } from './schedule-fixture';

const today = '2026-11-28';
const now = Date.parse(today + 'T09:00:00+09:00');
const binding = 'a'.repeat(64);
const task: PlanningTask = { ...scheduleTask, unit: '第14回', planning: {...emptyPlan(),deadline:'2027-02-05'} };
const record = (source: PlanningTask, action: TutorAction, at: number) => ({
  ...source, planning: recordTutorAction(source, source.planning!, action, at),
});
const inputFor = (source: PlanningTask) => ({
  current: null, previous: null, autoRevision: 0,
  tasks: [{ task: source, createdAt: now - 1, updatedAt: now }],
  binding, today, observedAt: now, confirmedCapacities: { [today]: 60 },
});

it('keeps exercise, grading, correction and understanding in order, using the actual question identifiers', () => {
  expect(tutorWorkflow(task)).toMatchObject({ phases: ['exercise', 'grading', 'correction', 'check'], count: null, questions: [] });
  expect(() => record(task, { phase: 'grading', count: 1, questions: ['2(1)'] }, now)).toThrow('先に');
  const exercised = record(task, { phase: 'exercise' }, now);
  expect(tutorWorkflow(exercised).phases).toEqual(['grading', 'correction', 'check']);
  const marked = record(exercised, { phase: 'grading', count: 2, questions: [] }, now + 1);
  expect(tutorWorkflow(marked)).toMatchObject({ phases: ['correction', 'check'], count: 2, questions: [] });
  expect(() => record(marked, { phase: 'check', passed: true }, now + 2)).toThrow('先に');
  const numbered = record(marked, { phase: 'grading', count: 2, questions: ['2(1)', '3②'] }, now + 2);
  expect(tutorWorkflow(numbered).questions).toEqual(['2(1)', '3②']);
  const corrected = record(numbered, { phase: 'correction' }, now + 3);
  expect(tutorWorkflow(corrected).phases).toEqual(['check']);
  const passed = record(corrected, { phase: 'check', passed: true }, now + 4);
  expect(tutorWorkflow(passed).phases).toEqual([]);
  expect(passed.history).toEqual(task.history);
  expect(passed.status).toEqual(task.status);
});

it('releases conditional correction after confirmed full marks and retains the task and fixed target', () => {
  const input = inputFor(task);
  const preview = tutorInput(input, [task.unit]);
  const initial = validateTutorPlan(input, preview, preview.placements, 'tutor-test', 1, now)!;
  const initialSource = { planId: 'tutor-test', revision: 1, baseVersion: null, digest: 'a'.repeat(64) };
  const first = mergeTutorSchedule({ ...input, ...initial, source: initialSource, now });
  expect(first.plan?.items[0].tutor?.steps.find(step => step.phase === 'correction')).toMatchObject({ conditional: true });

  const exercised = record(task, { phase: 'exercise' }, now);
  const perfect = record(exercised, { phase: 'grading', count: 0, questions: [] }, now + 1);
  const later = { ...inputFor(perfect), current: first.plan, previous: first.state, observedAt: now + 1 };
  const next = tutorInput(later, [task.unit]);
  const validated = validateTutorPlan(later, next, next.placements, 'tutor-test', 2, now + 1)!;
  expect(validated.candidate.items[0].tutor?.steps.map(step => step.phase)).toEqual(['check']);
  expect(validated.candidate.items[0].baseline).toEqual(first.plan?.items[0].baseline);
  expect(validated.candidate.items[0].dailyWork).toEqual(first.plan?.items[0].dailyWork);
});

it('plans a failed check for a later day and grows the horizon beyond 56 days when needed', () => {
  const exercised = record(task, { phase: 'exercise' }, now);
  const perfect = record(exercised, { phase: 'grading', count: 0, questions: [] }, now + 1);
  const failed = record(perfect, { phase: 'check', passed: false }, now + 2);
  expect(tutorWorkflow(failed).phases).toEqual(['review', 'check']);
  expect(() => record(failed, { phase: 'review' }, now + 3)).toThrow('翌日以降');
  const closed = Object.fromEntries(Array.from({ length: 60 }, (_, i) =>
    [new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10), 0],
  ));
  const input = { ...inputFor(failed), confirmedCapacities: closed };
  const available = tutorInput(input, [task.unit]);
  expect(available.placements[0].days.every(day => day >= '2027-01-27')).toBe(true);
  expect(() => validateTutorPlan(input, available, [{ task: 0, days: [today, today] }], 'tutor-test', 1, now)).toThrow();
});
