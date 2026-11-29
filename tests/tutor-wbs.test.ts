import { expect, it } from 'vitest';
import { reconcileWbs } from '../scripts/schedule-sync/wbs';
import { tutorInput, validateTutorPlan } from '../scripts/schedule-sync/replan';
import { scheduleTask } from './schedule-fixture';
import { emptyPlan } from '../src/planning/model';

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
