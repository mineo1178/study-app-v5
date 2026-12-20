import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { limit, onSnapshot, orderBy, query, type Firestore } from "firebase/firestore";
import { SUBJECTS } from "../review/model";
import { reflectionSubjects } from "../test-reflection";
import { ANALYSIS_FILE_LIMIT, ANALYSIS_PAGE_SIZE, parseTutorAnalysis, validateTutorAnalysis, type TutorAnalysis } from "../tutor-analysis";
import { analysisHeads, analysisRevisions, appendTutorAnalysis } from "../tutor-analysis-repository";

type Index = { id: string; testName: string; testDay: string; revision: number };
type Entry = { revision: number; payload: TutorAnalysis };
type Props = {
  db: Firestore;
  family: string;
  uid: string;
  active: () => boolean;
  tests: { id: string; name: string }[];
  onOpenChange?: (open: boolean) => void;
  currentPlanVersion: string | null;
};

const dateTime = (value: string) => new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo",
}).format(new Date(value));

function AnalysisText({ report, currentPlanVersion }: { report: TutorAnalysis; currentPlanVersion: string | null }) {
  const { nextTest } = report;
  return (
    <div className="min-w-0 space-y-3 break-words">
      <h4 className="font-bold">{report.testDay} {report.testName}</h4>
      <p className="text-sm">分析日 {dateTime(report.analyzedAt)} JST</p>
      <section aria-label="本人向け" className="rounded-xl bg-sky-50 p-3">
        <h5 className="mb-2 font-bold">本人向け</h5>
        <p className="whitespace-pre-wrap">{report.child}</p>
      </section>
      <details className="rounded-xl border border-slate-200 p-3">
        <summary className="cursor-pointer font-bold">保護者向けの詳細</summary>
        <dl className="mt-3 space-y-3">
          <div><dt className="font-bold">総合評価</dt><dd className="whitespace-pre-wrap">{report.overall}</dd></div>
          {reflectionSubjects.map(subject => (
            <div key={subject}><dt className="font-bold">{SUBJECTS[subject]}</dt><dd className="whitespace-pre-wrap">{report.subjects[subject]}</dd></div>
          ))}
          {([
            ["過去成績との比較", report.comparison], ["改善した点", report.improvements],
            ["優先課題", report.priorities], ["前回の改善策の効果", report.previousEffect], ["参照データ", report.sources],
          ] as const).map(([label, value]) => (
            <div key={label}><dt className="font-bold">{label}</dt><dd className="whitespace-pre-wrap">{value}</dd></div>
          ))}
        </dl>
      </details>
      <section aria-label="次回テストと学習計画" className="rounded-xl border border-slate-200 p-3">
        <h5 className="font-bold">{nextTest.day} {nextTest.name}</h5>
        <p className="whitespace-pre-wrap">{nextTest.goal}</p>
        <p className="whitespace-pre-wrap">{nextTest.actions}</p>
        <p className="mt-2 text-sm">関連計画 {nextTest.planVersion ?? "作成・照合待ち"}
          {currentPlanVersion && currentPlanVersion !== nextTest.planVersion && ` ／ 現在の採用 ${currentPlanVersion}`}
        </p>
        <a className="text-sky-800 underline" href="#household-study-schedule">学習スケジュールを見る</a>
      </section>
    </div>
  );
}

