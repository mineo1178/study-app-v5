import { collection, deleteField, doc, getDocFromServer, getDocsFromServer, query, runTransaction, serverTimestamp, where, type DocumentData, type Firestore } from 'firebase/firestore';
import { taskWriteVersion } from './task-write';

export const isDeletedTask = (task: { _deletion?: unknown }) => !!task._deletion;
export const MAX_DELETE_TASKS = 100;
export const sameTaskValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const aa = Object.keys(a).sort(), bb = Object.keys(b).sort();
  return aa.length === bb.length && aa.every((k, i) => k === bb[i] && sameTaskValue((a as DocumentData)[k], (b as DocumentData)[k]));
};
export function assertDeleteSelection(ids: string[], confirmedCount: number) {
  if (!ids.length || ids.length > MAX_DELETE_TASKS || new Set(ids).size !== ids.length || confirmedCount !== ids.length)
    throw Error('削除対象件数を確認してください（最大100件）。');
}
type Scope = { db: Firestore; family: string; uid: string; active: () => boolean };
export const taskRegistryRef = (db: Firestore, family: string) => doc(db, 'families', family, 'taskRegistry', 'current');
export function taskRegistryGeneration(data: DocumentData | undefined): number {
  if (!data) return 0;
  if (data.schemaVersion !== 1 || !Number.isSafeInteger(data.generation) || data.generation < 1) {
    throw Error('課題登録の管理情報を確認できません。');
  }
  return data.generation;
}
// One immutable account-owned document contains the exact originals and deletion audit.
// Tasks are only hidden, so history references and material/plan identities survive.
export async function archiveTasks(scope: Scope, ids: string[], confirmedCount: number, operationId = crypto.randomUUID(), expected?: Map<string, DocumentData>) {
  assertDeleteSelection(ids, confirmedCount);
  const { db, family, uid, active } = scope;
  const archive = doc(db, 'families', family, 'taskArchives', uid, 'entries', operationId);
  return runTransaction(db, async tx => {
    if (!active()) throw Error('利用者が切り替わりました。');
    const previous = await tx.get(archive);
    if (previous.exists()) {
      if (!sameTaskValue(previous.data().taskIds, ids)) throw Error('削除操作が競合しました。');
      return operationId;
    }
    const refs = ids.map(id => doc(db, 'families', family, 'tasks', id));
    const registry = taskRegistryRef(db, family);
    const [registrySnapshot, ...snapshots] = await Promise.all([tx.get(registry), ...refs.map(ref => tx.get(ref))]);
    if (!active()) throw Error('利用者が切り替わりました。');
    const originals: DocumentData = {};
    snapshots.forEach((snapshot, i) => {
      const data = snapshot.data();
      if (!data || isDeletedTask(data)) throw Error('課題の削除状態が変わりました。再読込してください。');
      if (data.isRunning || data.currentDuration > 0) throw Error('タイマーを停止・保存してから削除してください。');
      if (expected && (!expected.has(ids[i]) || !sameTaskValue(data, expected.get(ids[i])))) throw Error('別の端末で課題が更新されました。削除対象を確認し直してください。');
      originals[ids[i]] = data;
    });
    if (new TextEncoder().encode(JSON.stringify(originals)).length > 700000) throw Error('バックアップが大きいため、対象を分けてください。削除は行っていません。');
    tx.set(archive, { schemaVersion: 1, operation: 'delete', operationId, actor: uid, at: serverTimestamp(), count: ids.length, taskIds: ids, originals });
    refs.forEach(ref => tx.update(ref, { _deletion: { uid, operationId } }));
    tx.set(registry, { schemaVersion: 1, generation: taskRegistryGeneration(registrySnapshot.data()) + 1 });
    return operationId;
  });
}
export async function restoreTask(scope: Scope, id: string, operationId = crypto.randomUUID()) {
  const { db, family, uid, active } = scope;
  return runTransaction(db, async tx => {
    const ref = doc(db, 'families', family, 'tasks', id), audit = doc(collection(db, 'families', family, 'taskArchives', uid, 'restores'), operationId);
    const registry = taskRegistryRef(db, family);
    const [snapshot, receipt, registrySnapshot] = await Promise.all([tx.get(ref), tx.get(audit), tx.get(registry)]);
    if (!active()) throw Error('利用者が切り替わりました。');
    if (receipt.exists()) { if (receipt.data().taskId !== id) throw Error('復元操作が競合しました。'); return; }
    const data = snapshot.data(), deletion = data?._deletion;
    if (!deletion || deletion.uid !== uid) throw Error('このアカウントで削除した課題を選択してください。');
    const backup = await tx.get(doc(db, 'families', family, 'taskArchives', uid, 'entries', deletion.operationId));
    const original = { ...data }; delete original._deletion;
    if (!backup.exists() || !sameTaskValue(original, backup.data().originals[id])) throw Error('バックアップとの相違があります。復元を停止しました。');
    if (!active()) throw Error('利用者が切り替わりました。');
    tx.set(audit, { taskId: id, archiveId: deletion.operationId, actor: uid, at: serverTimestamp(), operation: 'restore' });
    tx.update(ref, { _deletion: deleteField(), _restoration: { uid, operationId } });
    tx.set(registry, { schemaVersion: 1, generation: taskRegistryGeneration(registrySnapshot.data()) + 1 });
  });
}
export type TaskUpdateBase = Record<string, { exists: boolean; value: unknown }>;
export function taskUpdateBase(data: DocumentData, updates: DocumentData): TaskUpdateBase {
  return Object.fromEntries(Object.keys(updates).map(k => [k, { exists: k in data, value: data[k] ?? null }]));
}
export async function updateTaskSafely(db: Firestore, family: string, id: string, updates: DocumentData, base: TaskUpdateBase, active: () => boolean) {
  if (!base || !sameTaskValue(Object.keys(base).sort(), Object.keys(updates).sort()) || '_deletion' in updates) throw Error('古い未同期データは自動上書きしません。最新の課題を確認してください。');
  return runTransaction(db, async tx => {
    const ref = doc(db, 'families', family, 'tasks', id), snapshot = await tx.get(ref), data = snapshot.data();
    if (!active()) throw Error('利用者が切り替わりました。');
    if (!data || isDeletedTask(data)) throw Error('課題が削除されています。');
    const current = taskUpdateBase(data, updates);
    if (!sameTaskValue(current, base) && !Object.entries(updates).every(([k, v]) => sameTaskValue(data[k], v))) throw Error('別の端末で課題が更新されました。自動上書きを停止しました。');
    tx.update(ref, { ...updates, _writeVersion: taskWriteVersion(data) });
  });
}
type NewTask = { id: string; unit: string; subject: string; category: string; title: string };
type TaskRegistration = { exclusiveUnit?: string; retry?: boolean };
export async function createTasksSafely<T extends NewTask>(db: Firestore, family: string, tasks: T[], active: () => boolean, options: TaskRegistration = {}) {
  const { exclusiveUnit, retry } = options;
  if (!tasks.length || new Set(tasks.map(task => task.id)).size !== tasks.length ||
      exclusiveUnit && tasks.some(task => task.unit !== exclusiveUnit)) throw Error('登録する課題を確認してください。');
  if (!active()) throw Error('利用者が切り替わりました。');
  const registry = taskRegistryRef(db, family);
  const ref = collection(db, 'families', family, 'tasks');
  const refs = tasks.map(task => doc(ref, task.id));
  const matches = (data: DocumentData | undefined, task: NewTask) => data && !isDeletedTask(data) &&
    data.id === task.id && data.unit === task.unit && data.subject === task.subject && data.category === task.category && data.title === task.title;
  const generation = exclusiveUnit ? taskRegistryGeneration((await getDocFromServer(registry)).data()) : null;
  // The query includes soft deletions so an archived curriculum cannot be recreated.
  const prior = exclusiveUnit ? await getDocsFromServer(query(ref, where('unit', '==', exclusiveUnit))) : null;
  const requested = new Set(tasks.map(task => task.id));
  if (prior?.docs.some(snapshot => !requested.has(snapshot.id)) &&
      !(retry && tasks.every(task => matches(prior.docs.find(snapshot => snapshot.id === task.id)?.data(), task)))) {
    throw Error('この回は登録済みです。既存の回から個別に課題を追加できます。');
  }
  await runTransaction(db, async tx => {
    const [registered, ...existing] = await Promise.all([tx.get(registry), ...refs.map(ref => tx.get(ref))]);
    if (!active()) throw Error('利用者が切り替わりました。');
    if (retry && existing.every((snapshot, i) => matches(snapshot.data(), tasks[i]))) return;
    const current = taskRegistryGeneration(registered.data());
    if (generation !== null && current !== generation) throw Error('別の端末で課題が登録・変更されました。再試行してください。');
    if (existing.some(s => s.exists())) throw Error('同じtaskIdが存在するため、追加を停止しました。');
    refs.forEach((ref, i) => tx.set(ref, tasks[i]));
    tx.set(registry, { schemaVersion: 1, generation: current + 1 });
  });
  const saved = await Promise.all(refs.map(ref => getDocFromServer(ref)));
  if (!active() || !saved.every((snapshot, i) => matches(snapshot.data(), tasks[i]))) {
    throw Error('登録後の課題を確認できませんでした。同じ入力で再試行してください。');
  }
  return saved.map(snapshot => ({ ...snapshot.data(), id: snapshot.id }) as T);
}
