import { expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reconcileWbs } from '../scripts/schedule-sync/wbs';
import { handleReplan, tutorInput, validateTutorPlan } from '../scripts/schedule-sync/replan';
import { scheduleTask } from './schedule-fixture';
import { addDays, emptyPlan } from '../src/planning/model';
import { DEFAULT_CALENDAR, type EventCalendar } from '../src/planning/events';
import { taskDeadline } from '../src/planning/learning-alerts';
import { mergeTutorSchedule } from '../src/planning/schedule-sync';
import { todayStudyChoices } from '../src/planning/study-pacemaker';

const header = '回,教科,教材,課題,工程,着手日,工程終了日,課題完了目標日,目安時間,優先度,備考';
const today = '2026-11-29';
const observedAt = Date.parse(today + 'T09:20:00+09:00');
const task = { ...scheduleTask, id: 'real-task', unit: '第99回', title: '類題', materialName: '予習シリーズ - 類題', planning: emptyPlan() };
const row = (phase: string, day: string, minutes: number) =>
  `第99回,算数,予習シリーズ,類題,${phase},${day},${day},2026-12-03,${minutes},P1,"図を確認。 [taskId=real-task]"`;
const lines = [row('初回演習', today, 12), row('採点', today, 4), row('初回演習（続き）', '2026-12-01', 15),
  row('採点', '2026-12-01', 4), row('解き直し（誤答時）', '2026-12-02', 8), row('理解確認', '2026-12-03', 8)];
const raw = [header, ...lines, lines[0],
  '第99回,算数,資料,補助,採点（補助枠）,2026-11-29,2026-11-29,2026-11-29,2,補助,架空課題を作成しない'].join('\r\n');
const tasks = [{ task, createdAt: observedAt - 100, updatedAt: observedAt - 100 }];

it('reconciles exact task identities, strips identifiers from directions and skips auxiliary and duplicate rows', () => {
  const { plans, report } = reconcileWbs('\ufeff' + raw, tasks, observedAt);
  expect(report).toMatchObject({ linked: 1, duplicates: 1, auxiliary: 1 });
  expect(plans.get(task.id)?.hints).toHaveLength(6);
  expect(plans.get(task.id)?.hints[0].instruction).toBe('図を確認。');
  expect(reconcileWbs(raw, [{ ...tasks[0], updatedAt: observedAt + 1 }], observedAt).plans.get(task.id)?.hints).toEqual([]);
  expect(reconcileWbs(raw, [{ ...tasks[0], task: { ...task, status: 'completed' } }], observedAt).plans.size).toBe(0);
});

it('keeps the split exercises and the task-level grading order in the published plan', () => {
  const { plans } = reconcileWbs(raw, tasks, observedAt);
  const input = { current: null, previous: null, autoRevision: 0, binding: 'a'.repeat(64), today, observedAt, tasks, wbs: plans,
    confirmedCapacities: { [today]: 12, '2026-11-30': 0, '2026-12-01': 23, '2026-12-02': 8, '2026-12-03': 8 } };
  const evaluation = tutorInput(input, [task.unit]);
  const { candidate } = validateTutorPlan(input, evaluation, evaluation.placements, 'tutor-review', 1, observedAt)!;
  expect(candidate.items[0].tutor?.steps.map(({ phase, day }) => [phase, day])).toEqual([
    ['exercise', today], ['exercise', '2026-12-01'], ['grading', '2026-12-01'],
    ['correction', '2026-12-02'], ['check', '2026-12-03'],
  ]);
  expect(candidate.items[0].tutor?.steps.find(step => step.phase === 'correction')?.conditional).toBe(true);
});

const karite = { ...DEFAULT_CALENDAR.events[0], day: '2026-12-05', rounds: ['第13回', task.unit] };
const transition = { ...karite, eventId: 'next-lesson', kind: 'lesson' as const,
  day: '2026-12-04', rounds: ['第15回'], nextLessonFor: [task.unit] };
const placement = { ...karite, eventId: 'placement', kind: 'placement' as const,
  day: '2026-12-13', rounds: [task.unit, '第15回'] };
const calendar: EventCalendar = { ...DEFAULT_CALENDAR, events: [karite, transition, placement], deadlines: [] };
const lateWbs = () => reconcileWbs(raw, tasks, observedAt).plans;

