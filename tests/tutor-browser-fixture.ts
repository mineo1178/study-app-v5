import { collection, doc, getDocFromServer, getDocsFromServer, getFirestore, setDoc, writeBatch } from 'firebase/firestore';
import { auth } from './timer-client';
import { emptyPlan, type PlanningTask } from '../src/planning/model';
import { accountKey, canonical, parseSchedule } from '../src/planning/schedule';
import { importSchedule, scheduleCapacityRef, scheduleRoot, scheduleSyncRef, type SchedulePointer } from '../src/planning/schedule-repository';
import { mergeTutorSchedule } from '../src/planning/schedule-sync';
import { oldItem } from '../src/planning/official-schedule';
import { getJstDay } from '../src/review/model';
import { addDays } from '../src/planning/model';
import { scheduleFixture, scheduleTask } from './schedule-fixture';
import { DEFAULT_CALENDAR } from '../src/planning/events';

const project = 'demo-study-hotfix';
const family = 'hotfix-study-family';

function context() {
  if (auth.app.options.projectId !== project || !auth.currentUser || location.hostname !== '127.0.0.1') {
    throw Error('Signed-in local emulator required.');
  }
  const uid = auth.currentUser.uid;
  const db = getFirestore(auth.app);
  return { db, uid, tasks: collection(db, 'families', family, 'tasks') };
}

export async function seedTutorBrowser() {
  const { db, uid, tasks } = context();
  if (!(await getDocsFromServer(tasks)).empty) throw Error('Fresh emulator required.');
  const day = getJstDay(Date.now());
  const now = Date.now() - 10000;
  const base: PlanningTask = { ...scheduleTask, unit: '第14回', materialName: '予習シリーズ', planning: emptyPlan() };
  const batch = writeBatch(db);
  const progress = {
    new: undefined, perfect: undefined, overdue: undefined, 'z-partial': undefined,
    wrong: { exerciseAt: now - 1000, assessment: { at: now, count: 2, questions: ['2(1)', '3②'] } },
    retry: { exerciseAt: now - 86400010, assessment: { at: now - 86400005, count: 0, questions: [] }, check: { at: now - 86400000, passed: false } },
  };
  for (const [key, tutorProgress] of Object.entries(progress)) {
    const id = 'tutor-fixture-' + key;
    const title = { new: '初めての演習', perfect: '全問正解を確認', wrong: '誤答がある課題', retry: '確認を再挑戦',
      overdue: '期限後に回復する課題', 'z-partial': '一部だけ入る課題' }[key];
    const planning = { ...base.planning, deadline: key === 'overdue' ? addDays(day, -1) : day,
      ...(tutorProgress ? { tutorProgress } : {}) };
    if (key === 'z-partial') planning.ranges = [{ id: 'partial-scope', label: '確認済み範囲', minutes: 180, units: 5, day: '',
      done: false, graded: false, corrected: false, actualDay: null, actualSeconds: null }];
    const task = {
      ...base, id, title,
      status: tutorProgress ? 'in_progress' : 'not_started', currentDuration: 0, currentMemo: '', createdAt: new Date(now).toISOString(), lastUpdatedAt: now,
      planning,
      history: key === 'wrong' ? [{ id: 'fixture-history', date: day, endAt: now, duration: 120 }] : [],
    };
    batch.set(doc(tasks, id), task);
  }
  await batch.commit();
  await setDoc(scheduleCapacityRef(db, family, uid), { schemaVersion: 1, capacities: { [day]: 120 } });
}