export function TutorAnalyses({ db, family, uid, active, tests, onOpenChange, currentPlanVersion }: Props) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState<Index[] | null>(null);
  const [picked, setPicked] = useState("");
  const [selectedRevision, setSelectedRevision] = useState(0);
  const [pageSize, setPageSize] = useState(ANALYSIS_PAGE_SIZE);
  const [history, setHistory] = useState<{ testId: string; entries: Entry[] } | null>(null);
  const [readError, setReadError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [candidate, setCandidate] = useState<TutorAnalysis | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputGeneration = useRef(0);
  const saving = useRef(false);
  const test = index?.find(item => item.id === picked) ?? index?.[0];
  const testId = test?.id;
  const entries = history?.testId === testId ? history?.entries : undefined;
  const report = entries?.find(entry => entry.revision === selectedRevision) ?? entries?.[0];
  const validTarget = candidate && tests.some(item => item.id === candidate.testId && item.name === candidate.testName);

  useEffect(() => () => { onOpenChange?.(false); }, [onOpenChange]);

  useEffect(() => {
    if (!open) return;
    return onSnapshot(query(analysisHeads(db, family), orderBy("testDay", "desc")), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites || !active()) return;
      setReadError("");
      setIndex(snapshot.docs.map(row => ({ ...(row.data() as Omit<Index, "id">), id: row.id })));
    }, () => {
      setIndex(null);
      setReadError("家庭教師の分析を読み込めません。");
    });
  }, [open, db, family, active]);

  useEffect(() => {
    if (!open || !testId) return;
    const historyQuery = query(analysisRevisions(db, family, testId), orderBy("revision", "desc"), limit(pageSize + 1));
    return onSnapshot(historyQuery, { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites || !active()) return;
      try {
        const next = snapshot.docs.map(row => ({
          revision: row.data().revision as number, payload: validateTutorAnalysis(row.data().payload),
        }));
        setHistory({ testId, entries: next });
        setHistoryError("");
      } catch {
        setHistory(null);
        setHistoryError("保存済み分析の形式を確認してください。");
      }
    }, () => {
      setHistory(null);
      setHistoryError("分析の改訂履歴を読み込めません。");
    });
  }, [open, testId, db, family, pageSize, active]);

  function selectTest(id: string) {
    setPicked(id);
    setSelectedRevision(0);
    setPageSize(ANALYSIS_PAGE_SIZE);
    setHistoryError("");
  }

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    const generation = ++inputGeneration.current;
    setCandidate(null);
    setError("");
    setMessage("");
    if (!file) return;
    try {
      if (file.size > ANALYSIS_FILE_LIMIT) throw Error("分析ファイルは64KBまでです。");
      const next = parseTutorAnalysis(await file.text());
      if (generation !== inputGeneration.current || !active()) return;
      setCandidate(next);
    } catch (reason) {
      if (generation === inputGeneration.current && active()) setError(reason instanceof Error ? reason.message : "候補を開けませんでした。");
    }
  }

  async function save() {
    if (!candidate || !validTarget || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await appendTutorAnalysis(db, family, uid, candidate, active);
      if (!active()) return;
      selectTest(candidate.testId);
      setCandidate(null);
      setMessage(result.duplicate ? `改訂${result.revision}は保存済みです。` : `改訂${result.revision}を保存しました。`);
    } catch (reason) {
      if (active()) setError(reason instanceof Error && !(reason instanceof DOMException)
        ? reason.message : "分析を保存できませんでした。");
    } finally {
      saving.current = false;
      if (active()) setBusy(false);
    }
  }

  return (
    <details className="schedule-import-notice min-w-0" onToggle={event => { const expanded=event.currentTarget.open; setOpen(expanded); onOpenChange?.(expanded); }}>
      <summary className="font-bold">家庭教師の成績分析</summary>
      {open && <div className="space-y-4">
        {readError ? <p role="alert">{readError}</p> : !index ? <p role="status">分析一覧を確認中です。</p>
          : !index.length ? <p>保存された分析はまだありません。</p> : (
            <label className="block text-sm font-medium">分析を見るテスト
              <select value={testId ?? ""} onChange={event => selectTest(event.target.value)}
                className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white p-2 text-base">
                {index.map(item => <option key={item.id} value={item.id}>{item.testDay} {item.testName}</option>)}
              </select>
            </label>
          )}
        {testId && (historyError ? <p role="alert">{historyError}</p> : !report ? <p role="status">改訂履歴を確認中です。</p> : (
          <div className="space-y-3">
            <label className="block text-sm font-medium">改訂履歴
              <select value={report.revision} onChange={event => setSelectedRevision(Number(event.target.value))}
                className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white p-2 text-base">
                {entries?.slice(0, pageSize).map(entry => (
                  <option key={entry.revision} value={entry.revision}>改訂{entry.revision} ／ {dateTime(entry.payload.analyzedAt)}</option>
                ))}
              </select>
            </label>
            {(entries?.length ?? 0) > pageSize && <button type="button" className="underline" onClick={() => setPageSize(pageSize + ANALYSIS_PAGE_SIZE)}>さらに前の改訂を表示</button>}
            <AnalysisText report={report.payload} currentPlanVersion={currentPlanVersion} />
          </div>
        ))}
        <details className="rounded-xl border border-slate-200 p-3">
          <summary className="cursor-pointer font-bold">保護者向けの取込</summary>
          <label className="mt-3 block text-sm font-medium">分析JSON
            <input className="mt-1 block w-full text-sm" type="file" accept=".json,application/json" disabled={busy} onChange={loadFile} />
          </label>
          {candidate && <div aria-label="分析の保存前プレビュー" className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3">
            <p>保存前のプレビュー ／ 基準の改訂 {candidate.baseRevision}</p>
            <AnalysisText report={candidate} currentPlanVersion={currentPlanVersion} />
            {!validTarget && <p role="alert">対象テストの登録と試験名を確認してください。</p>}
            <button type="button" className="rounded-lg bg-sky-800 px-3 py-2 font-bold text-white disabled:opacity-50"
              disabled={busy || !validTarget} onClick={save}>{busy ? "保存中…" : "この分析を履歴に追加"}</button>
          </div>}
          {error && <p role="alert" className="mt-2">{error}</p>}
          {message && <p role="status" className="mt-2">{message}</p>}
        </details>
      </div>}
    </details>
  );
}
