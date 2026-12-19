import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteApp, initializeApp } from "firebase/app";
import { collection, connectFirestoreEmulator, deleteDoc, doc, getDocFromServer, getDocsFromServer, getFirestore, onSnapshot, orderBy, query, serverTimestamp, setDoc, terminate, updateDoc, writeBatch } from "firebase/firestore";
import { saveTestReflection } from "../src/test-reflection";
import { seedFamily } from "./emulator-admin";
import { commitStudySessionOperation, getStudySessionId, type SessionTask } from "../src/study-session";
import { analysisHeads, analysisRevisions, appendTutorAnalysis } from "../src/tutor-analysis-repository";
import { parseTutorAnalysis, type TutorAnalysis } from "../src/tutor-analysis";

const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
if (!endpoint || !/^127\.0\.0\.1:\d+$/.test(endpoint)) throw new Error("Local emulator endpoint required");
const familyId = `rules-${Date.now()}`;
const root = `families/${familyId}`;
const game = `${root}/game/idol-produce`;
const makeClient = (uid?: string) => {
  const app = initializeApp({ projectId: "demo-study-v182", apiKey: "emulator-only" }, `rules-${uid ?? "anonymous"}-${Date.now()}`);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", Number(endpoint.split(":")[1]), uid ? { mockUserToken: { sub: uid } } : undefined);
  return { app, db };
};
const member = makeClient("rules-member");
const outsider = makeClient("rules-outsider");
const anonymous = makeClient();
const device = makeClient("rules-member");
const denied = (promise: Promise<unknown>) => expect(promise).rejects.toMatchObject({ code: "permission-denied" });