export async function tutorSnapshot() {
  const { db, uid, tasks } = context();
  const root = scheduleRoot(db, family, uid);
  const [parents, status, capacity, entries] = await Promise.all([
    getDocFromServer(root), getDocFromServer(scheduleSyncRef(db, family, uid)),
    getDocFromServer(scheduleCapacityRef(db, family, uid)), getDocsFromServer(tasks),
  ]);
  const pointer = (parents.data() ?? null) as SchedulePointer | null;
  const current = pointer ? parseSchedule(JSON.stringify((await getDocFromServer(doc(root, 'plans', pointer.versionId))).data()!.plan)) : null;
  const observedAt = Date.now();
  return {
    current, previous: status.data() ?? null, autoRevision: current?.revision ?? 0, pointer,
    today: getJstDay(observedAt), observedAt, binding: await accountKey(project, family, uid),
    confirmedCapacities: capacity.data()?.capacities ?? {}, capacity: capacity.data() ?? null,
    records: Object.fromEntries(entries.docs.map(entry => [entry.id, entry.data()])),
    tasks: entries.docs.map(entry => {
      const task = { ...entry.data(), id: entry.id } as PlanningTask & { createdAt: string; lastUpdatedAt: number };
      const progress = task.planning?.tutorProgress;
      return { task, createdAt: Date.parse(task.createdAt), updatedAt: Math.max(task.lastUpdatedAt, progress?.exerciseAt ?? 0,
        progress?.assessment?.at ?? 0, progress?.correctedAt ?? 0, progress?.check?.at ?? 0, progress?.reviewedAt ?? 0) };
    }),
  };
}

export async function publishBrowserFallbackPlan(revision: 8 | 9) {
  const { db, uid } = context();
  const { today, tasks, binding } = await tutorSnapshot();
  const yesterday = addDays(today, -1);
  const wrong = oldItem(tasks.find(({ task }) => task.id === 'tutor-fixture-wrong')!.task);
  const manual = oldItem(tasks.find(({ task }) => task.id === 'tutor-fixture-perfect')!.task);
  const plan = scheduleFixture();
  await importSchedule(db, family, { uid, binding, active: () => true }, {
    ...plan, accountBinding: binding, revision, generatedAt: new Date().toISOString(),
    scope: [{ unit: wrong.unit, subjects: [wrong.subject], deadline: null }],
    capacities: { [yesterday]: 120, [today]: 120 },
    items: [{ ...wrong, tutor: { scope: null, steps: [{
      phase: 'correction', day: revision === 8 ? yesterday : today, minutes: 5, estimated: true, conditional: false,
    }] } }, ...(revision === 9 ? [{
      ...manual, ranges: [{ id: 'manual-today', label: '今日の範囲', units: 1, minutes: 10, day: today }],
      dailyWork: { [today]: { units: 1, minutes: 10 } },
    }] : [])],
  });
}

export async function setBrowserStudyCapacity(minutes: number) {
  const { db, uid } = context();
  const today = getJstDay(Date.now());
  await setDoc(scheduleCapacityRef(db, family, uid), { schemaVersion: 1, capacities: { [today]: minutes } });
}

export async function applyTutorCandidate(ready: {
  candidate: Parameters<typeof mergeTutorSchedule>[0]['candidate'];
  source: Parameters<typeof mergeTutorSchedule>[0]['source'];
  observedAt: number;
  manifest: { rounds: string[] };
}) {
  const { db, uid } = context();
  const snapshot = await tutorSnapshot();
  const { current, binding, tasks, confirmedCapacities, today, autoRevision } = snapshot;
  const previous = snapshot.previous as Parameters<typeof mergeTutorSchedule>[0]['previous'];
  const result = mergeTutorSchedule({ ...ready, current, previous, binding, tasks, confirmedCapacities, today,
    autoRevision, now: Date.now(), targetRounds: ready.manifest.rounds, calendar: ready.candidate.calendar });
  if (!result.plan) throw Error('Candidate did not merge: ' + JSON.stringify(result.classifications));
  await importSchedule(db, family, { uid, binding, active: () => true }, result.plan, {
    pointer: snapshot.pointer, previous, next: result.state, capacities: snapshot.capacity,
    taskDigests: new Map(result.plan.items.map(item => [item.taskId, canonical(snapshot.records[item.taskId])])),
  });
  return result.changed.map(item => item.taskId);
}