it('advances provisional WBS dates, respects the Thursday limit, and blocks the next round until Friday', () => {
  const wbs = lateWbs(), hints = wbs.get(task.id)!;
  hints.startDay = addDays(hints.startDay, 7);
  hints.targetDay = addDays(hints.targetDay, 7);
  for (const hint of hints.hints) hint.day = addDays(hint.day, 7);
  const next = { ...tasks[0], task: { ...task, id: 'next-round', unit: '第15回', planning: { ...emptyPlan(), deadline: '2026-12-12' } } };
  const input = { current: null, previous: null, autoRevision: 0, binding: 'a'.repeat(64), today, observedAt,
    tasks: [...tasks, next], wbs, calendar, confirmedCapacities: { '2026-11-29': 0, '2026-12-03': 60, '2026-12-04': 45 } };
  const before = structuredClone(input.tasks);
  const result = tutorInput(input, [task.unit, next.task.unit]);
  const { candidate } = validateTutorPlan(input, result, result.placements, 'cycle', 1, observedAt)!;
  expect(result.diagnostics.find(row => row.taskId === task.id)).toMatchObject({ deadline: '2026-12-03', remaining: [] });
  const steps = candidate.items.find(item => item.taskId === task.id)!.tutor!.steps;
  expect([...new Set(steps.map(s => s.phase))]).toEqual(['exercise', 'grading', 'correction', 'check']);
  const exercises = steps.filter(step => step.phase === 'exercise');
  expect(exercises.length).toBeGreaterThanOrEqual(2);
  expect(exercises.reduce((sum, step) => sum + step.minutes, 0)).toBe(27);
  expect(steps.every(s => s.day <= '2026-12-03' && s.day > today)).toBe(true);
  expect(candidate.items.find(item => item.taskId === 'next-round')?.tutor?.steps[0].day).toBe('2026-12-04');
  expect(taskDeadline(next.task, candidate, calendar)).toMatchObject({
    day: '2026-12-10', source: expect.stringContaining('相違を要確認'),
  });
  expect(todayStudyChoices([next.task], candidate, '2026-12-03').recommendations).toEqual([]);
  expect(input.tasks).toEqual(before);
});

it('reports required and conditional shortfalls separately while protecting zero-day capacity and manual work', () => {
  const wbs = lateWbs();
  const manual = { ...tasks[0], task: { ...task, id: 'manual', planning: { ...emptyPlan(), endDay: '2026-12-07' },
    history: [{ date: '2026-11-25', duration: 600, graded: true }] } };
  const input = { current: null, previous: null, autoRevision: 0, binding: 'a'.repeat(64), today, observedAt,
    tasks: [...tasks, manual], wbs, calendar, confirmedCapacities: {
      [today]: 3, '2026-11-30': 2, '2026-12-01': 0, '2026-12-02': 0, '2026-12-03': 0, '2026-12-04': 60,
    } };
  const before = structuredClone(input);
  const evaluation = tutorInput(input, [task.unit]);
  expect(evaluation.diagnostics).toEqual(expect.arrayContaining([
    expect.objectContaining({ taskId: task.id, deadline: '2026-12-03', availableMinutes: 5, reason: 'deadline-capacity',
      remainingRequiredMinutes: 43, remainingConditionalMinutes: 8 }),
    expect.objectContaining({ taskId: 'manual', reason: 'protected' }),
  ]));
  expect(evaluation.placements.every(p => !p.days.length)).toBe(true);
  expect(input).toEqual(before);
});

it('keeps recovery dates and uses the same request on a second 15-minute check without changed input', async () => {
  const day = '2026-12-04';
  const input = { current: null, previous: null, autoRevision: 0, binding: 'a'.repeat(64), today: day,
    observedAt: Date.parse(day + 'T09:00:00+09:00'), tasks, calendar, confirmedCapacities: {
      [day]: 0, '2026-12-05': 60, '2026-12-06': 90,
    } };
  const first = tutorInput(input, [task.unit]);
  const adopted = validateTutorPlan(input, first, first.placements, 'cycle', 1, input.observedAt)!;
  expect(adopted.candidate.items[0].tutor).toMatchObject({ recoveryDeadline: '2026-12-03', steps: expect.any(Array) });
  expect(adopted.candidate.items[0].tutor!.steps.every(s => s.day === '2026-12-06')).toBe(true);
  const merged = mergeTutorSchedule({ ...input, ...adopted, now: input.observedAt,
    source: { planId: 'cycle', revision: 1, baseVersion: null, digest: 'a'.repeat(64) } });
  const repeated = { ...input, current: merged.plan, previous: merged.state };
  const second = tutorInput(repeated, [task.unit]);
  const nextRun = { ...repeated, observedAt: input.observedAt + 15 * 60_000 };
  expect(second.fingerprint).toBe(tutorInput(nextRun, [task.unit]).fingerprint);
  expect(second.placements).toHaveLength(0);
  const folder = await mkdtemp(join(tmpdir(), 'study-weekly-sync-'));
  try {
    const args = { stateDir: folder, root: folder, events: [], rounds: [task.unit],
      input: repeated, available: second, stillCurrent: async () => true };
    expect(await handleReplan(args)).toMatchObject({ status: 'no_safe_plan' });
    expect(await handleReplan({ ...args, input: nextRun })).toMatchObject({ status: 'no_safe_plan', duplicate: true });
  } finally {
    await rm(folder, { recursive: true });
  }
});