describe("repository Firestore Rules", () => {
  beforeAll(async () => {
    await seedFamily(familyId, ["rules-member"], { familyName: { stringValue: "preserved" } });
    await seedFamily(`${familyId}-other`, ["rules-outsider"]);
  });
  afterAll(async () => {
    await Promise.all([member, outsider, anonymous, device].map(async ({ app, db }) => { await terminate(db); await deleteApp(app); }));
  });

  const analysis: TutorAnalysis = {
    schemaVersion: 1, testId: "tutor-test", testName: "分析用テスト", baseRevision: 0,
    testDay: "2026-12-13", analyzedAt: "2026-12-18T08:31:00.000Z",
    child: "答えを見ずにもう一度解こう。", overall: "総合評価", comparison: "過去成績",
    subjects: { math: "算数", japanese: "国語", science: "理科", social: "社会" },
    improvements: "改善点", priorities: "課題", previousEffect: "学習実績から確認", sources: "成績表と履歴",
    nextTest: { day: "2027-01-16", name: "次のカリテ", eventId: "fixture-next", planVersion: "plan--r28", goal: "定着を確認", actions: "直前は復習" },
  };

  it("appends exactly one tutor analysis revision across devices, keeps old revisions and the original test", async () => {
    const test = doc(member.db, root, "tests", analysis.testId);
    const testData = { name: analysis.testName, date: "2026/12/15", reflection: { math: { good: "保存済み" } } };
    await setDoc(test, testData);
    const active = () => true;
    const latest = doc(analysisHeads(device.db, familyId), analysis.testId);
    const synced = new Promise<number>((resolve, reject) => {
      const stop = onSnapshot(latest, { includeMetadataChanges: true }, snapshot => {
        if (!snapshot.metadata.fromCache && snapshot.exists()) {
          stop();
          resolve(Number(snapshot.data().revision));
        }
      }, reject);
    });
    const same = await Promise.all([
      appendTutorAnalysis(member.db, familyId, "rules-member", analysis, active),
      appendTutorAnalysis(device.db, familyId, "rules-member", analysis, active),
    ]);
    expect(same.map(result => result.duplicate).sort()).toEqual([false, true]);
    expect(await synced).toBe(1);
    const second = { ...analysis, baseRevision: 1, overall: "分析後の更新" };
    expect(await appendTutorAnalysis(device.db, familyId, "rules-member", second, active)).toEqual({ revision: 2, duplicate: false });
    await expect(appendTutorAnalysis(member.db, familyId, "rules-member", { ...second, overall: "同時に修正" }, active)).rejects.toThrow("他の端末");
    expect(await appendTutorAnalysis(member.db, familyId, "rules-member", analysis, active)).toMatchObject({ revision: 1, duplicate: true });
    const revisions = await getDocsFromServer(query(analysisRevisions(member.db, familyId, analysis.testId), orderBy("revision", "desc")));
    expect(revisions.docs.map(row => row.data().payload.overall)).toEqual([second.overall, analysis.overall]);
    expect((await getDocFromServer(test)).data()).toEqual(testData);
    await denied(updateDoc(revisions.docs[1].ref, { "payload.child": "書き換え" }));
    await denied(deleteDoc(revisions.docs[1].ref));
    await denied(deleteDoc(latest));
    await deleteDoc(test);
    expect((await getDocsFromServer(analysisRevisions(member.db, familyId, analysis.testId))).size).toBe(2);
  });

  it("restricts tutor analyses to signed-in family members and validates paired writes", async () => {
    const testId = "tutor-permissions";
    const payload = { ...analysis, testId };
    const ref = doc(analysisHeads(member.db, familyId), testId);
    const revisionId = "a".repeat(64);
    const record = doc(analysisRevisions(member.db, familyId, testId), revisionId);
    const data = { revision: 1, authorUid: "rules-member", payload, savedAt: serverTimestamp() };
    const index = { testName: analysis.testName, testDay: analysis.testDay, revision: 1, latestId: revisionId, savedAt: serverTimestamp() };
    await setDoc(doc(member.db, root, "tests", testId), { name: analysis.testName });
    await denied(setDoc(ref, index));
    await denied(setDoc(record, data));
    for (const invalid of [
      { ...data, authorUid: "rules-outsider" },
      { ...data, payload: { ...payload, child: "a".repeat(1501) } },
      { ...data, payload: { ...payload, unsafe: true } },
    ]) {
      const batch = writeBatch(member.db);
      batch.set(ref, index);
      batch.set(record, invalid);
      await denied(batch.commit());
    }
    await appendTutorAnalysis(member.db, familyId, "rules-member", payload, () => true);
    const saved = (await getDocsFromServer(analysisRevisions(member.db, familyId, testId))).docs[0].id;
    for (const client of [outsider, anonymous]) {
      await denied(getDocsFromServer(analysisHeads(client.db, familyId)));
      await denied(getDocFromServer(doc(analysisHeads(client.db, familyId), testId)));
      await denied(getDocsFromServer(analysisRevisions(client.db, familyId, testId)));
      await denied(getDocFromServer(doc(analysisRevisions(client.db, familyId, testId), saved)));
      await denied(setDoc(doc(analysisHeads(client.db, familyId), testId), index));
    }
  });

  it("rejects oversized analysis files and invalid dates before preview", () => {
    expect(parseTutorAnalysis(JSON.stringify(analysis))).toEqual(analysis);
    expect(() => parseTutorAnalysis(" ".repeat(64001))).toThrow("64KB");
    expect(() => parseTutorAnalysis(JSON.stringify({ ...analysis, testDay: "2026-02-30" }))).toThrow("対象テスト");
  });

  it("denies unauthenticated family read and write", async () => {
    await denied(getDocFromServer(doc(anonymous.db, root)));
    await denied(updateDoc(doc(anonymous.db, root), { activeStudyTaskId: "a" }));
  });
  it("allows member family read", async () => {
    expect((await getDocFromServer(doc(member.db, root))).data()?.memberUids).toEqual(["rules-member"]);
  });
  it("denies nonmember family read and update", async () => {
    await denied(getDocFromServer(doc(outsider.db, root)));
    await denied(updateDoc(doc(outsider.db, root), { activeStudyTaskId: "a" }));
  });
  it("denies cross-family access by a member of another family", async () => {
    await denied(getDocFromServer(doc(member.db, `${root}-other`)));
    await denied(setDoc(doc(member.db, `${root}-other/tasks/a`), { status: "in_progress" }));
  });
  it("denies family creation and self-enrollment", async () => {
    await denied(setDoc(doc(member.db, `${root}-new`), { memberUids: ["rules-member"] }));
    await denied(setDoc(doc(outsider.db, root), { memberUids: ["rules-outsider"] }, { merge: true }));
  });
  it("denies adding, removing, replacing or deleting memberUids", async () => {
    for (const uids of [["rules-member", "rules-outsider"], [], ["rules-outsider"]]) {
      await denied(updateDoc(doc(member.db, root), { memberUids: uids }));
    }
    await denied(setDoc(doc(member.db, root), { activeStudyTaskId: null }));
  });
  it("allows only activeStudyTaskId updates and preserves existing fields", async () => {
    await setDoc(doc(member.db, root), { activeStudyTaskId: "a" }, { merge: true });
    await updateDoc(doc(member.db, root), { activeStudyTaskId: null });
    expect((await getDocFromServer(doc(member.db, root))).data()).toMatchObject({ memberUids: ["rules-member"], familyName: "preserved", activeStudyTaskId: null });
  });
  it("denies unknown field addition and existing field modification", async () => {
    await denied(updateDoc(doc(member.db, root), { unknown: true }));
    await denied(updateDoc(doc(member.db, root), { familyName: "changed" }));
    await denied(updateDoc(doc(member.db, root), { activeStudyTaskId: 123 }));
  });
  it("denies family deletion", async () => { await denied(deleteDoc(doc(member.db, root))); });
  it.each(["missing", "empty", "invalid"])("denies access when membership is %s", async (kind) => {
    const id = `${familyId}-${kind}`;
    if (kind !== "missing") await seedFamily(id, [], kind === "invalid" ? { memberUids: { stringValue: "rules-member" } } : {});
    await denied(getDocFromServer(doc(member.db, `families/${id}`)));
    await denied(setDoc(doc(member.db, `families/${id}/tasks/a`), { status: "in_progress" }));
  });
  it("allows a versioned task update and rejects a blind update and hard deletion", async () => {
    const ref = doc(member.db, `${root}/tasks/crud`);
    await setDoc(ref, { status: "in_progress" });
    await denied(updateDoc(ref, { status: "completed" }));
    await updateDoc(ref, { status: "completed", _writeVersion: 1 });
    expect((await getDocFromServer(ref)).data()).toMatchObject({ status: "completed", _writeVersion: 1 });
    expect((await getDocsFromServer(collection(member.db, `${root}/tasks`))).size).toBeGreaterThan(0);
    await denied(deleteDoc(ref));
  });
  it("allows member tests CRUD and list", async () => {
    const ref = doc(member.db, `${root}/tests/crud`);
    await setDoc(ref, { status: "in_progress" });
    await updateDoc(ref, { status: "completed" });
    expect((await getDocFromServer(ref)).data()?.status).toBe("completed");
    expect((await getDocsFromServer(collection(member.db, `${root}/tests`))).size).toBeGreaterThan(0);
    await deleteDoc(ref);
  });
  it("saves a test reflection only for family members and merges changes to different fields", async () => {
    const path = `${root}/tests/reflection`;
    const ref = doc(member.db, path);
    const score = { total4: { score: 320 } };
    const first = { math: { good: "最後まで進めた" } };
    const second = { japanese: { nextTry: "見直す" } };
    const active = () => true;
    await setDoc(ref, score);
    await saveTestReflection(ref, {}, first, active);
    await saveTestReflection(ref, {}, second, active);
    await expect(saveTestReflection(ref, first, { math: { good: "   " } }, active)).rejects.toThrow("Empty reflection");
    await expect(saveTestReflection(doc(member.db, `${path}-missing`), {}, first, active)).rejects.toThrow("Test unavailable");
    for (const client of [anonymous, outsider]) {
      await denied(saveTestReflection(doc(client.db, path), {}, first, active));
    }
    expect((await getDocFromServer(ref)).data()).toEqual({ ...score, reflection: { ...first, ...second } });
  });

  const records = [
    `${root}/rewardLedger/reward`, `${game}/weeks/week`, `${game}/performances/performance`,
    `${game}/rivalBattles/battle`, `${game}/gachaWeeks/week`, `${game}/gachaDraws/draw`, `${game}/gachaExchanges/exchange`,
  ];
  it.each(records)("allows record creation/read but denies update/delete: %s", async (path) => {
    const ref = doc(member.db, path);
    await setDoc(ref, { createdAt: 1 });
    expect((await getDocFromServer(ref)).exists()).toBe(true);
    await denied(updateDoc(ref, { createdAt: 2 }));
    await denied(deleteDoc(ref));
  });
  it.each([game, `${game}/gacha/state`])("allows mutable state creation/read/update but denies delete: %s", async (path) => {
    const ref = doc(member.db, path);
    await setDoc(ref, { fans: 0 });
    await updateDoc(ref, { fans: 1 });
    expect((await getDocFromServer(ref)).data()?.fans).toBe(1);
    await denied(deleteDoc(ref));
  });
  it.each([`${root}/tasks/a`, `${root}/tests/a`, game, `${game}/gacha/state`, ...records])("denies anonymous and nonmember subcollection read/write: %s", async (path) => {
    for (const client of [anonymous, outsider]) {
      const ref = doc(client.db, path);
      await denied(getDocFromServer(ref));
      await denied(setDoc(ref, { unauthorized: true }));
      await denied(updateDoc(ref, { unauthorized: true }));
      await denied(deleteDoc(ref));
    }
  });
  it("denies nonmember task queries", async () => {
    await denied(getDocsFromServer(collection(outsider.db, `${root}/tasks`)));
  });
  it("denies unknown collections and unsupported game/gacha documents", async () => {
    for (const path of [`${root}/unknown/a`, `${root}/game/unknown`, `${game}/gacha/unknown`, "users/rules-member"]) {
      await denied(getDocFromServer(doc(member.db, path)));
      await denied(setDoc(doc(member.db, path), { value: 1 }));
    }
  });
  it("allows START PAUSE RESUME STOP, sessionId/history updates and idempotent retry", async () => {
    const tasks = collection(member.db, `${root}/tasks`);
    let task: SessionTask = { id: "session", status: "in_progress", currentDuration: 0, sessionStartTime: null, isRunning: false, history: [] };
    await setDoc(doc(tasks, task.id), task);
    const commit = async (kind: "start" | "pause" | "save", operationId: string, at: number) => {
      const op = { taskId: task.id, kind, operationId, at, sessionId: getStudySessionId(task) };
      const result = await commitStudySessionOperation(member.db, tasks, op);
      task = result.tasks.find((item) => item.id === task.id)!;
      return { result, op };
    };
    expect((await commit("start", "start", 1000)).result.status).toBe("applied");
    expect((await commit("pause", "pause", 61000)).result.status).toBe("applied");
    expect((await commit("start", "resume", 62000)).result.status).toBe("applied");
    const stop = await commit("save", "stop", 122000);
    expect(stop.result.status).toBe("applied");
    expect(task.history).toEqual([expect.objectContaining({ id: "resume", duration: 120 })]);
    expect((await commitStudySessionOperation(member.db, tasks, stop.op)).status).toBe("duplicate");
    expect((await getDocFromServer(doc(tasks, task.id))).data()?.history).toHaveLength(1);
    expect((await getDocFromServer(doc(member.db, root))).data()?.activeStudyTaskId).toBeNull();
  });
  it("denies nonmember START transaction", async () => {
    await denied(commitStudySessionOperation(outsider.db, collection(outsider.db, `${root}/tasks`), { taskId: "session", kind: "start", operationId: "attack", sessionId: "resume", at: 123000 }));
  });
});