export async function publishBrowserWbsPlan() {
  const { today, tasks, binding, observedAt, pointer } = await tutorSnapshot();
  const tomorrow = addDays(today, 1), checkDay = addDays(today, 2);
  const task = tasks.find(row => row.task.id === 'tutor-fixture-new')!.task;
  const item = oldItem(task);
  const step = { phase: 'exercise' as const, day: today, minutes: 9, estimated: true, conditional: false };
  const date = new Date(observedAt).toISOString();
  const calendar = { ...DEFAULT_CALENDAR, events: [...DEFAULT_CALENDAR.events, {
    eventId: 'wbs-test-event', kind: 'other' as const, name: '追加の模試案内', label: '模試案内',
    day: tomorrow, rounds: [], source: 'テスト用イベント', confirmed: true, updatedAt: date,
  }] };
  const candidate = { ...scheduleFixture(), planId: pointer!.planId, revision: 10, baseVersion: pointer!.versionId,
    generatedAt: date, accountBinding: binding, calendar, scope: [{ unit: item.unit, subjects: [item.subject], deadline: null }],
    // Reproduce a widened, current deadline for the synthetic preview only by keeping the actionable phase on day one.
    capacities: { [today]: 120 },
    items: [{ ...item, tutor: { scope: null, steps: [step],
      remaining: [{ phase: 'grading' as const, minutes: 3, estimated: true, conditional: false },
        { phase: 'correction' as const, minutes: 5, estimated: true, conditional: true },
        { phase: 'check' as const, minutes: 4, estimated: true, conditional: false }],
      wbs: { priority: 'P1' as const, startDay: today, targetDay: checkDay,
        hints: [{ phase: step.phase, day: today, minutes: step.minutes, instruction: '図の同じ面にある点を結ぼう。' }] },
    } }],
  };
  return applyTutorCandidate({ candidate, observedAt, manifest: { rounds: [item.unit] },
    source: { planId: candidate.planId, revision: 10, baseVersion: candidate.baseVersion, digest: 'a'.repeat(64) } });
}

export async function publishPriorityAndSplitPlan() {
  const { db, uid, tasks } = context();
  const today = '2026-11-29', secondDay = '2026-12-01';
  const at = Date.now();
  const fixture = [
    ['split', '分割演習・続きあり', 'P1'], ['early', '分割演習・早期完了', 'P1'],
    ['p1', '重点の必須課題', 'P1'], ['p2-a', '補強の必須課題A', 'P2'], ['p2-b', '補強の必須課題B', 'P2'],
    ['p3', '余裕があるときの課題', 'P3'], ['reserve', '予備枠だけの課題', 'P2'],
  ] as const;
  const batch = writeBatch(db);
  const items = fixture.map(([id, title, priority]) => {
    const task: PlanningTask = { ...scheduleTask, id: 'priority-' + id, title, unit: '第99回', planning: {
      ...emptyPlan(), deadline: '2026-12-04',
      ...(id === 'reserve' ? { tutorProgress: { exerciseAt: at - 1000 } } : {}),
    } };
    batch.set(doc(tasks, task.id), { ...task, currentDuration: 0, currentMemo: '', createdAt: new Date(at).toISOString(),
      lastUpdatedAt: at, ...(id === 'split' ? { timerGraded: true } : {}) });
    const exercise = { phase: 'exercise' as const, day: today, minutes: 5, estimated: true, conditional: false };
    const correction = { phase: 'correction' as const, day: today, minutes: 3, estimated: true, conditional: true };
    const grading = { phase: 'grading' as const, day: today, minutes: 2, estimated: true, conditional: false };
    const isSplit = id === 'split' || id === 'early';
    const steps = isSplit ? [exercise, { ...exercise, day: secondDay }, { ...grading, day: secondDay }] :
      id === 'reserve' ? [correction] : id === 'p1' ? [exercise, grading, correction] : [exercise];
    return { ...oldItem(task), tutor: { scope: null, steps, wbs: { priority, startDay: today, targetDay: secondDay,
      hints: isSplit ? [
        { phase: exercise.phase, day: today, minutes: 5, instruction: '類題1〜3の作図をしよう。' },
        { phase: exercise.phase, day: secondDay, minutes: 5, instruction: '類題4〜5の体積を求めよう。' },
      ] : [],
    } } };
  });
  await batch.commit();
  const binding = await accountKey(project, family, uid);
  await importSchedule(db, family, { uid, binding, active: () => true }, {
    ...scheduleFixture(), planId: 'split-priority-fixture', accountBinding: binding, generatedAt: new Date(at).toISOString(),
    scope: [{ unit: '第99回', subjects: ['math'], deadline: null }], capacities: { [today]: 45, [secondDay]: 30 }, items,
  });
  await setDoc(scheduleCapacityRef(db, family, uid), { schemaVersion: 1, capacities: { [today]: 12, [secondDay]: 30 } });
}
