import { isCalculationTask } from '../../src/daily-calculation-view';
import { validDay } from '../../src/planning/model';
import type { SyncTask } from '../../src/planning/schedule-sync';
import type { TutorPhase, TutorWbs } from '../../src/planning/tutor-workflow';
import { SUBJECTS } from '../../src/review/model';

const columns = ['回', '教科', '教材', '課題', '工程', '着手日', '工程終了日', '課題完了目標日', '目安時間', '優先度', '備考'];
const phases: Record<string, TutorPhase> = { 初回演習: 'exercise', 採点: 'grading', 解き直し: 'correction', 理解確認: 'check', 再復習: 'review' };

function csvRows(raw: string) {
  const rows: string[][] = [];
  let fields: string[] = [];
  let rest = raw.replace(/^\uFEFF/, '');
  while (rest.length) {
    const cell = /^(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\n|\r|$)/.exec(rest);
    if (!cell || !cell[0].length) throw Error('WBS CSVの引用符・列を確認してください。');
    fields.push(cell[1] !== undefined ? cell[1].replaceAll('""', '"') : cell[2]);
    rest = rest.slice(cell[0].length);
    if (cell[3] !== ',') {
      if (fields.some(Boolean)) rows.push(fields);
      fields = [];
    }
  }
  if (fields.length) throw Error('WBS CSVの末尾を確認してください。');
  return rows;
}

export function reconcileWbs(raw: string, tasks: SyncTask[], observedAt: number) {
  if (Buffer.byteLength(raw) > 300000) throw Error('WBS CSVは300KBまでです。');
  const [header, ...rows] = csvRows(raw);
  if (header?.join(',') !== columns.join(',')) throw Error('WBS CSVのヘッダーが一致しません。');
  const live = new Map(tasks.map(entry => [entry.task.id, entry]));
  const plans = new Map<string, TutorWbs>();
  const seen = new Set<string>();
  const held = new Set<string>();
  let auxiliary = 0, duplicates = 0, stale = 0;
  for (const fields of rows) {
    if (fields.length !== columns.length) throw Error('WBS CSVの列数が一致しません。');
    const [unit, subject, material, title, label, day, end, targetDay, amount, priority, note] = fields;
    if (priority === '補助') { auxiliary++; continue; }
    const id = /\[taskId=([\w-]{1,200})\]\s*$/.exec(note)?.[1];
    const phase = phases[label.replace(/（.*）$/, '')];
    const minutes = Number(amount);
    if (!id || !phase || !validDay(day) || end !== day || !validDay(targetDay) ||
        !Number.isInteger(minutes) || minutes < 1 || minutes > 1440 ||
        (priority !== 'P1' && priority !== 'P2' && priority !== 'P3')) throw Error('WBSのtaskId・工程・日付・優先度を確認してください。');
    const entry = live.get(id), task = entry?.task;
    const calculation = task ? isCalculationTask(task) : false;
    const titleMatches = task && (title.replace(/（登録名）$/, '') === task.title || calculation && title === '計算' + task.title);
    if (!entry || !task || task.status === 'completed' || unit !== task.unit || SUBJECTS[task.subject as keyof typeof SUBJECTS] !== subject ||
        !titleMatches || ![material, material + ' - ' + task.title].includes(task.materialName)) {
      held.add(id);
      continue;
    }
    const key = JSON.stringify([id, day, phase]);
    if (seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    const current = plans.get(id);
    if (current && (current.priority !== priority || current.targetDay !== targetDay)) {
      held.add(id);
      continue;
    }
    const instruction = note.replace(/\s*\[taskId=[^\]]+\]\s*$/, '').split(/\s+(?=進行中。|未着手。|元期限 |実測 |対応するタイマー)/)[0].trim().slice(0, 240);
    const next: TutorWbs = current ?? { priority, startDay: day, targetDay, hints: [], ...(calculation ? { calculation: true } : {}) };
    if (day < next.startDay) next.startDay = day;
    if (entry.updatedAt <= observedAt) next.hints.push({ phase, day, minutes, instruction });
    else stale++;
    plans.set(id, next);
  }
  for (const id of held) plans.delete(id);
  for (const plan of plans.values()) plan.hints.sort((a, b) => a.day.localeCompare(b.day));
  return { plans, report: { linked: plans.size, rows: rows.length, held: held.size, auxiliary, duplicates, stale } };
}
