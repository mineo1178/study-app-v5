import { collection, doc, runTransaction, serverTimestamp, type Firestore } from "firebase/firestore";
import { canonical } from "./planning/schedule";
import { validateTutorAnalysis, type TutorAnalysis } from "./tutor-analysis";

export const analysisHeads = (db: Firestore, family: string) => collection(db, "families", family, "tutorAnalyses");
export const analysisRevisions = (db: Firestore, family: string, testId: string) =>
  collection(doc(analysisHeads(db, family), testId), "revisions");

export async function appendTutorAnalysis(
  db: Firestore, family: string, uid: string, candidate: TutorAnalysis, active: () => boolean,
) {
  const payload = validateTutorAnalysis(candidate);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(payload)));
  const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const head = doc(analysisHeads(db, family), payload.testId);
  const record = doc(analysisRevisions(db, family, payload.testId), key);

  const commit = () => runTransaction(db, async transaction => {
    if (!active()) throw Error("アカウントが切り替わりました。");
    const [current, previous, test] = await Promise.all([
      transaction.get(head), transaction.get(record), transaction.get(doc(db, "families", family, "tests", payload.testId)),
    ]);
    if (!active()) throw Error("アカウントが切り替わりました。");
    if (previous.exists()) {
      if (canonical(previous.data().payload) !== canonical(payload)) throw Error("同じ分析IDの内容が一致しません。");
      return { revision: previous.data().revision as number, duplicate: true };
    }
    if (!test.exists()) throw Error("対象テストが削除されたか、まだ登録されていません。");
    if (test.data().name !== payload.testName) throw Error("対象テスト名が一致しません。");
    if ((current.data()?.revision ?? 0) !== payload.baseRevision) {
      throw Error("他の端末で分析が更新されました。最新の改訂番号を確認して候補を作り直してください。");
    }
    const revision = payload.baseRevision + 1;
    transaction.set(record, { payload, revision, authorUid: uid, savedAt: serverTimestamp() });
    transaction.set(head, { testName: payload.testName, testDay: payload.testDay, revision, latestId: key, savedAt: serverTimestamp() });
    return { revision, duplicate: false };
  });
  try {
    return await commit();
  } catch (error) {
    // As in schedule imports, an immutable rule can reject the concurrent
    // writer before Firestore reports a retryable transaction conflict.
    if ((error as { code?: string }).code === "permission-denied" && active()) return commit();
    throw error;
  }
}
