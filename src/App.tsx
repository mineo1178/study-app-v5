import { recordTutorAction, tutorWorkflow, type TutorPlan } from "./planning/tutor-workflow";
import { TutorInstructions, type TutorSave } from "./components/TutorInstructions";
import { TodayStudyPlan } from "./components/TodayStudyPlan";
import { TutorAnalyses } from "./components/TutorAnalyses";
import { projectTutorDates } from "./planning/tutor-dates";
import { tutorGantt } from "./planning/tutor-gantt";
import { DEFAULT_CALENDAR } from "./planning/events";
import { displayItem } from "./planning/gantt-display";
import { usePlanningCalculation } from "./planning/use-planning-calculation";
import { planOf } from "./planning/model";
import { saveTaskPlan } from "./planning/repository";
import { useLearningSchedule } from "./planning/use-learning-schedule";
import { getJstDay } from "./review/model";
import {bindingFamily} from './planning/material-binding';
import {useMaterialBindings} from './planning/use-material-bindings';
import {taskDisplayName} from './planning/material-display';
import {archiveTasks,restoreTask,isDeletedTask,updateTaskSafely,taskUpdateBase,createTasksSafely} from './task-safety';
import {DeletedTasks,type DeletedTask} from './components/DeletedTasks';
import { studyTargetAverage } from "./planning/target-time";
import { TargetTime } from "./components/TargetTime";
import { StudyGantt } from "./components/StudyGantt";
import type { TaskPlan } from "./planning/model";
import { commitTokyoDomePerformance, prepareTokyoDomePerformance, type TokyoDomeResult } from "./game/tokyo-dome";
import { getStudyRewardPreview } from "./game/study-reward-preview";
import { DailyCalculation, CalculationInput } from "./components/DailyCalculation";
import { TestReflections } from "./components/TestReflections";
import { mergeReflection, saveTestReflection, type TestReflection } from "./test-reflection";
import { ReviewWorkspace } from "./components/ReviewWorkspace";
import { isCalculationTask } from "./daily-calculation-view";
import { getJstDateKey, type CalculationAttempt } from "./daily-calculation";
import { StudyReview } from "./components/StudyReview";
import { useStudyObserver } from "./use-study-observer";
import type { StudyObservation } from "./study-idle";
import { getIdleDeadline, getStudyStopReview } from "./study-idle";
import type { ReviewReason } from "./study-idle";
import type { StudyHistoryEntry } from "./study-utils";
import { commitArenaPerformance, prepareArenaPerformance, type ArenaResult } from "./game/arena";
import type { ArenaLiveId } from "./game/arena-progression";
import { createSessionCache } from "./session-cache";
import { useFamilySession, type FamilySession } from "./use-family-session";
import React, {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
} from "react";
import {
  Clock,
  Play,
  Pause,
  Plus,
  Trash2,
  CheckCircle,
  Circle,
  Edit2,
  ChevronDown,
  Award,
  X,
  Zap,
  Layers,
  History,
  LayoutDashboard,
  TrendingUp,
  Calendar as CalendarIcon,
  PieChart as PieChartIcon,
  BarChart2,
  AlertTriangle,
  RefreshCw,
  CloudOff,
  Cloud,
  FileText,
  FlaskConical,
  LogIn,
  LogOut,
} from "lucide-react";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { initializeApp } from "firebase/app";
import {
  getAuth,
  signInWithEmailAndPassword,
} from "firebase/auth";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  query,
  getDoc,
  runTransaction,
  type DocumentData,
} from "firebase/firestore";
import {
  getElapsedSeconds,
  getDuplicateTimerUpdates,
  getPausedTaskUpdates,
  getSessionReviewFlags,
  mergeSyncedTasks,
  mergeSyncedTask,
  savedLearningTask,
  subscribeTimerVisibility,
  type SessionReviewFlag,
  getSubjectTaskStats,
  getTaskStats,
} from "./study-utils";
import { ProducerHome } from "./components/game/ProducerHome";
import { useEncoreGame } from "./game/use-encore-game";
import type { EncoreTask, EncoreReadStatus } from "./game/encore";
import { createInitialGameState, normalizeGameState } from "./game/config";
import { getWeeklyGoalMinutes, getWeekStudyMinutes } from "./game/progression";
import { canRecruitThirdMember, claimRewards, getSessionActivityPoints, getUnclaimedRewards, getYunaRecruitmentStatus, joinNextMember, lessonMember, recruitThirdMember, recruitYuna } from "./game/rewards";
import type { ProducerGameState } from "./game/types";
import { getNextBonusGap, getTestBoost, type TestKind } from "./game/test-bonus";
import { calculateBoostedPoints, getHighestBoost } from "./game/test-bonus";
import { createWeeklyResult, getUnfinalizedWeeks, hasPendingStudyReviewForWeek, mergeWeeklyResults } from "./game/weekly";
import { commitStudySessionOperation, createStudySessionOperation, drainStudySessionOperations, getStudySessionId, prepareStudySessionOperation, studyRecoveryReason, type StudySessionOperation } from "./study-session";
import { StudySaveError, studySaveMessage } from "./study-save-error";
import { downloadJson } from "./planning/download-json";
import type { WeeklyResult } from "./game/types";
import type { Performance, RivalBattleRecord } from "./game/types";
import { NOVA_STAGES, SPARKLE_STAGES } from "./game/config";
import { calculateAudience, calculateFanGain, canPerformLive, createSong, getCurrentVenue, getLiveCost, getLiveRating, isRegionalHallSoldOut, isVenueSoldOut } from "./game/song-live";
import { applySongAffinityToBattleStats, calculateBattleStats, calculateRivalBattleResult, canStartNovaStage1, canStartNovaStage2, canStartRivalBattle, canStartSparkleStage2, getRivalBattleRewards } from "./game/rival-battle";
import { applyLeaderSkillToBattleStats, applyLeaderSkillToLiveFanGain, getFormationSnapshot, setLeader } from "./game/leader-skills";
import { createSampleGachaDraws, createSampleGachaState, exchangeStarFragments, getNextTicketThreshold, grantWeeklyGachaReward, normalizeGachaDraw, normalizeGachaState, resolveGachaDraw, applyTrainingItem, calculateWeeklyGachaReward } from "./game/gacha/logic";
import type { GachaDraw, GachaRandomRolls, GachaState, GachaTicketType, GachaWeek } from "./game/gacha/types";
import type { IdolAbility } from "./game/types";
import { normalizeFormation } from "./game/formation";
import { GACHA_FEATURE_START_DATE } from "./game/gacha/config";
import { createGameFirestoreRefs } from "./game/firestore-repository";
import { commitTourPerformance, prepareTourPerformance, type TourPerformanceResult } from "./game/tour/repository";
import type { TourStopId } from "./game/tour/types";
import { commitMajorDebutPerformance, prepareMajorDebutPerformance, type MajorDebutResult } from "./game/major-debut";
import { DeviceTestPanel } from "./components/DeviceTestPanel";
import { configureDiagnostics, diagnosticReasonText, isDeviceTestEnabled, normalizeDiagnosticError, recordDiagnostic, scopedDiagnosticRecorder, type DeviceTestEventType } from "./device-test";
import { DiagnosticButton } from "./components/DiagnosticButton";
import { useTimerDiagnostics } from "./use-timer-diagnostics";

// ==========================================
// Firebase Initialization (Vite + Vercel)
// ==========================================

const getEnv = (key: string): string | undefined => {
  try {
    return (import.meta as any).env?.[key];
  } catch {
    return undefined;
  }
};

const firebaseConfig = {
  apiKey: getEnv("VITE_FIREBASE_API_KEY"),
  authDomain: getEnv("VITE_FIREBASE_AUTH_DOMAIN"),
  projectId: getEnv("VITE_FIREBASE_PROJECT_ID"),
  storageBucket: getEnv("VITE_FIREBASE_STORAGE_BUCKET"),
  messagingSenderId: getEnv("VITE_FIREBASE_MESSAGING_SENDER_ID"),
  appId: getEnv("VITE_FIREBASE_APP_ID"),
};

const hasFirebaseConfig =
  !!firebaseConfig.apiKey &&
  !!firebaseConfig.authDomain &&
  !!firebaseConfig.projectId &&
  !!firebaseConfig.appId;

let auth: ReturnType<typeof getAuth> | null = null;

if (hasFirebaseConfig) {
  try {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    getFirestore(app);
  } catch (e) {
    console.error("Firebase init error", e);
  }
}

// ==========================================
// 1. Type Definitions & Constants
// ==========================================

const FAMILY_ID = "oomine-study-2026";
const APP_VERSION = "v1.89.58";

function boostForTests(tests: TestResult[]) {
  const kinds: Record<string, TestKind> = { curriculum: "カリテ", kumiwake: "組分け", hantei: "判定" };
  const boosts = Object.entries(kinds).map(([type, kind]) => {
    const sameType = tests.filter(hasTotalDeviation).filter(test => test.type === type).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return sameType.length > 1 ? getTestBoost(kind, sameType[0].total4.dev - sameType[1].total4.dev) : 0;
  });
  return getHighestBoost(boosts);
}


const UNSCHEDULED_TUTOR_GUIDE: TutorPlan = { scope: null, steps: [] };

// Firestore Path 固定（変更禁止）
// 実DB構造:
// families/oomine-study-2026/tasks
// families/oomine-study-2026/tests
const FIRESTORE_ROOT = ["families", FAMILY_ID] as const;
const { getGameDoc, getRewardLedgerDoc, getPerformancesCol, getPerformanceDoc } = createGameFirestoreRefs(FIRESTORE_ROOT);

// Firestore Path Helpers
const getTasksCol = (database: any) =>
  collection(database, ...FIRESTORE_ROOT, "tasks");

const getTestsCol = (database: any) =>
  collection(database, ...FIRESTORE_ROOT, "tests");

const getTaskDoc = (database: any, id: string) =>
  doc(database, ...FIRESTORE_ROOT, "tasks", id);

const getTestDoc = (database: any, id: string) =>
  doc(database, ...FIRESTORE_ROOT, "tests", id);
const getWeeksCol = (database: ReturnType<typeof getFirestore>) => collection(database, ...FIRESTORE_ROOT, "game", "idol-produce", "weeks");
const getWeekDoc = (database: ReturnType<typeof getFirestore>, weekId: string) => doc(database, ...FIRESTORE_ROOT, "game", "idol-produce", "weeks", weekId);
const getRivalBattlesCol = (database: ReturnType<typeof getFirestore>) => collection(database, ...FIRESTORE_ROOT, "game", "idol-produce", "rivalBattles");
const getRivalBattleDoc = (database: ReturnType<typeof getFirestore>, id: string) => doc(database, ...FIRESTORE_ROOT, "game", "idol-produce", "rivalBattles", id);
const getGachaStateDoc = (database: ReturnType<typeof getFirestore>) => doc(database, ...FIRESTORE_ROOT, "game", "idol-produce", "gacha", "state");
const getGachaWeekDoc = (database: ReturnType<typeof getFirestore>, weekId: string) => doc(database, ...FIRESTORE_ROOT, "game", "idol-produce", "gachaWeeks", weekId);
const getGachaDrawDoc = (database: ReturnType<typeof getFirestore>, drawId: string) => doc(database, ...FIRESTORE_ROOT, "game", "idol-produce", "gachaDraws", drawId);
const getGachaDrawsCol = (database: ReturnType<typeof getFirestore>) => collection(database, ...FIRESTORE_ROOT, "game", "idol-produce", "gachaDraws");
const getGachaExchangeDoc = (database: ReturnType<typeof getFirestore>, exchangeId: string) => doc(database, ...FIRESTORE_ROOT, "game", "idol-produce", "gachaExchanges", exchangeId);

// Cache Keys
const CACHE_KEY_TASKS = `study-app-v5-${FAMILY_ID}-tasks`;
const CACHE_KEY_TESTS = `study-app-v5-${FAMILY_ID}-tests`;
const CACHE_KEY_PENDING_TASK_UPDATES = `study-app-v5-${FAMILY_ID}-pending-task-updates`;
const studyStopKey = (id: string) => "study-app-v5-" + FAMILY_ID + "-session-stop/" + id;
const CACHE_KEY_SESSION_OPERATIONS = `study-app-v5-${FAMILY_ID}-session-operations`;
const CACHE_KEY_GAME = `study-app-v5-${FAMILY_ID}-idol-game`;
const DEVICE_TEST_ENABLED = typeof window !== "undefined" && isDeviceTestEnabled(window.location.search);

type Subject = "math" | "japanese" | "science" | "social";

interface SubjectConfig {
  id: Subject;
  label: string;
  short: string;
  color: string;
  bg: string;
  lightBg: string;
  border: string;
  hex: string;
}

interface Task extends StudyObservation {
  scheduleActuals?: Record<string, import("./planning/schedule").ScheduleActual>;
  planning?: TaskPlan;
  targetSeconds?: number;
  timerMode?: "first" | "redo";
  timerUnits?: number;
  timerGraded?: boolean;
  timerOperationCheck?: boolean;
  id: string;
  unit: string;
  subject: Subject;
  category: string;
  title: string;
  materialName: string;
  status: "not_started" | "in_progress" | "completed";
  currentDuration: number;
  sessionStartTime: number | null;
  sessionId?: string;
  isRunning: boolean;
  lastActivityAt?: number;
  lastUpdatedAt: number;
  pendingSync?: boolean;
  currentMemo: string;
  history: (StudyHistoryEntry & {
    id: string;
    date: string;
    duration: number;
    memo: string;
    startAt?: number;
    endAt?: number;
    creditedDuration?: number;
    reviewFlags?: SessionReviewFlag[];
  })[];
  sessionReviewFlags?: SessionReviewFlag[];
  sessionReviewReasons?: ReviewReason[];
  createdAt: string;
}

type TestGrade = { score?: number | null; maxScore?: number; avg?: number | null; dev?: number | null; rank?: string };

interface TestResult {
  reflection?: TestReflection;
  reflectionRecordedDay?: string;
  id: string;
  date: string;
  name: string;
  type: string;
  subjects?: Partial<Record<Subject, TestGrade>>;
  total4?: TestGrade;
}

const testIdentity = (test: Pick<TestResult, "date" | "name">) =>
  JSON.stringify([test.date.replace(/\//g, "-"), test.name.trim()]);
const hasTestGrades = (test: TestResult) =>
  [test.total4, ...Object.values(test.subjects ?? {})].some(grade =>
    grade && (grade.score != null || grade.avg != null || grade.dev != null || Boolean(grade.rank)));
const hasTotalDeviation = (test: TestResult): test is TestResult & { total4: { dev: number } } =>
  typeof test.total4?.dev === "number" && Number.isFinite(test.total4.dev);

const SUBJECT_CONFIG: Record<Subject, SubjectConfig> = {
  math: {
    id: "math",
    label: "算数",
    short: "算",
    color: "text-blue-600",
    bg: "bg-blue-500",
    lightBg: "bg-blue-50",
    border: "border-blue-200",
    hex: "#2563eb",
  },
  japanese: {
    id: "japanese",
    label: "国語",
    short: "国",
    color: "text-rose-600",
    bg: "bg-rose-500",
    lightBg: "bg-rose-50",
    border: "border-rose-200",
    hex: "#e11d48",
  },
  science: {
    id: "science",
    label: "理科",
    short: "理",
    color: "text-amber-600",
    bg: "bg-amber-500",
    lightBg: "bg-amber-50",
    border: "border-amber-200",
    hex: "#d97706",
  },
  social: {
    id: "social",
    label: "社会",
    short: "社",
    color: "text-emerald-600",
    bg: "bg-emerald-500",
    lightBg: "bg-emerald-50",
    border: "border-emerald-200",
    hex: "#059669",
  },
};

const TEST_TYPE_CONFIG: Record<
  string,
  { label: string; color: string; activeClass: string }
> = {
  kumiwake: {
    label: "組分け",
    color: "text-purple-700",
    activeClass: "bg-purple-600 text-white border-purple-600",
  },
  curriculum: {
    label: "カリテ",
    color: "text-slate-700",
    activeClass: "bg-slate-600 text-white border-slate-600",
  },
  hantei: {
    label: "判定",
    color: "text-orange-700",
    activeClass: "bg-orange-600 text-white border-orange-600",
  },
};

const CURRICULUM_PRESETS: Record<
  Subject,
  { category: string; items: string[] }[]
> = {
  math: [
    { category: "予習シリーズ", items: ["類題", "基本問題", "練習問題"] },
    {
      category: "演習問題集",
      items: ["基本問題", "練習問題", "トレーニング", "実戦演習"],
    },
    { category: "計算", items: ["①", "②", "③", "④", "⑤", "⑥", "⑦"] },
    {
      category: "プリント",
      items: [
        "確認テストB",
        "確認テストS",
        "確認テストA",
        "計算テストS",
        "計算テストA",
      ],
    },
  ],
  japanese: [
    { category: "予習シリーズ", items: ["基本問題", "発展問題", "言語知識"] },
    { category: "漢字とことば", items: ["漢字練習", "漢字確認"] },
    { category: "演習問題集", items: ["演習問題集"] },
    { category: "練成問題", items: ["言語知識", "文章問題"] },
  ],
  science: [
    { category: "予習シリーズ", items: ["要点チェック"] },
    {
      category: "演習問題集",
      items: ["まとめてみよう", "基本問題", "練習問題", "発展問題"],
    },
    {
      category: "プリント",
      items: ["確認テストB", "確認テストS", "確認テストA"],
    },
    { category: "練成問題", items: ["トレーニング", "基本問題", "練習問題"] },
  ],
  social: [
    { category: "予習シリーズ", items: ["要点チェック"] },
    {
      category: "演習問題集",
      items: ["まとめてみよう", "練習問題", "発展問題"],
    },
    {
      category: "プリント",
      items: ["確認テストB", "確認テストS", "確認テストA"],
    },
    { category: "練成問題", items: ["トレーニング", "基本問題", "練習問題"] },
  ],
};

const formatTime = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h${m}m`;
  return `${m}m${s}s`;
};

// ==========================================
// Local Storage Cache Helpers
// ==========================================
const toMillis = (value: any): number => {
  if (!value) return 0;
  if (typeof value === "number") return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") {
    return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1000000);
  }
  return 0;
};

const normalizeTask = (task: Task): Task => ({
  ...task,
  currentDuration: Number(task.currentDuration || 0),
  sessionStartTime: task.sessionStartTime ? toMillis(task.sessionStartTime) : null,
  lastActivityAt: task.lastActivityAt ? toMillis(task.lastActivityAt) : undefined,
  lastUpdatedAt: toMillis(task.lastUpdatedAt) || Date.now(),
  history: Array.isArray(task.history)
    ? task.history.map((h) => ({
        ...h,
        startAt: h.startAt ? toMillis(h.startAt) : undefined,
        endAt: h.endAt ? toMillis(h.endAt) : undefined,
      }))
    : [],
});

const mergeTasksFromCloud = (localTasks: Task[], cloudTasks: Task[]): Task[] => {
  return mergeSyncedTasks(localTasks.map(normalizeTask), cloudTasks.map(normalizeTask))
    .sort((a, b) => toMillis(b.lastUpdatedAt) - toMillis(a.lastUpdatedAt));
};

const isLegacyTimerUpdate = (updates: Record<string, unknown>) =>
  ["isRunning", "sessionStartTime", "currentDuration", "history"].some((key) => key in updates);

// ==========================================
// Helper: Generate Dummy Data
// ==========================================
const generateDummyTasks = (seed = 20260905): Task[] => {
  let randomState = seed >>> 0;
  const random = () => {
    randomState = (randomState * 1664525 + 1013904223) >>> 0;
    return randomState / 0x100000000;
  };
  const tasks: Task[] = [];
  const subjects: Subject[] = ["math", "japanese", "science", "social"];
  const today = new Date();

  [14, 13].forEach((unitNum) => {
    const unit = `第${unitNum}回`;
    subjects.forEach((subj) => {
      const presets = CURRICULUM_PRESETS[subj];
      presets.forEach((cat) => {
        cat.items.forEach((item, idx) => {
          const hasHistory = random() > 0.3;
          const history = [];

          if (hasHistory) {
            const entries = Math.floor(random() * 3) + 1;
            for (let i = 0; i < entries; i++) {
              const daysAgo = Math.floor(random() * 30);
              const date = new Date(today);
              date.setDate(today.getDate() - daysAgo);
              const duration = (Math.floor(random() * 40) + 10) * 60;
              const startAt = new Date(date).setHours(
                8 + Math.floor(random() * 10),
                Math.floor(random() * 4) * 15,
                0,
                0,
              );
              const endAt = startAt + duration * 1000;
              history.push({
                id: random().toString(36).slice(2, 11),
                date: `${date.getMonth() + 1}/${date.getDate()}`,
                duration,
                memo: random() > 0.7 ? "難しかった" : "",
                startAt,
                endAt,
              });
            }
            history.sort((a, b) => {
              const [ma, da] = a.date.split("/").map(Number);
              const [mb, db] = b.date.split("/").map(Number);
              return ma * 31 + da - (mb * 31 + db);
            });
          }

          tasks.push({
            id: `${unitNum}-${subj}-${idx}-${random().toString(36).slice(2, 7)}`,
            unit,
            subject: subj,
            category: cat.category,
            title: item,
            materialName: `${cat.category} - ${item}`,
            status: hasHistory
              ? Math.random() > 0.5
                ? "completed"
                : "in_progress"
              : "not_started",
            currentDuration: 0,
            sessionStartTime: null,
            isRunning: false,
            lastUpdatedAt: Date.now(),
            currentMemo: "",
            history,
            createdAt: `${today.getMonth() + 1}/${today.getDate()}`,
          });
        });
      });
    });
  });
  return tasks;
};

const INITIAL_TASKS: Task[] = generateDummyTasks();

const INITIAL_TESTS: TestResult[] = [
  {
    id: "t20261109",
    date: "2026/11/09",
    name: "5年公開組分-07",
    type: "kumiwake",
    subjects: {
      math: { score: 90, avg: 97.1, dev: 48.1, rank: "6082/10342" },
      japanese: { score: 75, avg: 69.4, dev: 52.3, rank: "4080/10342" },
      science: { score: 70, avg: 62.9, dev: 53.8, rank: "3805/10069" },
      social: { score: 87, avg: 60.7, dev: 61.4, rank: "1279/10001" },
    },
    total4: { score: 322, avg: 290.7, dev: 53.4, rank: "3844/10001" },
  },
  {
    id: "t20261005",
    date: "2026/10/05",
    name: "5年公開組分-06",
    type: "kumiwake",
    subjects: {
      math: { score: 72, avg: 90.9, dev: 44.6, rank: "7317/10413" },
      japanese: { score: 98, avg: 85.8, dev: 54.8, rank: "3473/10413" },
      science: { score: 76, avg: 77.8, dev: 48.9, rank: "6301/10152" },
      social: { score: 81, avg: 66.8, dev: 55.9, rank: "3457/10075" },
    },
    total4: { score: 327, avg: 322.1, dev: 50.5, rank: "5210/10075" },
  },
];

// ==========================================
// Study Timer Component
// ==========================================
const StrictTimer = React.memo(
  ({
    task,
    updateLocalTask,
    syncTaskToCloud,
    onSaveRecord,
    pauseAllOtherTasks,
    calculationRunning = false,
    relatedHistory = [],
    tutorExercise = false,
  }: {
    task: Task;
    updateLocalTask: (id: string, updates: Partial<Task>) => void;
    syncTaskToCloud: (id: string, cloudUpdates: any) => void;
    onSaveRecord: (task: Task) => Promise<void>;
    pauseAllOtherTasks: (id: string) => Promise<void>;
    calculationRunning?: boolean;
    relatedHistory?: Task["history"];
    tutorExercise?: boolean;
  }) => {
    const [localSeconds, setLocalSeconds] = useState(task.currentDuration);
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState("");
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const startInFlightRef = useRef(false);
    const finishInFlightRef = useRef(false);
    const hiddenAtRef = useRef<number | null>(null);
    const reviewFlagsRef = useRef<SessionReviewFlag[]>(task.sessionReviewFlags || []);
    const isRunning = task.isRunning;
    const [failedOperationId, setFailedOperationId] = useState<string>();
    const [saveRetryable, setSaveRetryable] = useState(false);
    const { pending, confirmedStopIds } = React.useContext(SessionOperationsContext);
    const savedAfterRetry = !!saveError && saveRetryable && !!failedOperationId && confirmedStopIds[task.id] === failedOperationId;
    const savePending = pending().some((operation) => operation.kind === "save" && operation.taskId === task.id && operation.sessionId === getStudySessionId(task));
    const transition = useTimerDiagnostics("study", isSaving ? "saving" : savedAfterRetry ? "saved" : saveError ? (saveRetryable ? "retryable" : "failed") : isRunning ? "running" : task.currentDuration > 0 ? "paused" : task.history.some(entry => entry.reviewStatus === "pending") ? "review_pending" : "idle");
    const targetAverage = studyTargetAverage(task.history, task.timerMode ?? "first", task.timerUnits ?? 0, relatedHistory);
    const saveTimerOptions = (updates: Partial<Task>) => { updateLocalTask(task.id, updates); syncTaskToCloud(task.id, updates); };
    const startReason = calculationRunning ? "OTHER_TIMER" : isSaving ? "SAVING" : savePending ? "SAVE_PENDING" : "NONE";
    const stopReason = calculationRunning ? "OTHER_TIMER" : isSaving ? "SAVING" : localSeconds === 0 ? "ZERO_TIME" : "NONE";

    // 正確な現在秒数を計算するヘルパー（バックグラウンド等で表示が遅延しても正しい秒数を得る）
    const getAccurateSeconds = useCallback(() => {
      return getElapsedSeconds(task);
    }, [task]);

    // 表示更新。操作・無操作の監視は画面全体のobserverで行う。
    useEffect(() => {
      setLocalSeconds(getElapsedSeconds(task));
      if (isRunning) {
        timerRef.current = setInterval(() => {
          const now = Date.now();
          setLocalSeconds(getElapsedSeconds(task, now));
        }, 1000);
      }
      return () => {
        if (timerRef.current) clearInterval(timerRef.current);
      };
    }, [isRunning, task]);

    // バックグラウンド・スリープから復帰した時は表示秒数を補正する。
    useEffect(() => {
      return subscribeTimerVisibility(document, task, setLocalSeconds, () => {
        reviewFlagsRef.current = Array.from(new Set([...reviewFlagsRef.current, "long_background"]));
      }, hiddenAtRef);
    }, [task]);

    const handlePlay = async (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (task.targetSeconds === 0) { setSaveError("目標時間は1秒以上にしてください。"); return; }
      if (task.isRunning || startInFlightRef.current || isSaving || savePending) { recordDiagnostic({ type: "GUARD", source: "study", button: "START", code: startInFlightRef.current ? "BUSY" : task.isRunning ? "WRONG_PHASE" : isSaving ? "SAVING" : "SAVE_PENDING" }); return; }
      recordDiagnostic({ type: "HANDLER", source: "study", button: "START" });
      setSaveError("");
      startInFlightRef.current = true;
      // タイマー排他制御：他のタイマーをすべてストップさせる
      try {
        await pauseAllOtherTasks(task.id);

        const startTime = Date.now();
        const operation = createStudySessionOperation({ ...task, targetSeconds: task.targetSeconds ?? targetAverage.seconds }, "start", startTime);
        reviewFlagsRef.current = task.currentDuration > 0 ? task.sessionReviewFlags ?? [] : [];
        hiddenAtRef.current = null;

        updateLocalTask(task.id, {
        isRunning: true,
        sessionStartTime: startTime,
        sessionId: operation.operationId,
        lastActivityAt: startTime,
        lastUpdatedAt: startTime,
        pendingSync: true,
        sessionReviewFlags: task.currentDuration > 0 ? task.sessionReviewFlags ?? [] : [],
        lastUserActivityAt: startTime,
        hiddenSince: null,
        status:
          task.status === "not_started" || task.status === "completed"
            ? "in_progress"
            : task.status,
        });

        syncTaskToCloud(task.id, {
        __studyOperation: operation,
        isRunning: true,
        sessionStartTime: startTime,
        lastActivityAt: startTime,
        lastUpdatedAt: startTime,
        sessionReviewFlags: reviewFlagsRef.current,
        status:
          task.status === "not_started" || task.status === "completed"
            ? "in_progress"
            : task.status,
        });
      } finally {
        startInFlightRef.current = false;
      }
    };

    const handlePauseClick = () => {
      recordDiagnostic({ type: "HANDLER", source: "study", button: "PAUSE" });
      const now = Date.now();
      const operation = createStudySessionOperation(task, "pause", now);
      syncTaskToCloud(task.id, {
        __studyOperation: operation,
      });
    };

    const handleStopAndSave = async () => {
      const log = scopedDiagnosticRecorder();
      if (finishInFlightRef.current || isSaving || localSeconds === 0) { recordDiagnostic({ type: "GUARD", source: "study", button: "STOP", code: finishInFlightRef.current ? "BUSY" : isSaving ? "SAVING" : "ZERO_TIME" }); return; }
      recordDiagnostic({ type: "HANDLER", source: "study", button: "STOP" });
      transition("stopping");
      finishInFlightRef.current = true;
      setIsSaving(true);
      setSaveError("");
      const finalDuration = getAccurateSeconds(); // 古いlocalSecondsではなく正確な時間を再計算
      const reviewFlags = getSessionReviewFlags(finalDuration, reviewFlagsRef.current);
      try {
        transition("saving");
        recordDiagnostic({ type: "SAVE_START", source: "study" });
        await onSaveRecord({
          ...task,
          sessionId: getStudySessionId(task),
          sessionReviewFlags: reviewFlags,
        });
        log({ type: "SAVE_SUCCESS", source: "study" });
        transition("saved", log);
      } catch (error) {
        const retry = error instanceof StudySaveError && error.retained === "retry";
        log({ type: "SAVE_FAILURE", source: "study", button: "STOP", code: normalizeDiagnosticError(error), retry });
        setFailedOperationId(error instanceof StudySaveError ? error.operationId : undefined);
        setSaveRetryable(retry);
        transition("failed", log);
        if (retry) transition("retryable", log);
        setSaveError(studySaveMessage(error));
      } finally {
        finishInFlightRef.current = false;
        setIsSaving(false);
      }
    };

    return (
      <div className="design20-timer flex flex-col gap-3 md:gap-4 w-full relative">
        <fieldset disabled={isRunning || isSaving || savePending || task.currentDuration > 0} className="flex flex-wrap gap-2 text-sm"><legend>今回の学習条件（平均時間の照合用）</legend><label>実施モード<select value={task.timerMode ?? "first"} onChange={e => saveTimerOptions({ timerMode: e.target.value as "first" | "redo", targetSeconds: studyTargetAverage(task.history, e.target.value as "first" | "redo", task.timerUnits ?? 0, relatedHistory).seconds })}><option value="first">初回</option><option value="redo">解き直し</option></select></label><label>問題・ページの作業量<input type="number" min={0} className="w-20 border p-2" value={task.timerUnits ?? 0} onChange={e => saveTimerOptions({ timerUnits: Math.max(0, Number(e.target.value)), targetSeconds: studyTargetAverage(task.history, task.timerMode ?? "first", Math.max(0, Number(e.target.value)), relatedHistory).seconds })} /></label><label><input type="checkbox" checked={task.timerOperationCheck ?? false} onChange={e => saveTimerOptions({ timerOperationCheck: e.target.checked })} />操作確認（平均の対象外）</label></fieldset>
        {!tutorExercise && <label className="text-sm"><input type="checkbox" disabled={isSaving || savePending} checked={task.timerGraded ?? false} onChange={e => saveTimerOptions({ timerGraded: e.target.checked })} />この記録は採点まで完了（0点も有効）</label>}
        <p className="text-xs">平均は同一タスクを優先し、履歴がないときは同教科・同教材名・同カテゴリを参照。同じ作業量・初回／直し・採点済みの条件で照合し、操作確認と確認待ちは除きます。</p>
        <TargetTime seconds={task.targetSeconds ?? targetAverage.seconds} elapsed={localSeconds} sessionId={getStudySessionId(task)} running={isRunning} locked={isSaving || savePending} settingsLocked={task.currentDuration > 0} count={targetAverage.count} provisional={targetAverage.provisional} manual={task.targetSeconds !== undefined && task.targetSeconds !== targetAverage.seconds} averageSeconds={targetAverage.seconds} onChange={seconds => { updateLocalTask(task.id, { targetSeconds: seconds }); syncTaskToCloud(task.id, { targetSeconds: seconds }); }} onLater={handlePauseClick} onEnd={() => void handleStopAndSave()} />
        <div className="flex items-center justify-between bg-slate-50 rounded-2xl md:rounded-3xl p-3 md:p-5 lg:p-6 border border-slate-200 shadow-inner w-full">
          <div className="flex-1 text-center">
            <span
              className={`font-mono text-3xl md:text-4xl lg:text-5xl font-black tracking-widest ${isRunning ? "text-blue-600" : "text-slate-700"}`}
            >
              {formatTime(localSeconds)}
            </span>
            {isRunning && (
              <div className="text-[9px] md:text-[10px] lg:text-xs text-blue-500 font-bold mt-1 md:mt-2 animate-pulse">
                計測中
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 md:gap-3 lg:gap-4 pr-2 md:pr-3">
            {!isRunning ? (
              <DiagnosticButton source="study" action="START" reason={startReason} inheritedDisabled={calculationRunning}
                type="button"
                onClick={handlePlay}
                aria-label="学習タイマーを開始"
                title="学習タイマーを開始"
                disabled={isSaving || savePending}
                className="w-12 h-12 md:w-14 md:h-14 lg:w-16 lg:h-16 flex items-center justify-center rounded-full bg-blue-600 text-white shadow-lg active:scale-95 hover:bg-blue-700 transition-all"
              >
                <Play
                  className="ml-1 w-5 h-5 md:w-6 md:h-6 lg:w-8 lg:h-8"
                  fill="currentColor"
                />
              </DiagnosticButton>
            ) : (
              <DiagnosticButton source="study" action="PAUSE" reason={calculationRunning ? "OTHER_TIMER" : isSaving ? "SAVING" : "NONE"} inheritedDisabled={calculationRunning}
                type="button"
                onClick={handlePauseClick}
                aria-label="学習タイマーを一時停止"
                title="学習タイマーを一時停止"
                disabled={isSaving}
                className="w-12 h-12 md:w-14 md:h-14 lg:w-16 lg:h-16 flex items-center justify-center rounded-full bg-amber-500 text-white shadow-lg active:scale-95 hover:bg-amber-600 transition-all"
              >
                <Pause
                  className="w-5 h-5 md:w-6 md:h-6 lg:w-8 lg:h-8"
                  fill="currentColor"
                />
              </DiagnosticButton>
            )}
          </div>
        </div>

        <DiagnosticButton source="study" action="STOP" reason={stopReason} inheritedDisabled={calculationRunning}
          type="button"
          onClick={handleStopAndSave}
          disabled={localSeconds === 0 || isSaving}
          className="w-full bg-slate-800 text-white font-bold py-3.5 md:py-4 lg:py-5 text-base md:text-lg lg:text-xl rounded-2xl md:rounded-3xl shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2 md:gap-2.5 disabled:opacity-50 mt-2 md:mt-3"
        >
          <History className="w-[18px] h-[18px] md:w-5 md:h-5 lg:w-6 lg:h-6" />{" "}
          {isSaving ? "記録を保存中..." : "計測を終了して記録を保存"}
        </DiagnosticButton>
        {startReason !== "NONE" && <p role="status" className="text-sm">{diagnosticReasonText(startReason)}</p>}
        {task.pendingSync && <p role="status" className="text-sm text-amber-700">通信を待っているよ。まだ保存は完了していないよ。</p>}
        {savePending && <p className="text-sm">途中の記録を先に保存してから、次の計測を始めよう。</p>}
        {saveError && !savedAfterRetry && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
        {savedAfterRetry && <p role="status" className="text-sm text-green-700">通信が戻ったので、記録を保存したよ。</p>}
      </div>
    );
  },
);
StrictTimer.displayName = "StrictTimer";

// ==========================================
// Generic Modals
// ==========================================
const ConfirmModal = ({ isOpen, onClose, onConfirm, title, message }: any) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-6 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-sm md:max-w-md lg:max-w-lg rounded-3xl md:rounded-[2rem] p-6 md:p-8 lg:p-10 shadow-2xl scale-100 animate-in zoom-in-95">
        <div className="flex flex-col items-center text-center mb-6 md:mb-8">
          <div className="w-16 h-16 md:w-18 md:h-18 lg:w-20 lg:h-20 bg-red-100 text-red-500 rounded-full flex items-center justify-center mb-4 md:mb-5">
            <AlertTriangle className="w-8 h-8 md:w-10 md:h-10 lg:w-12 lg:h-12" />
          </div>
          <h3 className="text-xl md:text-2xl lg:text-3xl font-black text-slate-800 mb-2 md:mb-3">
            {title}
          </h3>
          <p className="text-slate-500 text-sm md:text-base lg:text-lg whitespace-pre-wrap">
            {message}
          </p>
        </div>
        <div className="flex gap-3 md:gap-4">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 md:py-3.5 lg:py-4 rounded-xl md:rounded-2xl text-sm md:text-base lg:text-lg font-bold text-slate-500 bg-slate-100 hover:bg-slate-200 transition-colors"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className="flex-1 py-3 md:py-3.5 lg:py-4 rounded-xl md:rounded-2xl text-sm md:text-base lg:text-lg font-bold text-white bg-red-500 hover:bg-red-600 shadow-lg shadow-red-200 transition-colors"
          >
            実行する
          </button>
        </div>
      </div>
    </div>
  );
};

function useTaskRegistration() {
  const pending = useRef(false);
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function submit(key: string, register: (id: string) => Promise<void>) {
    if (pending.current) return false;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
      await register(attempt.current.id);
      attempt.current = null;
      return true;
    } catch (cause) {
      const code = (cause as { code?: string })?.code;
      setError(code === 'permission-denied' ? '課題を登録する権限を確認できませんでした。' :
        code ? '通信に失敗しました。接続を確認し、同じ入力で再試行してください。' :
          cause instanceof Error ? cause.message : '登録できませんでした。再試行してください。');
      return false;
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  return { saving, error, submit };
}

const CreateUnitOverlay = ({
  isOpen,
  onClose,
  onCreate,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (n: number, id: string) => Promise<void>;
}) => {
  const [unitNumber, setUnitNumber] = useState("");
  const { saving, error, submit } = useTaskRegistration();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-sm md:max-w-md lg:max-w-xl rounded-3xl md:rounded-[2rem] p-6 md:p-8 lg:p-10 shadow-2xl animate-in zoom-in-95">
        <div className="flex justify-between items-center mb-6 md:mb-8">
          <h3 className="text-xl md:text-2xl lg:text-3xl font-black text-slate-800 flex items-center">
            <Layers className="mr-2 md:mr-3 w-5 h-5 md:w-6 md:h-6 lg:w-7 lg:h-7 text-blue-600" />{" "}
            新しい回を追加
          </h3>
          <button type="button" onClick={onClose} disabled={saving} aria-label="新しい回の追加を閉じる" title="閉じる">
            <X className="w-5 h-5 md:w-6 md:h-6 lg:w-7 lg:h-7 text-slate-400 hover:text-slate-600" />
          </button>
        </div>
        <div className="mb-6 md:mb-8 bg-slate-50 rounded-2xl md:rounded-3xl p-4 md:p-6 lg:p-8 border border-slate-100 text-center">
          <label className="block text-xs md:text-sm lg:text-base font-bold text-slate-400 mb-2 md:mb-3 uppercase tracking-wider">
            Unit Number
          </label>
          <div className="flex items-center justify-center gap-3 md:gap-4">
            <span className="text-2xl md:text-3xl lg:text-4xl font-black text-slate-300">
              第
            </span>
            <input
              type="number"
              value={unitNumber}
              aria-label="回番号"
              disabled={saving}
              onChange={(e) => setUnitNumber(e.target.value)}
              placeholder="?"
              className="w-24 md:w-28 lg:w-32 bg-white border-2 border-blue-100 rounded-xl md:rounded-2xl px-2 py-3 md:px-3 md:py-3 text-3xl md:text-4xl lg:text-5xl font-black text-center text-blue-600 focus:outline-none focus:border-blue-500"
              autoFocus
            />
            <span className="text-2xl md:text-3xl lg:text-4xl font-black text-slate-300">
              回
            </span>
          </div>
        </div>
        {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
        <button
          type="button"
          onClick={async () => {
            const n = Number(unitNumber);
            if (Number.isSafeInteger(n) && n > 0 && await submit(String(n), id => onCreate(n, id))) {
              setUnitNumber("");
              onClose();
            }
          }}
          disabled={saving || !Number.isSafeInteger(Number(unitNumber)) || Number(unitNumber) < 1}
          className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold py-4 md:py-4 lg:py-5 text-base md:text-lg lg:text-xl rounded-xl md:rounded-2xl shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2 md:gap-3 disabled:opacity-50"
        >
          <Zap
            className="w-5 h-5 md:w-5 md:h-5 lg:w-6 lg:h-6"
            fill="currentColor"
          />{" "}
          {saving ? "保存を確認中…" : "カリキュラムを作成"}
        </button>
      </div>
    </div>
  );
};

const AddCustomTaskModal = ({ isOpen, onClose, onAdd }: {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (title: string, category: string, id: string) => Promise<void>;
}) => {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("予習シリーズ");
  const { saving, error, submit } = useTaskRegistration();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-sm md:max-w-md lg:max-w-xl rounded-3xl md:rounded-[2rem] p-6 md:p-8 lg:p-10 shadow-2xl animate-in zoom-in-95">
        <div className="flex justify-between items-center mb-4 md:mb-6">
          <h3 className="text-lg md:text-2xl lg:text-3xl font-black text-slate-800">
            タスクを追加
          </h3>
          <button type="button" onClick={onClose} disabled={saving} aria-label="タスク追加を閉じる" title="閉じる">
            <X className="w-5 h-5 md:w-6 md:h-6 lg:w-7 lg:h-7 text-slate-400 hover:text-slate-600" />
          </button>
        </div>
        <div className="space-y-4 md:space-y-6">
          <div>
            <label className="block text-xs md:text-sm lg:text-base font-bold text-slate-400 mb-1 md:mb-2">
              カテゴリ
            </label>
            <select
              value={category}
              disabled={saving}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-slate-50 border rounded-xl md:rounded-2xl px-3 py-2 md:px-4 md:py-3 text-sm md:text-base lg:text-lg font-bold"
            >
              <option value="予習シリーズ">予習シリーズ</option>
              <option value="演習問題集">演習問題集</option>
              <option value="練成問題">練成問題</option>
              <option value="計算">計算</option>
              <option value="漢字とことば">漢字とことば</option>
              <option value="プリント">プリント</option>
              <option value="その他">その他</option>
            </select>
          </div>
          <div>
            <label className="block text-xs md:text-sm lg:text-base font-bold text-slate-400 mb-1 md:mb-2">
              タイトル
            </label>
            <input
              type="text"
              value={title}
              disabled={saving}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例: 追加問題..."
              className="w-full bg-slate-50 border rounded-xl md:rounded-2xl px-3 py-2 md:px-4 md:py-3 text-sm md:text-base lg:text-lg font-bold"
              autoFocus
            />
          </div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button
            type="button"
            onClick={async () => {
              const label = title.trim();
              if (label && await submit(JSON.stringify([label, category]), id => onAdd(label, category, id))) {
                setTitle("");
                setCategory("予習シリーズ");
                onClose();
              }
            }}
            disabled={saving || !title.trim()}
            className="w-full bg-blue-600 text-white font-bold py-3 md:py-4 lg:py-5 text-base md:text-lg lg:text-xl rounded-xl md:rounded-2xl shadow-lg mt-2 md:mt-3"
          >
            {saving ? "保存を確認中…" : "追加"}
          </button>
        </div>
      </div>
    </div>
  );
};

const TestResultModal = ({
  onClose,
  onSave,
  initialData,
  onSelectExisting,
}: {
  onClose: () => void;
  onSave: (data: TestResult) => Promise<string | null>;
  onSelectExisting: (id: string) => void;
  initialData?: TestResult | null;
}) => {
  const [date, setDate] = useState(() => initialData?.date.replace(/\//g, "-") ?? getJstDateKey());
  const [name, setName] = useState(initialData?.name ?? "");
  const [type, setType] = useState(initialData?.type ?? "curriculum");
  const gradeKeys = ["math", "japanese", "science", "social", "total4"] as const;
  const [grades, setGrades] = useState<Partial<Record<typeof gradeKeys[number], TestGrade>>>(
    () => ({ ...initialData?.subjects, total4: initialData?.total4 }),
  );
  const [busy, setBusy] = useState(false);
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  const [totalRank, setTotalRank] = useState(initialData?.total4?.rank ?? "");
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmit = async () => {
    if (busy) return;
    if (!name.trim() || !date) {
      setErrorMsg("日付とテスト名は必須です。");
      return;
    }
    setErrorMsg("");
    setDuplicateId(null);
    setBusy(true);
    try {
      const duplicate = await onSave({
        id: initialData?.id ?? "",
        date: date.replace(/-/g, "/"),
        name: name.trim(),
        type,
        subjects: Object.fromEntries(gradeKeys.slice(0, 4).flatMap(key => grades[key] ? [[key, grades[key]]] : [])),
        total4: { ...grades.total4, rank: totalRank.trim() },
      });
      if (duplicate) {
        setErrorMsg("同じ名前・開催日のテストが登録済みです。");
        setDuplicateId(duplicate);
      } else {
        onClose();
      }
    } catch {
      setErrorMsg("保存できませんでした。接続を確認して、もう一度お試しください。");
    } finally {
      setBusy(false);
    }
  };

  const gradeInput = (key: typeof gradeKeys[number], field: "dev" | "score" | "avg", label: string) => (
    <input aria-label={label} type="number" step="any" value={grades[key]?.[field] ?? ""}
      onChange={event => {
        const value = event.target.value === "" ? null : Number(event.target.value);
        setGrades(current => ({ ...current, [key]: { ...current[key], [field]: value } }));
      }}
      className="min-w-0 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-base" />
  );

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-h-[90dvh] overflow-y-auto max-w-sm md:max-w-xl lg:max-w-2xl rounded-3xl md:rounded-[2rem] p-5 md:p-8 shadow-2xl">
        <div className="flex justify-between items-center mb-4 md:mb-6">
          <h3 className="text-lg md:text-2xl font-black text-slate-800">
            {initialData ? "テスト結果を編集" : "テスト結果を追加"}
          </h3>
          <button
            onClick={onClose}
            disabled={busy}
            className="p-1 md:p-2 rounded-full bg-slate-100 text-slate-400 active:scale-95 hover:text-slate-600"
          >
            <X className="w-4 h-4 md:w-5 md:h-5" />
          </button>
        </div>
        <fieldset disabled={busy} className="min-w-0 space-y-3 md:space-y-5">
          <div className="grid grid-cols-2 gap-3 md:gap-5">
            <div>
              <label className="block text-[10px] md:text-xs lg:text-sm font-bold text-slate-400 mb-1 md:mb-2">
                実施日
              </label>
              <input
                aria-label="実施日"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg md:rounded-xl px-2 py-1.5 md:px-3 md:py-2 text-sm md:text-base font-bold focus:outline-none focus:border-blue-400"
              />
            </div>
            <div>
              <label className="block text-[10px] md:text-xs lg:text-sm font-bold text-slate-400 mb-1 md:mb-2">
                種類
              </label>
              <select
                aria-label="種類"
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg md:rounded-xl px-2 py-1.5 md:px-3 md:py-2 text-sm md:text-base font-bold focus:outline-none focus:border-blue-400"
              >
                {Object.entries(TEST_TYPE_CONFIG).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[10px] md:text-xs lg:text-sm font-bold text-slate-400 mb-1 md:mb-2">
              テスト名
            </label>
            <input
              aria-label="テスト名"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例: 第14回 カリテ"
              className="w-full bg-slate-50 border border-slate-200 rounded-lg md:rounded-xl px-2 py-1.5 md:px-3 md:py-2 text-sm md:text-base font-bold focus:outline-none focus:border-blue-400"
            />
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h4 className="mb-2 text-sm font-bold text-slate-600">偏差値（任意）</h4>
            <div className="grid grid-cols-5 gap-1">
              {gradeKeys.map(key => {
                const label = key === "total4" ? "4科" : SUBJECT_CONFIG[key].short;
                return <label key={key} className="min-w-0 text-center text-xs">{label}{gradeInput(key, "dev", label + "の偏差値")}</label>;
              })}
            </div>
          </div>
          <details className="border-t border-slate-100 pt-3 text-sm">
            <summary className="cursor-pointer font-bold">得点・平均点・順位（任意）</summary>
            {gradeKeys.map(key => {
              const label = key === "total4" ? "4科" : SUBJECT_CONFIG[key].label;
              return (
                <div key={key} className="mt-2 grid grid-cols-[3rem_1fr_1fr] items-end gap-2">
                  <span className="pb-2">{label}</span>
                  <label>得点{gradeInput(key, "score", label + "の得点")}</label>
                  <label>平均点{gradeInput(key, "avg", label + "の平均点")}</label>
                </div>
              );
            })}
            <label className="mt-2 block">4科の順位
              <input type="text" value={totalRank} onChange={event => setTotalRank(event.target.value)}
                className="block w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-base" />
            </label>
          </details>

          {errorMsg && (
            <div role="alert" className="text-sm text-red-700 font-bold">
              {errorMsg}
            </div>
          )}

          {duplicateId && (
            <button type="button" onClick={() => onSelectExisting(duplicateId)}
              className="min-h-11 w-full rounded-lg bg-blue-50 font-bold text-blue-700">登録済みのテストを選ぶ</button>
          )}
          <button type="button"
            onClick={() => void handleSubmit()}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 md:py-4 text-base md:text-lg rounded-xl md:rounded-2xl shadow-lg mt-2 md:mt-4 active:scale-95 transition-colors"
          >
            {busy ? "保存中…" : initialData ? "更新する" : "追加する"}
          </button>
        </fieldset>
      </div>
    </div>
  );
};

// ==========================================
// Views & Sub-components
// ==========================================

const TaskCard = ({ task, cycleStatus, setDetailTaskId }: any) => {
  return (
    <div
      onClick={() => setDetailTaskId(task.id)}
      className={`relative group rounded-xl md:rounded-2xl p-3 md:p-4 lg:p-5 shadow-sm border transition-all active:scale-[0.98] cursor-pointer flex flex-col gap-2 md:gap-3 overflow-hidden ${
        task.status === "completed"
          ? "opacity-60 bg-slate-50 border-slate-200"
          : task.isRunning
            ? "bg-blue-50/50 border-blue-400 shadow-[0_0_15px_rgba(59,130,246,0.2)] ring-1 ring-blue-400"
            : "bg-white border-slate-200 hover:border-blue-200 hover:-translate-y-0.5 hover:shadow-md"
      }`}
    >
      {task.isRunning && (
        <>
          <div className="absolute inset-0 bg-blue-400/10 animate-pulse pointer-events-none" />
          <div className="absolute top-0 left-0 bottom-0 w-1.5 bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.8)] pointer-events-none" />
        </>
      )}
      <div className="flex items-start gap-2 md:gap-3 relative z-10">
        <button
          type="button"
          aria-label={`タスク「${task.title}」の状態を変更`}
          title="状態を変更"
          onClick={(e) => {
            e.stopPropagation();
            cycleStatus(task);
          }}
          className="p-1 md:p-1.5 -ml-1 md:-ml-1.5 mt-0.5 rounded-full active:scale-90 flex-shrink-0"
        >
          {task.status === "completed" ? (
            <CheckCircle
              className="text-green-500 w-[18px] h-[18px] md:w-5 md:h-5 lg:w-6 lg:h-6"
              fill="#f0fdf4"
            />
          ) : task.status === "in_progress" ? (
            <Zap
              className="text-blue-500 w-[18px] h-[18px] md:w-5 md:h-5 lg:w-6 lg:h-6"
              fill="currentColor"
            />
          ) : (
            <Circle className="text-slate-200 w-[18px] h-[18px] md:w-5 md:h-5 lg:w-6 lg:h-6" />
          )}
        </button>
        <div className="flex-1 min-w-0 pt-0.5 md:pt-1">
          <h4
            className={`font-bold text-sm md:text-base lg:text-lg text-slate-800 leading-tight ${task.status === "completed" ? "line-through text-slate-400" : ""}`}
          >
            {task.title}
          </h4>
          <div className="flex flex-wrap items-center gap-2 md:gap-2 mt-1.5 md:mt-2">
            <span className="text-[9px] md:text-[10px] lg:text-xs font-bold text-slate-400 bg-slate-100/80 backdrop-blur-sm px-1.5 py-0.5 md:px-2 md:py-0.5 lg:px-2 lg:py-1 rounded flex items-center gap-1">
              <History className="w-2 h-2 md:w-2.5 md:h-2.5 lg:w-3 lg:h-3" />{" "}
              {task.history.length}回
            </span>
            {task.currentDuration > 0 && (
              <span
                className={`text-[9px] md:text-[10px] lg:text-xs font-bold font-mono px-1.5 py-0.5 md:px-2 md:py-0.5 lg:px-2 lg:py-1 rounded flex items-center gap-1 backdrop-blur-sm ${task.isRunning ? "bg-blue-100/80 text-blue-700" : "bg-amber-50 text-amber-600"}`}
              >
                <Clock className="w-2 h-2 md:w-2.5 md:h-2.5 lg:w-3 lg:h-3" />{" "}
                {formatTime(task.currentDuration)}
              </span>
            )}
            {task.isRunning && (
              <span className="text-[9px] md:text-[10px] lg:text-xs font-bold text-white bg-gradient-to-r from-blue-500 to-indigo-500 px-2 py-0.5 md:px-2 md:py-0.5 lg:px-3 lg:py-1 rounded shadow-sm flex items-center gap-1 animate-pulse">
                <Play
                  className="w-2 h-2 md:w-2.5 md:h-2.5 lg:w-3 lg:h-3"
                  fill="currentColor"
                />{" "}
                計測中
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const TaskDetailModal = ({
  task,
  displayName,
  onClose,
  updateLocalTask,
  syncTaskToCloud,
  onSaveRecord,
  onDelete,
  pauseAllOtherTasks,
  allTasks = [],
  calculationInput,
  calculationRunning,
  tutorInstructions,
  tutorPhasePending,
  tutorExercise,
}: any) => {
  if (!task) return null;
  const conf = SUBJECT_CONFIG[task.subject as Subject];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      <div className="relative bg-slate-50 w-full max-w-md md:max-w-xl lg:max-w-3xl xl:max-w-4xl h-[90vh] sm:h-[85vh] md:h-[80vh] sm:rounded-3xl md:rounded-[2rem] rounded-t-3xl shadow-2xl flex flex-col animate-in slide-in-from-bottom-10">
        <div className="bg-white px-5 py-4 md:px-7 md:py-5 lg:px-8 lg:py-6 rounded-t-3xl md:rounded-t-[2rem] border-b border-slate-200 flex justify-between items-start shrink-0">
          <div>
            <div className="flex items-center gap-2 md:gap-3 mb-1.5 md:mb-2">
              <span
                className={`text-[9px] md:text-[10px] lg:text-xs font-black px-1.5 py-0.5 md:px-2 md:py-0.5 rounded ${conf.lightBg} ${conf.color} border ${conf.border}`}
              >
                {conf.label}
              </span>
              <span className="text-[10px] md:text-[11px] lg:text-xs font-bold text-slate-400">
                {task.unit} - {task.category}
              </span>
            </div>
            <h3 className="text-lg md:text-xl lg:text-2xl font-black text-slate-800 leading-tight pr-4 md:pr-6">
              {displayName ?? task.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="タスク詳細を閉じる"
            title="閉じる"
            className="p-1.5 md:p-2 bg-slate-100 rounded-full text-slate-400 active:scale-95"
          >
            <X className="w-[18px] h-[18px] md:w-5 md:h-5 lg:w-6 lg:h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 md:px-7 md:py-7 lg:px-8 lg:py-8 space-y-6 md:space-y-7 lg:space-y-8 scroll-smooth pb-10 md:pb-12">
          {!tutorPhasePending && <div className="space-y-2 md:space-y-3">
            <label className="text-[10px] md:text-[11px] lg:text-xs font-bold text-slate-400 uppercase tracking-wider px-1 md:px-2">
              状態
            </label>
            <div className="flex gap-2 md:gap-3">
              {[
                {
                  id: "not_started",
                  label: "未着手",
                  icon: Circle,
                  active: "bg-slate-200 text-slate-700 border-slate-300",
                },
                {
                  id: "in_progress",
                  label: "勉強中",
                  icon: Zap,
                  active: "bg-blue-500 text-white border-blue-600",
                },
                {
                  id: "completed",
                  label: "完了",
                  icon: CheckCircle,
                  active: "bg-green-500 text-white border-green-600",
                },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    if (s.id === "completed" && task.planning?.tutorProgress && tutorWorkflow(task).phases.length) return;
                    const now = Date.now();
                    updateLocalTask(task.id, {
                      status: s.id as any,
                      lastUpdatedAt: now,
                      pendingSync: true,
                    });
                    syncTaskToCloud(task.id, {
                      status: s.id,
                      lastUpdatedAt: now,
                    });
                  }}
                  className={`flex-1 py-2.5 md:py-3 lg:py-4 rounded-xl md:rounded-2xl font-bold text-xs md:text-sm lg:text-base flex flex-col items-center justify-center gap-1 md:gap-1.5 border transition-all ${
                    task.status === s.id
                      ? s.active
                      : "bg-white text-slate-400 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <s.icon className="w-4 h-4 md:w-5 md:h-5 lg:w-6 lg:h-6" />
                  {s.label}
                </button>
              ))}
            </div>
          </div>}

          {!tutorExercise && tutorInstructions}
          {calculationInput}
          <fieldset disabled={calculationRunning} className="space-y-2 md:space-y-3 bg-white p-4 md:p-5 lg:p-6 rounded-2xl md:rounded-3xl border border-slate-200 shadow-sm">
            <label className="text-[10px] md:text-[11px] lg:text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1 md:gap-2">
              <Clock className="w-3 h-3 md:w-4 md:h-4 lg:w-5 lg:h-5" />{" "}
              {isCalculationTask(task) ? "学習時間の記録（計算の計測中はお休み）" : tutorInstructions ? "学習タイマー" : "計測タイマー (不正防止対応)"}
            </label>
            <StrictTimer
              task={task}
              tutorExercise={tutorExercise}
              relatedHistory={(allTasks as Task[]).filter(t => t.id !== task.id && t.subject === task.subject && t.category === task.category && t.materialName === task.materialName).flatMap(t => t.history)}
              calculationRunning={calculationRunning}
              updateLocalTask={updateLocalTask}
              syncTaskToCloud={syncTaskToCloud}
              onSaveRecord={onSaveRecord}
              pauseAllOtherTasks={pauseAllOtherTasks}
            />
          </fieldset>
          {tutorExercise && tutorInstructions}

          <div className="space-y-2 md:space-y-3">
            <label className="text-[10px] md:text-[11px] lg:text-xs font-bold text-slate-400 uppercase tracking-wider px-1 md:px-2">
              メモ
            </label>
            <textarea
              value={task.currentMemo}
              onChange={(e) =>
                updateLocalTask(task.id, {
                  currentMemo: e.target.value,
                  lastUpdatedAt: Date.now(),
                  pendingSync: true,
                })
              }
              onBlur={(e) => {
                const now = Date.now();
                syncTaskToCloud(task.id, {
                  currentMemo: e.currentTarget.value,
                  lastUpdatedAt: now,
                });
              }}
              placeholder="ここにつまづいた、次はこうする..."
              className="w-full bg-white border border-slate-200 rounded-xl md:rounded-2xl p-3 md:p-4 lg:p-5 text-sm md:text-base font-medium text-slate-700 focus:outline-none focus:border-blue-500 resize-none h-20 md:h-28 lg:h-32 shadow-sm"
            />
          </div>

          <div className="space-y-3 md:space-y-4 pt-2 md:pt-3">
            <label className="text-[10px] md:text-[11px] lg:text-xs font-bold text-slate-400 uppercase tracking-wider px-1 md:px-2">
              過去の履歴 ({task.history.length})
            </label>
            {task.history.length === 0 ? (
              <div className="text-center py-6 md:py-8 text-slate-300 text-xs md:text-sm lg:text-base font-bold bg-white rounded-xl md:rounded-2xl border border-dashed border-slate-200">
                記録なし
              </div>
            ) : (
              <div className="space-y-2 md:space-y-3">
                {[...task.history].reverse().map((h: any, i: number) => (
                  <div
                    key={h.id}
                    className="bg-white border border-slate-200 rounded-xl md:rounded-2xl p-3 md:p-4 flex gap-3 md:gap-4"
                  >
                    <div className="flex flex-col items-center justify-center px-1 md:px-2 border-r border-slate-100 min-w-[2.5rem] md:min-w-[3.5rem]">
                      <span className="text-[8px] md:text-[10px] lg:text-xs font-bold text-slate-400">
                        回目
                      </span>
                      <span className="text-base md:text-lg lg:text-xl font-black text-slate-700">
                        {task.history.length - i}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col justify-center">
                      <div className="flex justify-between items-center mb-1 md:mb-1.5">
                        <span className="text-[9px] md:text-[10px] lg:text-xs font-bold text-slate-400 bg-slate-50 px-1.5 py-0.5 md:px-2 md:py-0.5 rounded">
                          {h.date}
                        </span>
                        <span className="text-xs md:text-sm lg:text-base font-bold text-blue-600 font-mono flex items-center gap-1 md:gap-1.5">
                          <Clock className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 lg:w-4 lg:h-4" />
                          {formatTime(h.duration)}
                          {h.reviewStatus === "pending" && <span>確認待ち</span>}
                        </span>
                      </div>
                      {h.memo && (
                        <p className="text-[10px] md:text-xs lg:text-sm text-slate-600 bg-slate-50 p-1.5 md:p-2 rounded md:rounded-lg mt-1 md:mt-1.5 truncate">
                          {h.memo}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="p-4 md:p-5 lg:p-6 border-t border-slate-200 bg-white sm:rounded-b-3xl md:rounded-b-[2rem] shrink-0 flex gap-3 md:gap-4 pb-safe-bottom">
          <button
            type="button"
            onClick={onDelete}
            className="text-red-500 bg-red-50 hover:bg-red-100 p-3 md:p-3.5 lg:p-4 rounded-xl md:rounded-2xl font-bold text-xs md:text-sm lg:text-base flex items-center justify-center gap-1.5 md:gap-2 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5 md:w-4 md:h-4 lg:w-5 lg:h-5" /> 削除
          </button>
          <button
            type="button"
            onClick={onClose}
            className="bg-slate-800 text-white font-bold py-3 md:py-3.5 lg:py-4 rounded-xl md:rounded-2xl text-sm md:text-base lg:text-lg flex-1 shadow-lg active:scale-95 transition-transform"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};

const SubjectSection = ({
  unit,
  subject,
  tasks,
  cycleStatus,
  setDetailTaskId,
  onAddCustomTask,
}: any) => {
  const [filter, setFilter] = useState<
    "all" | "not_started" | "in_progress" | "completed"
  >("all");
  const [isAddModalOpen, setAddModalOpen] = useState(false);

  const subjTasks = tasks.filter(
    (t: Task) => t.unit === unit && t.subject === subject,
  );
  if (subjTasks.length === 0 && filter === "all") return null;

  const totalDuration = subjTasks.reduce(
    (acc: number, curr: Task) =>
      acc +
      curr.currentDuration +
      curr.history.reduce((hAcc, h) => hAcc + (h.reviewStatus === "pending" ? 0 : h.duration), 0),
    0,
  );
  const completedCount = subjTasks.filter(
    (t: Task) => t.status === "completed",
  ).length;
  const progress =
    subjTasks.length > 0
      ? Math.round((completedCount / subjTasks.length) * 100)
      : 0;

  const conf = SUBJECT_CONFIG[subject as Subject];
  const filteredTasks = subjTasks.filter((t: Task) =>
    filter === "all" ? true : t.status === filter || t.isRunning,
  );

  const tasksByCategory: Record<string, Task[]> = {};
  filteredTasks.forEach((task: Task) => {
    if (!tasksByCategory[task.category]) tasksByCategory[task.category] = [];
    tasksByCategory[task.category].push(task);
  });

  return (
    <div className="relative">
      <div className="flex flex-col gap-2 md:gap-3 mb-3 md:mb-5">
        <div className="flex flex-col px-3 py-3 md:px-4 md:py-4 lg:px-5 lg:py-5 bg-white rounded-xl md:rounded-2xl shadow-sm border border-slate-200">
          <div className="flex justify-between items-center mb-2 md:mb-3">
            <div className="flex items-center gap-2 md:gap-2.5">
              <div
                className={`w-2 h-6 md:w-2.5 md:h-7 rounded-full ${conf.bg}`}
              />
              <h3
                className={`font-black text-lg md:text-xl lg:text-xl ${conf.color}`}
              >
                {conf.label}
              </h3>
            </div>
            <div className="text-[10px] md:text-[11px] lg:text-xs font-bold text-slate-500 font-mono bg-slate-50 px-2 py-0.5 md:px-2.5 md:py-1 rounded">
              計: {Math.floor(totalDuration / 3600)}h{" "}
              {Math.floor((totalDuration % 3600) / 60)}m
            </div>
          </div>
          <div className="flex items-center gap-2 md:gap-3">
            <div className="flex-1 h-1.5 md:h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full ${conf.bg}`}
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="text-[10px] md:text-[11px] lg:text-xs font-bold text-slate-400 font-mono w-6 md:w-8 text-right">
              {progress}%
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between px-1">
          <div className="flex gap-1 bg-white p-0.5 md:p-1 rounded-lg border border-slate-200">
            {(["all", "not_started", "in_progress", "completed"] as const).map(
              (f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-2 py-1 md:px-3 md:py-1.5 text-[9px] md:text-[10px] lg:text-xs font-bold rounded-md transition-all ${filter === f ? "bg-slate-800 text-white" : "text-slate-400 hover:bg-slate-50"}`}
                >
                  {f === "all"
                    ? "全て"
                    : f === "not_started"
                      ? "未着手"
                      : f === "in_progress"
                        ? "勉強中"
                        : "完了"}
                </button>
              ),
            )}
          </div>
          <button
            onClick={() => setAddModalOpen(true)}
            className="flex items-center gap-1 px-2 py-1 md:px-3 md:py-1.5 bg-white border border-slate-200 text-blue-600 rounded-lg text-[10px] md:text-xs lg:text-sm font-bold active:bg-blue-50 transition-colors"
          >
            <Plus className="w-3 h-3 md:w-3.5 md:h-3.5 lg:w-4 lg:h-4" /> 追加
          </button>
        </div>
      </div>

      <div className="space-y-4 md:space-y-5 lg:space-y-6 pl-1 md:pl-2 lg:pl-2.5 border-l-2 md:border-l-4 border-slate-100 ml-2 md:ml-3 lg:ml-4">
        {Object.keys(tasksByCategory).length === 0 ? (
          <div className="text-center py-6 md:py-8 text-slate-400 text-[10px] md:text-xs lg:text-sm font-bold">
            タスクがありません
          </div>
        ) : (
          Object.keys(tasksByCategory).map((cat) => (
            <div key={cat} className="pl-3 md:pl-4 lg:pl-5">
              <h4 className="text-[10px] md:text-[11px] lg:text-xs font-bold text-slate-400 mb-2 md:mb-3">
                {cat}
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3 md:gap-4 lg:gap-5">
                {tasksByCategory[cat].map((task: Task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    cycleStatus={cycleStatus}
                    setDetailTaskId={setDetailTaskId}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      <AddCustomTaskModal
        isOpen={isAddModalOpen}
        onClose={() => setAddModalOpen(false)}
        onAdd={(title, category, id) =>
          onAddCustomTask(unit, subject, title, category, id)
        }
      />
    </div>
  );
};

type TodayTimelineSession = {
  id: string;
  subject: Subject;
  title: string;
  unit: string;
  category: string;
  duration: number;
  startAt: number;
  endAt: number;
  isRunning?: boolean;
  reviewPending?: boolean;
};

const ActiveStudyTimerPanel = ({ tasks }: { tasks: Task[] }) => {
  const runningTask = [...tasks]
    .filter((task: Task) => task.isRunning && task.sessionStartTime)
    .sort(
      (a: Task, b: Task) =>
        (toMillis(b.lastUpdatedAt) || b.sessionStartTime || 0) -
        (toMillis(a.lastUpdatedAt) || a.sessionStartTime || 0),
    )[0];
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!runningTask || !runningTask.sessionStartTime) return null;

  const conf = SUBJECT_CONFIG[runningTask.subject];
  const currentSeconds = getElapsedSeconds(runningTask, now);
  const historyTotalSeconds = runningTask.history.reduce(
    (sum, h) => sum + (h.reviewStatus === "pending" ? 0 : h.duration),
    0,
  );
  const cumulativeSeconds = historyTotalSeconds + currentSeconds;

  return (
    <div className="bg-white rounded-3xl p-5 md:p-7 lg:p-8 shadow-md border border-blue-100 ring-1 ring-blue-50">
      <div className="flex items-start gap-3 mb-4 md:mb-5">
        <div
          className={`w-2.5 h-2.5 rounded-full mt-2 ${conf.bg} animate-pulse`}
        />
        <div className="min-w-0">
          <div className="text-[10px] md:text-xs font-bold text-slate-400 mb-0.5">
            現在学習中
          </div>
          <h2 className="text-lg md:text-2xl lg:text-3xl font-black text-slate-900 leading-tight truncate">
            {runningTask.title}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] md:text-xs font-bold text-slate-400">
            <span
              className={`${conf.lightBg} ${conf.color} border ${conf.border} rounded-full px-2 py-0.5`}
            >
              {conf.label}
            </span>
            <span>{runningTask.unit}</span>
            <span>{runningTask.category}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
        <div className="rounded-2xl bg-blue-50 border border-blue-100 p-4 md:p-5 text-center">
          <div className="text-[10px] md:text-xs font-black text-blue-400 mb-2">
            現在
          </div>
          <div className="text-2xl md:text-3xl lg:text-4xl font-black text-blue-600 font-mono tracking-tight">
            {formatTime(currentSeconds)}
          </div>
        </div>
        <div className="rounded-2xl bg-slate-50 border border-slate-100 p-4 md:p-5 text-center">
          <div className="text-[10px] md:text-xs font-black text-slate-400 mb-2">
            累計
          </div>
          <div className="text-2xl md:text-3xl lg:text-4xl font-black text-slate-900 font-mono tracking-tight">
            {formatTime(cumulativeSeconds)}
          </div>
        </div>
      </div>
    </div>
  );
};

const TodayStudyTimeline = ({ tasks, game, gacha }: { tasks: Task[]; game: ProducerGameState; gacha: GachaState }) => {
  const [now, setNow] = useState(Date.now());
  const [showDetails, setShowDetails] = useState(false);
  const todayLabel = new Date().toLocaleDateString("ja-JP", {
    month: "numeric",
    day: "numeric",
  });
  const todayAltLabel = `${new Date().getMonth() + 1}/${new Date().getDate()}`;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const rewardMinute = Math.floor(now / 60000);
  const rewardPreview = useMemo(() => getStudyRewardPreview(tasks, tasks.flatMap((task) => task.history), game.claimedSessionIds, gacha, rewardMinute * 60000), [tasks, game.claimedSessionIds, gacha, rewardMinute]);

  const activeRunningTask = useMemo(() => {
    return [...tasks]
      .filter((task: Task) => task.isRunning && task.sessionStartTime)
      .sort(
        (a: Task, b: Task) =>
          (toMillis(b.lastUpdatedAt) || b.sessionStartTime || 0) -
          (toMillis(a.lastUpdatedAt) || a.sessionStartTime || 0),
      )[0];
  }, [tasks]);

  const sessions = useMemo<TodayTimelineSession[]>(() => {
    const list: TodayTimelineSession[] = [];

    tasks.forEach((task: Task) => {
      task.history.forEach((h) => {
        const isToday =
          h.date === todayLabel ||
          h.date === todayAltLabel ||
          h.date.endsWith(`/${todayAltLabel}`);
        if (!isToday || !h.duration) return;

        const endAt = h.endAt || Date.now();
        const startAt = h.startAt || endAt - h.duration * 1000;

        list.push({
          id: `${task.id}-${h.id}`,
          subject: task.subject,
          title: task.title,
          unit: task.unit,
          category: task.category,
          duration: h.duration,
          reviewPending: h.reviewStatus === "pending",
          startAt,
          endAt,
        });
      });

      if (activeRunningTask?.id === task.id && task.sessionStartTime) {
        const runningDuration =
          task.currentDuration +
          Math.floor((now - task.sessionStartTime) / 1000);
        list.push({
          id: `${task.id}-running`,
          subject: task.subject,
          title: task.title,
          unit: task.unit,
          category: task.category,
          duration: runningDuration,
          startAt: task.sessionStartTime,
          endAt: now,
          isRunning: true,
        });
      }
    });

    return list.sort((a, b) => a.startAt - b.startAt);
  }, [tasks, todayLabel, todayAltLabel, now, activeRunningTask?.id]);

  const displaySessions = useMemo<TodayTimelineSession[]>(() => {
    // 既存バグや同期遅延で複数教科のrunning履歴が重なった場合でも、
    // 画面上は「同時に複数教科を勉強していない」前提で重複時間を除外して表示する。
    // 後から始まった記録を優先し、前の記録は重なった時点で切る。
    const normalized: TodayTimelineSession[] = [];

    sessions.forEach((session) => {
      if (session.reviewPending) return;
      const startAt = Math.min(session.startAt, session.endAt);
      const endAt = Math.max(session.startAt, session.endAt);
      if (endAt - startAt < 1000) return;

      const nextSession: TodayTimelineSession = {
        ...session,
        startAt,
        endAt,
        duration: Math.max(1, Math.floor((endAt - startAt) / 1000)),
      };

      const preserved: TodayTimelineSession[] = [];

      normalized.forEach((existing) => {
        if (existing.endAt <= startAt || existing.startAt >= endAt) {
          preserved.push(existing);
          return;
        }

        if (existing.startAt < startAt) {
          const leftEnd = startAt;
          if (leftEnd - existing.startAt >= 1000) {
            preserved.push({
              ...existing,
              endAt: leftEnd,
              duration: Math.max(
                1,
                Math.floor((leftEnd - existing.startAt) / 1000),
              ),
            });
          }
        }

        if (existing.endAt > endAt) {
          const rightStart = endAt;
          if (existing.endAt - rightStart >= 1000) {
            preserved.push({
              ...existing,
              id: `${existing.id}-tail`,
              startAt: rightStart,
              duration: Math.max(
                1,
                Math.floor((existing.endAt - rightStart) / 1000),
              ),
            });
          }
        }
      });

      preserved.push(nextSession);
      normalized.splice(
        0,
        normalized.length,
        ...preserved.sort((a, b) => a.startAt - b.startAt || a.endAt - b.endAt),
      );
    });

    return normalized
      .filter((s) => s.endAt > s.startAt)
      .map((s) => ({
        ...s,
        duration: Math.max(1, Math.floor((s.endAt - s.startAt) / 1000)),
      }))
      .sort((a, b) => a.startAt - b.startAt || a.endAt - b.endAt);
  }, [sessions]);

  const totalSeconds = displaySessions.reduce((sum, s) => sum + s.duration, 0);
  const pendingSessions = sessions.filter((session) => session.reviewPending);

  const range = useMemo(() => {
    const minute = 60 * 1000;
    const pickStep = (span: number) => {
      const steps = [5, 10, 30, 60].map((m) => m * minute);
      return steps.find((candidate) => span / candidate <= 6) || steps[steps.length - 1];
    };
    const floorToStep = (value: number, step: number) =>
      Math.floor(value / step) * step;
    const ceilToStep = (value: number, step: number) =>
      Math.ceil(value / step) * step;

    if (displaySessions.length === 0) {
      const base = new Date();
      base.setHours(6, 0, 0, 0);
      const end = new Date(base);
      end.setHours(22, 0, 0, 0);
      const step = 60 * minute;
      return { start: base.getTime(), end: end.getTime(), step };
    }

    const minStart = Math.min(...displaySessions.map((s) => s.startAt));
    const maxEnd = Math.max(...displaySessions.map((s) => s.endAt));
    const studiedSpan = Math.max(1, maxEnd - minStart);

    // 実績の前後に余白を持たせ、時刻目盛りは 5/10/30/60分単位のキリの良い時刻に揃える。
    const rawPadding = Math.max(5 * minute, Math.min(15 * minute, studiedSpan * 0.15));
    const minAxisSpan = 20 * minute;
    let rawStart = minStart - rawPadding;
    let rawEnd = maxEnd + rawPadding;

    if (rawEnd - rawStart < minAxisSpan) {
      const center = (minStart + maxEnd) / 2;
      rawStart = center - minAxisSpan / 2;
      rawEnd = center + minAxisSpan / 2;
    }

    let step = pickStep(rawEnd - rawStart);
    let axisStart = floorToStep(rawStart, step);
    let axisEnd = ceilToStep(rawEnd, step);

    // 丸めた結果で目盛りが多すぎる場合は、もう一段粗い刻みにする。
    step = pickStep(axisEnd - axisStart);
    axisStart = floorToStep(rawStart, step);
    axisEnd = ceilToStep(rawEnd, step);

    const dayStart = new Date(minStart);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(minStart);
    dayEnd.setHours(23, 59, 59, 999);

    axisStart = Math.max(dayStart.getTime(), axisStart);
    axisEnd = Math.min(dayEnd.getTime(), axisEnd);

    if (axisEnd - axisStart < minAxisSpan) {
      axisEnd = Math.min(dayEnd.getTime(), ceilToStep(axisStart + minAxisSpan, step));
      axisStart = Math.max(dayStart.getTime(), floorToStep(axisEnd - minAxisSpan, step));
    }

    return { start: axisStart, end: axisEnd, step };
  }, [displaySessions]);

  const axisLabels = useMemo(() => {
    const labels: number[] = [];
    for (let t = range.start; t <= range.end; t += range.step) {
      labels.push(t);
    }
    if (labels.length === 0 || labels[labels.length - 1] !== range.end) {
      labels.push(range.end);
    }
    return labels.filter(
      (time, index, arr) => index === 0 || time - arr[index - 1] >= 60 * 1000,
    );
  }, [range]);

  const formatClock = (time: number) => {
    const d = new Date(time);
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const groupedSessions = (Object.keys(SUBJECT_CONFIG) as Subject[]).map(
    (subject) => ({
      subject,
      sessions: displaySessions.filter((s) => s.subject === subject),
    }),
  );

  const getLeftPercent = (time: number) =>
    ((time - range.start) / Math.max(1, range.end - range.start)) * 100;

  return (
    <div className="bg-white rounded-3xl p-4 md:p-7 lg:p-8 shadow-md border border-slate-200 overflow-hidden">
      <section className="mb-5 rounded-2xl bg-amber-50 border border-amber-200 p-4" aria-label="次のごほうびまで">
        <h2 className="font-black text-amber-900">次のごほうびまで</h2>
        <p className="mt-1 text-sm">今日のごほうび対象：{rewardPreview.todayMinutes}分（学習中は見込み）</p>
        {rewardPreview.rewards.map((reward) => <p key={reward.id} className="mt-2 text-sm font-bold text-amber-900">{reward.id.startsWith("gacha") ? "🎫" : reward.id.startsWith("item") ? "🎁" : "✨"} {reward.remaining > 0 ? "あと" + reward.remaining + "分で" : ""}{reward.text}</p>)}
        {rewardPreview.capped && <p className="mt-2 text-xs">この記録の活動P対象は上限まで達成！ 勉強は続けられるよ。</p>}
      </section>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 md:gap-4 mb-5 md:mb-6 min-w-0">
        <div className="min-w-0">
          <h2 className="text-sm md:text-base lg:text-lg font-black text-slate-800 flex items-center gap-1.5 md:gap-2">
            <Clock className="text-blue-500 w-4 h-4 md:w-5 md:h-5 lg:w-6 lg:h-6 shrink-0" />
            今日の学習タイムライン
          </h2>
          <p className="text-[10px] md:text-xs lg:text-sm font-bold text-slate-400 mt-1">
            何時にどの教科を勉強したかを、実績時間に合わせた横軸で表示します
          </p>
          {sessions.length - pendingSessions.length !== displaySessions.length && (
            <p className="text-[10px] md:text-xs font-bold text-amber-500 mt-1">
              重複していた時間帯は、後から始めた記録を優先して表示しています
            </p>
          )}
        </div>
        <div className="bg-blue-50 border border-blue-100 rounded-2xl px-4 py-3 text-right shrink-0 self-start sm:self-auto">
          <div className="text-[10px] md:text-xs font-bold text-blue-400 mb-0.5">
            本日の総勉強時間
          </div>
          <div className="text-2xl md:text-3xl lg:text-4xl font-black text-blue-600 font-mono">
            {Math.floor(totalSeconds / 3600)}
            <span className="text-xs md:text-sm text-blue-300 mx-0.5">h</span>
            {Math.floor((totalSeconds % 3600) / 60)}
            <span className="text-xs md:text-sm text-blue-300 ml-0.5">m</span>
          </div>
        </div>
      </div>

      {pendingSessions.map((session) => <p key={session.id} className="mb-2 rounded-xl bg-amber-50 p-3 text-sm font-bold">{SUBJECT_CONFIG[session.subject].label} / {session.title} / {formatTime(session.duration)}：確認待ち</p>)}
      {displaySessions.length === 0 ? (
        <div className="text-center py-8 md:py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
          <div className="text-sm md:text-base font-bold text-slate-400">
            本日の学習記録はまだありません
          </div>
          <div className="text-[10px] md:text-xs text-slate-300 mt-1">
            タイマーで記録を保存すると、ここに時間帯が表示されます
          </div>
        </div>
      ) : (
        <div className="min-w-0">
          <div className="space-y-2.5 md:space-y-3 mt-3 min-w-0">
            {groupedSessions.map(({ subject, sessions: subjectSessions }) => {
              const conf = SUBJECT_CONFIG[subject];
              return (
                <div
                  key={subject}
                  className="flex items-center gap-2 md:gap-3 min-w-0"
                >
                  <div
                    className={`w-6 md:w-9 text-xs md:text-sm font-black text-center shrink-0 ${conf.color}`}
                  >
                    {conf.short}
                  </div>
                  <div className="relative flex-1 min-w-0 h-9 md:h-12 bg-slate-50 rounded-xl border border-slate-100 overflow-hidden">
                    {axisLabels.map((t, idx) => {
                      const left = getLeftPercent(t);
                      return (
                        <div
                          key={`${t}-${idx}-grid`}
                          className="absolute top-0 bottom-0 w-px bg-slate-200/70"
                          style={{ left: `${left}%` }}
                        />
                      );
                    })}
                    {subjectSessions.map((s) => {
                      const left = Math.max(
                        0,
                        Math.min(99, getLeftPercent(s.startAt)),
                      );
                      const rawWidth =
                        ((s.endAt - s.startAt) /
                          Math.max(1, range.end - range.start)) *
                        100;
                      const width = Math.min(
                        Math.max(3, rawWidth),
                        Math.max(1, 100 - left),
                      );
                      return (
                        <div
                          key={s.id}
                          className={`absolute top-1.5 bottom-1.5 ${conf.bg} text-white rounded-lg shadow-sm px-1.5 md:px-2 flex items-center overflow-hidden ${s.isRunning ? "animate-pulse ring-2 ring-blue-200" : ""}`}
                          style={{ left: `${left}%`, width: `${width}%` }}
                          title={`${conf.label} ${s.unit} ${s.title} ${formatClock(s.startAt)}-${formatClock(s.endAt)} ${formatTime(s.duration)}`}
                        >
                          <span className="text-[9px] md:text-xs font-black truncate">
                            {formatClock(s.startAt)}{" "}
                            {s.isRunning ? "計測中" : s.title}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="ml-8 md:ml-12 relative h-7 border-t border-slate-200 mt-3 min-w-0">
            {axisLabels.map((t, idx) => {
              const left = getLeftPercent(t);
              const alignClass =
                idx === 0
                  ? "translate-x-0 text-left"
                  : idx === axisLabels.length - 1
                    ? "-translate-x-full text-right"
                    : "-translate-x-1/2 text-center";
              return (
                <div
                  key={`${t}-${idx}-bottom`}
                  className={`absolute top-1.5 text-[9px] md:text-xs font-bold text-slate-400 whitespace-nowrap ${alignClass}`}
                  style={{ left: `${left}%` }}
                >
                  {formatClock(t)}
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => setShowDetails((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[10px] md:text-xs font-black text-slate-500 active:scale-95 transition-all hover:bg-slate-100"
            >
              <ChevronDown
                className={`w-3.5 h-3.5 md:w-4 md:h-4 transition-transform ${showDetails ? "rotate-180" : ""}`}
              />
              {showDetails
                ? "詳細を閉じる"
                : `詳細を表示（${displaySessions.length}件）`}
            </button>
          </div>

          {showDetails && (
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
              {displaySessions.map((s) => {
                const conf = SUBJECT_CONFIG[s.subject];
                return (
                  <div
                    key={`detail-${s.id}`}
                    className="flex items-center justify-between gap-3 bg-slate-50 rounded-xl px-3 py-2 border border-slate-100 min-w-0"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className={`shrink-0 text-[10px] font-black text-white ${conf.bg} rounded px-1.5 py-0.5`}
                      >
                        {conf.short}
                      </span>
                      <span className="truncate text-xs md:text-sm font-bold text-slate-700">
                        {s.unit} / {s.title}
                      </span>
                    </div>
                    <div className="shrink-0 text-[10px] md:text-xs font-mono font-bold text-slate-500">
                      {formatClock(s.startAt)}-{formatClock(s.endAt)} /{" "}
                      {formatTime(s.duration)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const DailyView = ({
  tasks,
  game,
  gachaState,
  cycleStatus,
  deleteUnitTasks,
  setAddModalOpen,
  selectedUnit,
  setSelectedUnit,
  unitsWithTasks,
  onAddCustomTask,
  setDetailTaskId,
  setDeleteConfirmation,
}: any) => {
  const getStats = getTaskStats;

  const allStats = useMemo(() => {
    const total = getStats(tasks);
    const subjects = (Object.keys(SUBJECT_CONFIG) as Subject[]).map((subj) => ({
      id: subj,
      ...getSubjectTaskStats(tasks, subj),
    }));
    return { total, subjects };
  }, [tasks]);

  const currentUnit = selectedUnit || unitsWithTasks[0];
  const visibleTasks = (tasks as Task[]).filter((task) => task.unit === currentUnit);
  const scopeTasks: Task[] = currentUnit ? visibleTasks : tasks;
  const runningCount = scopeTasks.filter(task => task.isRunning).length;
  const activeCount = scopeTasks.filter(task => task.status === "in_progress").length;
  const finishedCount = scopeTasks.filter(task => task.status === "completed").length;

  return (
    <div className="design20-learning flex flex-col h-full">
      <section className="design22-home-metrics" aria-label="タスクの進行状況">
        <div><span>学習中</span><strong>{runningCount}<small>件</small></strong></div>
        <div><span>取り組み中</span><strong>{activeCount}<small>件</small></strong></div>
        <div><span>完了</span><strong>{finishedCount}<small>件</small></strong></div>
        <p>{currentUnit ? `${currentUnit}のタスク` : "登録された全タスク"}の状態です。今日の学習時間ではありません。</p>
      </section>
      <div className="design22-unit-filter sticky top-0 z-20 px-4 py-3 md:px-6 md:py-4 lg:px-8 lg:py-5 bg-white/80 backdrop-blur-md border-b border-slate-200">
        <div className="flex gap-2 md:gap-3">
          <button
            onClick={() => setSelectedUnit(null)}
            className={`px-4 py-2.5 md:px-5 md:py-3 lg:px-6 lg:py-3.5 rounded-xl md:rounded-2xl font-bold text-xs md:text-sm lg:text-base flex items-center justify-center transition-all ${!selectedUnit ? "bg-slate-800 text-white shadow-md" : "bg-white text-slate-500 border border-slate-200"}`}
          >
            <LayoutDashboard className="mr-1.5 w-[14px] h-[14px] md:w-4 md:h-4 lg:w-5 lg:h-5 lg:mr-2" />{" "}
            全体
          </button>
          <div className="flex-1 relative">
            <select
              value={selectedUnit || ""}
              onChange={(e) =>
                e.target.value === "NEW"
                  ? setAddModalOpen(true)
                  : setSelectedUnit(e.target.value)
              }
              className={`w-full h-full appearance-none rounded-xl md:rounded-2xl font-bold text-xs md:text-sm lg:text-base pl-3 pr-8 md:pl-4 md:pr-9 focus:outline-none transition-all cursor-pointer ${selectedUnit ? "bg-blue-600 text-white shadow-md shadow-blue-200" : "bg-white border border-slate-200 text-slate-600"}`}
            >
              <option value="" disabled>
                回を選択...
              </option>
              <optgroup label="学習中の回">
                {unitsWithTasks.map((w: string) => (
                  <option key={w} value={w} className="text-slate-800 bg-white">
                    {w}
                  </option>
                ))}
              </optgroup>
              <optgroup label="アクション">
                <option value="NEW" className="text-blue-600 bg-white">
                  + 新しい回を追加
                </option>
              </optgroup>
            </select>
            <ChevronDown
              className={`absolute right-3 md:right-4 top-1/2 -translate-y-1/2 pointer-events-none w-[14px] h-[14px] md:w-4 md:h-4 lg:w-5 lg:h-5 ${selectedUnit ? "text-white" : "text-slate-400"}`}
            />
          </div>
        </div>
      </div>

      <div id="design20-task-list" className="pt-4 px-4 md:px-6 lg:px-8 md:pt-6 lg:pt-8 space-y-6 md:space-y-8 lg:space-y-10 pb-32 md:pb-40">
        {selectedUnit ? (
          <div className="space-y-6 md:space-y-8 lg:space-y-10 animate-in fade-in slide-in-from-bottom-4">
            {(() => {
              const unitTasks = tasks.filter(
                (t: Task) => t.unit === selectedUnit,
              );
              const { progress, totalTime } = getStats(unitTasks);
              return (
                <div className="bg-white rounded-2xl md:rounded-3xl p-5 md:p-6 lg:p-8 shadow-sm border border-slate-200 relative overflow-hidden">
                  <div className="flex justify-between items-end mb-3 md:mb-4">
                    <div>
                      <h2 className="text-xl md:text-2xl lg:text-3xl font-black text-slate-800">
                        {selectedUnit}
                      </h2>
                    </div>
                    <div className="text-right">
                      <div className="text-3xl md:text-4xl lg:text-5xl font-black text-slate-800 tracking-tight">
                        {progress}
                        <span className="text-sm md:text-lg lg:text-xl font-bold text-slate-400 ml-0.5 md:ml-1">
                          %
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-between items-center mb-1.5 md:mb-2">
                    <span className="text-[10px] md:text-xs lg:text-sm font-bold text-slate-400">
                      全体進捗
                    </span>
                    <span className="text-[10px] md:text-xs lg:text-sm font-bold font-mono text-blue-600">
                      計 {Math.floor(totalTime / 3600)}h{" "}
                      {Math.floor((totalTime % 3600) / 60)}m
                    </span>
                  </div>
                  <div className="h-2 md:h-2.5 lg:h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 rounded-full"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              );
            })()}

            {(Object.keys(SUBJECT_CONFIG) as Subject[]).map((subj) => (
              <SubjectSection
                key={subj}
                unit={selectedUnit}
                subject={subj}
                tasks={tasks}
                cycleStatus={cycleStatus}
                setDetailTaskId={setDetailTaskId}
                onAddCustomTask={onAddCustomTask}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-5 md:space-y-7 animate-in fade-in">
            <div className="bg-white rounded-3xl p-5 md:p-7 lg:p-8 shadow-md border border-slate-200">
              <h2 className="text-sm md:text-base lg:text-lg font-black text-slate-800 mb-3 md:mb-5 flex items-center gap-1.5 md:gap-2">
                <Award className="text-blue-500 w-4 h-4 md:w-5 md:h-5 lg:w-6 lg:h-6" />{" "}
                全期間サマリー
              </h2>
              <div className="flex justify-between items-end mb-4 md:mb-6 pb-4 md:pb-6 border-b border-slate-100">
                <div>
                  <div className="text-[10px] md:text-xs lg:text-sm text-slate-400 font-bold mb-0.5 md:mb-1">
                    全体完了率
                  </div>
                  <div className="text-3xl md:text-4xl lg:text-5xl font-black text-slate-800">
                    {allStats.total.progress}
                    <span className="text-sm md:text-lg lg:text-xl text-slate-400 ml-0.5 md:ml-1">
                      %
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] md:text-xs lg:text-sm text-slate-400 font-bold mb-0.5 md:mb-1">
                    総勉強時間
                  </div>
                  <div className="text-xl md:text-2xl lg:text-3xl font-black text-blue-600 font-mono">
                    {Math.floor(allStats.total.totalTime / 3600)}
                    <span className="text-xs md:text-sm lg:text-base text-slate-400 mx-0.5 md:mx-1">
                      h
                    </span>
                    {Math.floor((allStats.total.totalTime % 3600) / 60)}
                    <span className="text-xs md:text-sm lg:text-base text-slate-400 ml-0.5 md:ml-1">
                      m
                    </span>
                  </div>
                </div>
              </div>
              <div className="space-y-2.5 md:space-y-3 lg:space-y-4">
                {allStats.subjects.map((s) => {
                  const conf = SUBJECT_CONFIG[s.id as Subject];
                  return (
                    <div
                      key={s.id}
                      className="flex items-center gap-2 md:gap-3 lg:gap-4"
                    >
                      <span
                        className={`text-[10px] md:text-[11px] lg:text-xs font-bold w-6 md:w-8 lg:w-10 ${conf.color}`}
                      >
                        {conf.short}
                      </span>
                      <div className="flex-1 h-1.5 md:h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${conf.bg}`}
                          style={{ width: `${s.progress}%` }}
                        />
                      </div>
                      <span className="text-[10px] md:text-[11px] lg:text-xs font-bold text-slate-400 w-12 md:w-14 lg:w-16 text-right font-mono">
                        {Math.floor(s.totalTime / 3600)}h
                        {Math.floor((s.totalTime % 3600) / 60)}m
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <ActiveStudyTimerPanel tasks={tasks} />

            <TodayStudyTimeline tasks={tasks} game={game} gacha={gachaState} />

            <h3 className="font-bold text-slate-500 text-xs md:text-sm lg:text-base pl-1 md:pl-2">
              学習回ごとの詳細
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-5 lg:gap-6">
              {unitsWithTasks.map((unit: string) => {
                const unitTasks = tasks.filter((t: Task) => t.unit === unit);
                const { progress, totalTime } = getStats(unitTasks);
                const subjStats = (
                  Object.keys(SUBJECT_CONFIG) as Subject[]
                ).map((subj) => ({
                  id: subj,
                  ...getStats(
                    unitTasks.filter((t: Task) => t.subject === subj),
                  ),
                }));

                return (
                  <div
                    key={unit}
                    onClick={() => setSelectedUnit(unit)}
                    className="bg-white rounded-2xl md:rounded-3xl p-4 md:p-5 lg:p-6 shadow-sm border border-slate-200 active:scale-[0.98] transition-all cursor-pointer relative"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteConfirmation({
                          title: `「${unit}」の削除`,
                          message: `本当に「${unit}」を削除しますか？\nタスクと履歴がすべて消去されます。`,
                          onConfirm: () => deleteUnitTasks(unit),
                        });
                      }}
                      aria-label={`「${unit}」と登録済みの学習記録を削除`}
                      title={`「${unit}」を削除`}
                      className="absolute top-2 md:top-3 right-2 md:right-3 min-w-10 min-h-10 flex items-center justify-center text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors z-10"
                    >
                      <Trash2 className="w-[14px] h-[14px] md:w-4 md:h-4 lg:w-5 lg:h-5" />
                    </button>
                    <div className="flex justify-between items-center mb-3 md:mb-4 pr-8 md:pr-8">
                      <div className="font-black text-lg md:text-xl lg:text-2xl text-slate-800">
                        {unit}
                      </div>
                      <div className="text-[10px] md:text-[11px] lg:text-xs font-bold text-slate-400 font-mono">
                        {Math.floor(totalTime / 3600)}h{" "}
                        {Math.floor((totalTime % 3600) / 60)}m
                      </div>
                    </div>
                    <div className="mb-3 md:mb-4">
                      <div className="flex justify-between text-[10px] md:text-[11px] lg:text-xs font-bold mb-1 md:mb-1.5">
                        <span className="text-slate-400">全体進捗</span>
                        <span className="text-blue-600">{progress}%</span>
                      </div>
                      <div className="h-1.5 md:h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 rounded-full"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-2 md:gap-3 pt-3 md:pt-4 border-t border-slate-50">
                      {subjStats.map((s) => {
                        const conf = SUBJECT_CONFIG[s.id as Subject];
                        return (
                          <div
                            key={s.id}
                            className="flex flex-col gap-1 md:gap-1.5"
                          >
                            <div className="flex justify-between items-center text-[9px] md:text-[10px] lg:text-[11px] font-bold">
                              <span className={conf.color}>{conf.short}</span>
                              <span className="text-slate-400">
                                {s.progress}%
                              </span>
                            </div>
                            <div className="h-1 md:h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${conf.bg}`}
                                style={{ width: `${s.progress}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const TestsView = ({ tests, onSaveTest, onDeleteTest, onSaveReflection }: { tests: TestResult[]; onSaveTest: (test: TestResult) => Promise<string | null>; onDeleteTest: (id: string) => void; onSaveReflection: (id: string, original: TestReflection, draft: TestReflection) => Promise<void>; }) => {
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>(["4ko"]);
  const [isModalOpen, setModalOpen] = useState(false);
  const [editingTest, setEditingTest] = useState<TestResult | null>(null);
  const [filterType, setFilterType] = useState("all");
  const reflectionSelector = useRef<{ select: (id: string) => void }>(null);

  const toggleSubject = (subj: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(subj) ? prev.filter((s) => s !== subj) : [...prev, subj],
    );
  };

  const chartData = useMemo(() => {
    let filtered =
      filterType !== "all"
        ? tests.filter((t: TestResult) => t.type === filterType)
        : [...tests];
    return filtered
      .sort(
        (a: TestResult, b: TestResult) =>
          new Date(a.date).getTime() - new Date(b.date).getTime(),
      )
      .map((t: TestResult) => {
        const dp: { name: string; testName: string; [key: string]: string | number | null | undefined } = { name: t.date.slice(5), testName: t.name };
        if (selectedSubjects.includes("4ko")) dp["4ko"] = t.total4?.dev;
        ["math", "japanese", "science", "social"].forEach((s) => {
          if (selectedSubjects.includes(s))
            dp[s] = t.subjects?.[s as Subject]?.dev;
        });
        return dp;
      }).filter(point => selectedSubjects.some(key => point[key] != null));
  }, [tests, selectedSubjects, filterType]);

  const tableData = [...tests].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );
  const producerBonus = useMemo(() => {
    const ranked = tests.filter(hasTotalDeviation).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const latest = ranked[0];
    if (!latest) return null;
    const kindByType: Record<string, TestKind> = { curriculum: "カリテ", kumiwake: "組分け", hantei: "判定" };
    const kind = kindByType[latest.type];
    if (!kind) return null;
    const previous = ranked.find(test => test.type === latest.type && test.id !== latest.id);
    const improvement = previous ? latest.total4.dev - previous.total4.dev : 0;
    return { kind, previous: previous?.total4.dev, current: latest.total4.dev, improvement, boost: getTestBoost(kind, improvement), gap: getNextBonusGap(improvement) };
  }, [tests]);

  return (
    <div className="design20-content-page flex flex-col h-full bg-slate-50">
      <section className="design20-page-heading" aria-label="成績の概要">
        <div><span className="design20-page-eyebrow">TEST RESULTS</span><h2>テストの記録</h2><p>教科やテストの種類を選んで、結果の変化を確認しよう。</p></div>
        <span className="design20-page-counter">登録 {tests.length}件</span>
      </section>
      <div className="design22-tests-filters bg-white sticky top-0 z-20 px-4 py-3 md:px-6 md:py-4 lg:px-8 lg:py-4 border-b border-slate-200 shadow-sm space-y-2.5 md:space-y-3">
        <div className="flex justify-between items-center gap-2 md:gap-3">
          <div className="flex gap-1.5 md:gap-2">
            <button
              onClick={() => setFilterType("all")}
              className={`px-2.5 py-1.5 md:px-3 md:py-1.5 rounded-lg text-[10px] md:text-[11px] lg:text-xs font-bold border ${filterType === "all" ? "bg-slate-800 text-white border-slate-800" : "bg-white border-slate-200 text-slate-500"}`}
            >
              全て
            </button>
            {Object.entries(TEST_TYPE_CONFIG).map(([k, v]) => (
              <button
                key={k}
                onClick={() => setFilterType(k)}
                className={`px-2.5 py-1.5 md:px-3 md:py-1.5 rounded-lg text-[10px] md:text-[11px] lg:text-xs font-bold border ${filterType === k ? v.activeClass : "bg-white border-slate-200 text-slate-500"}`}
              >
                {v.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingTest(null);
              setModalOpen(true);
            }}
            aria-label="テスト記録を追加"
            title="テスト記録を追加"
            className="bg-blue-50 text-blue-600 p-1.5 md:p-2 lg:p-2.5 rounded-lg active:scale-95"
          >
            <Plus className="w-[18px] h-[18px] md:w-4 md:h-4 lg:w-5 lg:h-5" />
          </button>
        </div>
        <div className="flex gap-1.5 md:gap-2 overflow-x-auto pb-0.5 md:pb-1 no-scrollbar">
          <button
            onClick={() => toggleSubject("4ko")}
            className={`flex-1 py-1.5 px-2 md:py-1.5 md:px-3 rounded-lg text-[10px] md:text-[11px] lg:text-xs font-bold whitespace-nowrap transition-colors ${selectedSubjects.includes("4ko") ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-500"}`}
          >
            4科
          </button>
          {(["math", "japanese", "science", "social"] as Subject[]).map((s) => (
            <button
              key={s}
              onClick={() => toggleSubject(s)}
              className={`flex-1 py-1.5 px-2 md:py-1.5 md:px-3 rounded-lg text-[10px] md:text-[11px] lg:text-xs font-bold whitespace-nowrap transition-colors ${selectedSubjects.includes(s) ? `${SUBJECT_CONFIG[s].bg} text-white` : "bg-slate-100 text-slate-500"}`}
            >
              {SUBJECT_CONFIG[s].short}
            </button>
          ))}
        </div>
      </div>

      <div className="design22-tests-content flex-1 overflow-y-auto px-3 py-4 md:px-6 md:py-6 lg:px-8 lg:py-8 space-y-5 md:space-y-6 lg:space-y-8 pb-20 md:pb-32">
        {producerBonus && <div className="rounded-2xl bg-violet-50 border border-violet-200 p-4"><p className="font-black text-violet-800">プロデューサーブースト（{producerBonus.kind}）</p><p className="mt-1 text-sm text-violet-700">{producerBonus.previous === undefined ? "次回の同じテストから上昇ボーナスを判定します" : `${producerBonus.previous.toFixed(1)} → ${producerBonus.current.toFixed(1)}（${producerBonus.improvement >= 0 ? "+" : ""}${producerBonus.improvement.toFixed(1)}）`}</p><p className="mt-2 font-bold text-violet-900">現在のブースト：+{producerBonus.boost}% {producerBonus.gap > 0 && `／次のBONUSまであと偏差値 +${producerBonus.gap.toFixed(1)}`}</p></div>}
        <TestReflections ref={reflectionSelector} tests={tests.map(test => ({ ...test, hasGrades: hasTestGrades(test) }))}
          onSave={onSaveReflection} onEditGrades={id => {
            setEditingTest(tests.find(test => test.id === id) ?? null);
            setModalOpen(true);
          }} />
        {chartData.length < 2 || selectedSubjects.length === 0 ? (
          <section className="design22-test-single" aria-label="テストの記録">
            {selectedSubjects.length === 0 ? (
              <p>表示する教科を選ぶと、成績を確認できます。</p>
            ) : chartData.length === 0 ? (
              <p>この条件に合うテスト記録はまだありません。テスト種別を切り替えるか、記録を追加してください。</p>
            ) : (
              <>
                <div className="design22-test-single-heading">
                  <div><span>記録は1件</span><h3>{chartData[0].testName}</h3><p>{chartData[0].name} · 偏差値</p></div>
                  <span className="design22-no-trend">まだ推移は判定できません</span>
                </div>
                <div className="design22-test-score-grid">
                  {selectedSubjects.map(key => {
                    const value = chartData[0][key];
                    const label = key === "4ko" ? "4科" : SUBJECT_CONFIG[key as Subject]?.label ?? key;
                    return typeof value === "number" ? <div key={key}><span>{label}</span><strong>{value.toFixed(1)}</strong></div> : null;
                  })}
                </div>
                <p className="design22-test-hint">同じ条件のテストが2件以上になると、偏差値の変化を比較できます。</p>
              </>
            )}
          </section>
        ) : <section className="design22-test-chart bg-white rounded-2xl border border-slate-200">
          <header className="design22-chart-heading"><h3>偏差値の推移</h3><span>{chartData.length}件の記録 · 偏差値</span></header>
          <div className="design22-test-chart-canvas">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 5, right: 5, left: -25, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#f1f5f9"
              />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 9 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={["auto", "auto"]}
                tick={{ fontSize: 9 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: "8px",
                  fontSize: "10px",
                  padding: "4px 8px",
                }}
              />
              <ReferenceLine y={50} stroke="#cbd5e1" strokeDasharray="3 3" />
              {selectedSubjects.includes("4ko") && (
                <Line
                  type="monotone"
                  dataKey="4ko"
                  name="4科"
                  stroke="#334155"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              )}
              {selectedSubjects.includes("math") && (
                <Line
                  type="monotone"
                  dataKey="math"
                  name={SUBJECT_CONFIG.math.label}
                  stroke={SUBJECT_CONFIG.math.hex}
                  strokeWidth={2}
                  dot={false}
                />
              )}
              {selectedSubjects.includes("japanese") && (
                <Line
                  type="monotone"
                  dataKey="japanese"
                  name={SUBJECT_CONFIG.japanese.label}
                  stroke={SUBJECT_CONFIG.japanese.hex}
                  strokeWidth={2}
                  dot={false}
                />
              )}
              {selectedSubjects.includes("science") && (
                <Line
                  type="monotone"
                  dataKey="science"
                  name={SUBJECT_CONFIG.science.label}
                  stroke={SUBJECT_CONFIG.science.hex}
                  strokeWidth={2}
                  dot={false}
                />
              )}
              {selectedSubjects.includes("social") && (
                <Line
                  type="monotone"
                  dataKey="social"
                  name={SUBJECT_CONFIG.social.label}
                  stroke={SUBJECT_CONFIG.social.hex}
                  strokeWidth={2}
                  dot={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
          </div>
        </section>}

        <div className="design22-test-table bg-white rounded-2xl md:rounded-3xl shadow-sm border border-slate-200 overflow-x-auto">
          <p className="design22-swipe-hint">スマートフォンでは表を左右にスクロールして確認できます。</p>
          <h3 className="font-bold text-slate-700 text-xs md:text-sm lg:text-base px-3 pt-3 pb-2 md:px-5 md:pt-5 md:pb-3 lg:px-6 lg:pt-6 flex items-center gap-1.5 md:gap-2">
            <TrendingUp className="text-blue-500 w-[14px] h-[14px] md:w-4 md:h-4 lg:w-5 lg:h-5" />{" "}
            偏差値履歴
          </h3>
          <table className="design22-tests-table w-full text-center text-[10px] md:text-xs lg:text-sm">
            <thead className="text-slate-400 bg-slate-50 border-y border-slate-100">
              <tr>
                <th className="py-2 md:py-3 lg:py-4 pl-3 md:pl-5 text-left font-bold">
                  テスト名
                </th>
                <th className="py-2 md:py-3 lg:py-4 font-bold">4科</th>
                {(["math", "japanese", "science", "social"] as Subject[]).map(
                  (s) => (
                    <th
                      key={s}
                      className={`py-2 md:py-3 lg:py-4 font-bold ${SUBJECT_CONFIG[s].color}`}
                    >
                      {SUBJECT_CONFIG[s].short}
                    </th>
                  ),
                )}
                <th className="py-2 w-12 md:w-16"></th>
              </tr>
            </thead>
            <tbody>
              {tableData.map((t) => (
                <tr
                  key={t.id}
                  className="border-b border-slate-50 hover:bg-slate-50 transition-colors group"
                >
                  <td className="py-2 md:py-3 lg:py-4 pl-3 md:pl-5 text-left">
                    <div className="text-[8px] md:text-[9px] lg:text-[10px] text-slate-400 font-bold">
                      {t.date}
                    </div>
                    <div className="font-bold text-slate-700 truncate max-w-[80px] md:max-w-none">
                      {t.name}
                    </div>
                  </td>
                  <td className="py-2 md:py-3 lg:py-4 font-black text-slate-700 bg-slate-50/50">
                    {t.total4?.dev ?? (hasTestGrades(t) ? "—" : "成績未登録")}
                    {t.total4?.score != null && t.total4.maxScore && (
                      <div className="mt-1 text-xs font-medium">{t.total4.score}/{t.total4.maxScore}点</div>
                    )}
                  </td>
                  {(["math", "japanese", "science", "social"] as Subject[]).map(
                    (s) => (
                      <td
                        key={s}
                        className={`py-2 md:py-3 lg:py-4 font-bold ${(t.subjects?.[s]?.dev ?? -Infinity) >= 60 ? "text-rose-500" : "text-slate-500"}`}
                      >
                        {t.subjects?.[s]?.dev ?? "—"}
                        {t.subjects?.[s]?.score != null && t.subjects[s].maxScore && (
                          <div className="mt-1 text-xs font-medium">{t.subjects[s].score}/{t.subjects[s].maxScore}点</div>
                        )}
                      </td>
                    ),
                  )}
                  <td className="py-2 md:py-3 lg:py-4 pr-2 md:pr-3">
                    <div className="flex flex-col md:flex-row gap-1 md:gap-1.5 items-end md:items-center justify-end opacity-100">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTest(t);
                          setModalOpen(true);
                        }}
                        aria-label={`「${t.name}」を編集`}
                        title="テスト記録を編集"
                        className="p-1 md:p-1.5 text-slate-400 hover:text-blue-500 bg-white rounded md:rounded-md shadow-sm border border-slate-200"
                      >
                        <Edit2 className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 lg:w-4 lg:h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTest(t.id)}
                        aria-label={`「${t.name}」を削除`}
                        title="テスト記録を削除"
                        className="p-1 md:p-1.5 text-slate-400 hover:text-red-500 bg-white rounded md:rounded-md shadow-sm border border-slate-200"
                      >
                        <Trash2 className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 lg:w-4 lg:h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {isModalOpen && <TestResultModal
        onClose={() => setModalOpen(false)}
        onSave={onSaveTest}
        initialData={editingTest}
        onSelectExisting={id => { setModalOpen(false); reflectionSelector.current?.select(id); }}
      />}
    </div>
  );
};

const AchievementsView = ({ tasks, calculationRecords }: { tasks: Task[]; calculationRecords: React.ReactNode }) => {
  const [dateRange, setDateRange] = useState({
    start: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0],
    end: new Date().toISOString().split("T")[0],
  });
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([
    "math",
    "japanese",
    "science",
    "social",
  ]);

  const toggleSubject = (subj: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(subj) ? prev.filter((s) => s !== subj) : [...prev, subj],
    );
  };

  const setPresetRange = (days: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setDateRange({
      start: start.toISOString().split("T")[0],
      end: end.toISOString().split("T")[0],
    });
  };

  const { chartData, pieData, maxStats } = useMemo(() => {
    const start = new Date(dateRange.start);
    const end = new Date(dateRange.end);
    end.setHours(23, 59, 59, 999);
    const dateMap = new Map<string, any>();
    const totalBySubject: Record<string, number> = {
      math: 0,
      japanese: 0,
      science: 0,
      social: 0,
    };

    tasks.forEach((task) => {
      task.history.forEach((h) => {
        if (h.reviewStatus === "pending") return;
        const [m, d] = h.date.split("/").map(Number);
        const hDate = new Date(new Date().getFullYear(), m - 1, d);
        if (new Date().getMonth() < 3 && m > 9)
          hDate.setFullYear(hDate.getFullYear() - 1);
        if (hDate >= start && hDate <= end) {
          const key = `${m}/${d}`;
          if (!dateMap.has(key))
            dateMap.set(key, {
              name: key,
              math: 0,
              japanese: 0,
              science: 0,
              social: 0,
              total: 0,
            });
          const entry = dateMap.get(key);
          const mins = Math.floor(h.duration / 60);
          entry[task.subject] += mins;
          entry.total += mins;
          totalBySubject[task.subject] += mins;
        }
      });
    });

    const data = [];
    const loopDate = new Date(start);
    const diffDays = Math.ceil(
      Math.abs(end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
    );
    for (let i = 0; i <= diffDays; i++) {
      const key = `${loopDate.getMonth() + 1}/${loopDate.getDate()}`;
      data.push(
        dateMap.has(key)
          ? dateMap.get(key)
          : {
              name: key,
              math: 0,
              japanese: 0,
              science: 0,
              social: 0,
              total: 0,
            },
      );
      loopDate.setDate(loopDate.getDate() + 1);
    }

    const totalMins = Object.values(totalBySubject).reduce((a, b) => a + b, 0);
    const pData = Object.entries(totalBySubject)
      .filter(([k, v]) => selectedSubjects.includes(k) && v > 0)
      .map(([k, v]) => ({
        name: SUBJECT_CONFIG[k as Subject].label,
        value: v,
        color: SUBJECT_CONFIG[k as Subject].hex,
        percent: totalMins > 0 ? Math.round((v / totalMins) * 100) : 0,
      }));

    let maxTotal = { val: 0, date: "-" };
    const maxSubj = {
      math: { val: 0, date: "-" },
      japanese: { val: 0, date: "-" },
      science: { val: 0, date: "-" },
      social: { val: 0, date: "-" },
    };
    for (const d of dateMap.values()) {
      if (d.total > maxTotal.val) maxTotal = { val: d.total, date: d.name };
      (["math", "japanese", "science", "social"] as Subject[]).forEach((s) => {
        if (d[s] > maxSubj[s].val) maxSubj[s] = { val: d[s], date: d.name };
      });
    }
    return {
      chartData: data,
      pieData: pData,
      maxStats: { total: maxTotal, subjects: maxSubj },
    };
  }, [tasks, dateRange, selectedSubjects]);

  return (
    <div className="design20-content-page flex flex-col h-full bg-slate-50">
      <section className="design20-page-heading" aria-label="学習実績の概要">
        <div><span className="design20-page-eyebrow">LEARNING HISTORY</span><h2>学習の実績</h2><p>教科ごとの学習時間と、毎日計算の記録を見返そう。</p></div>
      </section>
      <div className="design22-achievements-filters bg-white sticky top-0 z-20 px-4 py-3 md:px-6 md:py-4 lg:px-8 lg:py-4 border-b border-slate-200 shadow-sm space-y-2.5 md:space-y-3">
        <div className="design22-history-range flex gap-2 md:gap-3">
          <div className="flex-1 flex justify-between items-center bg-slate-50 p-1.5 md:p-2 lg:p-2.5 rounded-lg md:rounded-xl border border-slate-200">
            <div className="design22-history-dates flex gap-1.5 md:gap-2 items-center">
              <CalendarIcon className="text-slate-400 ml-1 w-[14px] h-[14px] md:w-4 md:h-4 lg:w-5 lg:h-5" />
              <input
                type="date"
                value={dateRange.start}
                onChange={(e) =>
                  setDateRange((prev) => ({ ...prev, start: e.target.value }))
                }
                className="bg-transparent text-[10px] md:text-xs lg:text-sm font-bold text-slate-600 outline-none w-20 md:w-28 lg:w-32"
              />
              <span className="text-slate-300">-</span>
              <input
                type="date"
                value={dateRange.end}
                onChange={(e) =>
                  setDateRange((prev) => ({ ...prev, end: e.target.value }))
                }
                className="bg-transparent text-[10px] md:text-xs lg:text-sm font-bold text-slate-600 outline-none w-20 md:w-28 lg:w-32"
              />
            </div>
          </div>

          <div className="flex gap-2 md:gap-2.5 lg:gap-3">
            {[
              { l: "1週間", d: 7 },
              { l: "2週間", d: 14 },
              { l: "1ヶ月", d: 30 },
            ].map((r) => (
              <button
                key={r.l}
                onClick={() => setPresetRange(r.d)}
                className="flex-1 py-1.5 md:py-2 lg:py-2.5 px-2 md:px-3 lg:px-4 bg-white border border-slate-100 text-xs md:text-[13px] lg:text-sm font-bold rounded-lg md:rounded-xl text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors shadow-sm"
              >
                {r.l}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-1.5 md:gap-2 overflow-x-auto pb-0.5 md:pb-1 no-scrollbar">
          {(["math", "japanese", "science", "social"] as Subject[]).map((s) => (
            <button
              key={s}
              onClick={() => toggleSubject(s)}
              className={`flex-1 py-1.5 px-2 md:py-2 md:px-3 rounded-lg md:rounded-xl text-[10px] md:text-xs lg:text-sm font-bold whitespace-nowrap transition-colors ${selectedSubjects.includes(s) ? `${SUBJECT_CONFIG[s].bg} text-white` : "bg-slate-100 text-slate-400"}`}
            >
              {SUBJECT_CONFIG[s].short}
            </button>
          ))}
        </div>
      </div>

      <div className="design20-achievements-content flex-1 overflow-y-auto px-3 py-4 md:px-6 md:py-6 lg:px-8 lg:py-8 space-y-4 md:space-y-6 lg:space-y-8 pb-20 md:pb-32">
        {calculationRecords}
        <div className="design20-history-chart bg-white rounded-2xl border border-slate-200">
          <header className="design22-chart-heading">
            <h3><BarChart2 className="w-4 h-4 inline-block mr-1.5" />学習時間の推移</h3>
            <span>単位：分 · 選択期間内</span>
          </header>
          {pieData.length === 0 ? (
            <p className="design22-empty-activity">選択した科目・期間に学習時間の記録がありません。期間または科目を変更して確認してください。</p>
          ) : <div className="design20-history-chart-canvas">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 5, right: 5, left: -25, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#f1f5f9"
              />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 9 }}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
                minTickGap={15}
              />
              <YAxis tick={{ fontSize: 9 }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: "#f8fafc" }}
                contentStyle={{
                  borderRadius: "8px",
                  fontSize: "10px",
                  padding: "4px 8px",
                }}
              />
              {selectedSubjects.includes("math") && (
                <Bar
                  dataKey="math"
                  name={SUBJECT_CONFIG.math.label}
                  stackId="a"
                  fill={SUBJECT_CONFIG.math.hex}
                />
              )}
              {selectedSubjects.includes("japanese") && (
                <Bar
                  dataKey="japanese"
                  name={SUBJECT_CONFIG.japanese.label}
                  stackId="a"
                  fill={SUBJECT_CONFIG.japanese.hex}
                />
              )}
              {selectedSubjects.includes("science") && (
                <Bar
                  dataKey="science"
                  name={SUBJECT_CONFIG.science.label}
                  stackId="a"
                  fill={SUBJECT_CONFIG.science.hex}
                />
              )}
              {selectedSubjects.includes("social") && (
                <Bar
                  dataKey="social"
                  name={SUBJECT_CONFIG.social.label}
                  stackId="a"
                  fill={SUBJECT_CONFIG.social.hex}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
          </div>}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-5 lg:gap-6">
          <div className="bg-white p-3 md:p-5 lg:p-6 rounded-2xl md:rounded-3xl shadow-sm border border-slate-200 min-h-[12rem] md:min-h-[14rem] lg:min-h-[16rem] flex flex-col lg:col-span-1">
            <h3 className="text-[10px] md:text-sm lg:text-base font-bold text-slate-500 mb-1 md:mb-3 flex items-center gap-1 md:gap-1.5">
              <PieChartIcon className="w-3 h-3 md:w-4 md:h-4 lg:w-5 lg:h-5" />{" "}
              比率
            </h3>
            {pieData.length > 0 ? (
              <>
                <div className="flex-1 w-full relative mb-1 md:mb-3 min-h-[80px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={20}
                        outerRadius={35}
                        paddingAngle={2}
                        dataKey="value"
                      >
                        {pieData.map((e, i) => (
                          <Cell key={i} fill={e.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          borderRadius: "8px",
                          fontSize: "9px",
                          padding: "2px 4px",
                        }}
                        itemStyle={{ padding: 0 }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-col gap-1 md:gap-2">
                  {pieData.map((d) => (
                    <div
                      key={d.name}
                      className="flex justify-between items-center text-[9px] md:text-xs lg:text-sm"
                    >
                      <div className="flex items-center gap-1 md:gap-1.5">
                        <div
                          className="w-1.5 h-1.5 md:w-2 md:h-2 lg:w-2.5 lg:h-2.5 rounded-full"
                          style={{ backgroundColor: d.color }}
                        />
                        <span className="font-bold text-slate-600">
                          {d.name}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-slate-700">
                        {Math.floor(d.value / 60)}h{d.value % 60}m{" "}
                        <span className="text-slate-400 font-normal">
                          ({d.percent}%)
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-[10px] md:text-xs lg:text-sm text-slate-300 mt-4 md:mt-6 text-center">
                データなし
              </div>
            )}
          </div>

          <div className="space-y-3 md:space-y-5 lg:space-y-6 lg:col-span-2 flex flex-col justify-between">
            <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl md:rounded-3xl p-3 md:p-5 lg:p-6 text-white shadow-md flex-1 flex flex-col justify-center">
              <div className="text-[9px] md:text-xs lg:text-sm text-slate-300 font-bold mb-0.5 md:mb-1.5">
                期間内ベスト(1日)
              </div>
              <div className="text-xl md:text-3xl lg:text-4xl font-black">
                {Math.floor(maxStats.total.val / 60)}
                <span className="text-[10px] md:text-sm lg:text-base font-normal opacity-70">
                  h
                </span>
                {maxStats.total.val % 60}
                <span className="text-[10px] md:text-sm lg:text-base font-normal opacity-70">
                  m
                </span>
              </div>
              <div className="text-[9px] md:text-xs lg:text-sm text-slate-400 text-right mt-0.5 md:mt-1.5">
                {maxStats.total.date}
              </div>
            </div>
            <div className="bg-white rounded-2xl md:rounded-3xl p-2.5 md:p-5 lg:p-6 border border-slate-200 shadow-sm flex-1 flex flex-col justify-center">
              <div className="text-[9px] md:text-xs lg:text-sm text-slate-400 font-bold mb-1.5 md:mb-3">
                科目別ベスト
              </div>
              <div className="space-y-1 md:space-y-2">
                {(["math", "japanese", "science", "social"] as Subject[]).map(
                  (s) =>
                    selectedSubjects.includes(s) &&
                    maxStats.subjects[s].val > 0 && (
                      <div
                        key={s}
                        className="flex justify-between items-center text-[9px] md:text-xs lg:text-sm"
                      >
                        <span
                          className={`font-bold ${SUBJECT_CONFIG[s].color}`}
                        >
                          {SUBJECT_CONFIG[s].short}
                        </span>
                        <span className="font-mono font-bold">
                          {maxStats.subjects[s].val}m{" "}
                          <span className="text-[8px] md:text-[10px] lg:text-xs text-slate-300 font-normal">
                            ({maxStats.subjects[s].date})
                          </span>
                        </span>
                      </div>
                    ),
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ==========================================
// User Authentication (Login View)
// ==========================================
const LoginForm = ({
  onLogin,
  onSampleMode,
}: {
  onLogin: (e: string, p: string) => Promise<void>;
  onSampleMode: () => void;
}) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError("メールアドレスとパスワードを入力してください");
      return;
    }
    try {
      await onLogin(email, password);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="design20-login flex h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm md:max-w-md lg:max-w-lg bg-white rounded-3xl md:rounded-[2rem] shadow-xl p-8 md:p-10 lg:p-12">
        <div className="text-center mb-8 md:mb-10">
          <div className="w-16 h-16 md:w-18 md:h-18 lg:w-20 lg:h-20 bg-blue-100 text-blue-600 rounded-2xl md:rounded-3xl flex items-center justify-center mx-auto mb-4 md:mb-6">
            <Award className="w-8 h-8 md:w-9 md:h-9 lg:w-10 lg:h-10" />
          </div>
          <h1 className="text-2xl md:text-3xl lg:text-4xl font-black text-slate-800 tracking-tight">
            Level Up Study
          </h1>
          <div className="inline-flex items-center rounded-full bg-blue-50 px-3 py-1 mt-3 text-xs md:text-sm font-black text-blue-600 ring-1 ring-blue-100">
            {APP_VERSION}
          </div>
          <p className="text-sm md:text-base lg:text-lg text-slate-500 mt-2 md:mt-3 font-bold">
            学習管理へログイン
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 md:space-y-6 mb-6 md:mb-8"
        >
          <div>
            <label className="block text-xs md:text-sm lg:text-base font-bold text-slate-500 mb-1.5 md:mb-2 ml-1">
              メールアドレス
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl md:rounded-2xl px-4 py-3 md:px-5 md:py-4 text-sm md:text-base lg:text-lg font-medium text-slate-700 focus:outline-none focus:border-blue-500"
              placeholder="family@example.com"
            />
          </div>
          <div>
            <label className="block text-xs md:text-sm lg:text-base font-bold text-slate-500 mb-1.5 md:mb-2 ml-1">
              パスワード
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl md:rounded-2xl px-4 py-3 md:px-5 md:py-4 text-sm md:text-base lg:text-lg font-medium text-slate-700 focus:outline-none focus:border-blue-500"
              placeholder="••••••••"
            />
          </div>
          {error && (
            <div className="text-xs md:text-sm lg:text-base text-red-500 font-bold px-1">
              {error}
            </div>
          )}
          <button
            type="submit"
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 md:py-4 lg:py-5 text-base md:text-lg lg:text-xl rounded-xl md:rounded-2xl shadow-lg shadow-blue-200 active:scale-95 transition-all flex justify-center items-center gap-2 md:gap-3 mt-2 md:mt-4"
          >
            <LogIn className="w-[18px] h-[18px] md:w-5 md:h-5 lg:w-6 lg:h-6" />{" "}
            ログイン
          </button>
        </form>

        <div className="relative flex items-center py-4 md:py-6">
          <div className="flex-grow border-t border-slate-100"></div>
          <span className="flex-shrink-0 mx-4 text-slate-400 text-xs md:text-sm lg:text-base font-bold">
            または
          </span>
          <div className="flex-grow border-t border-slate-100"></div>
        </div>

        <button
          onClick={onSampleMode}
          className="w-full bg-white border-2 border-slate-200 hover:border-slate-300 text-slate-600 font-bold py-3.5 md:py-4 lg:py-5 text-base md:text-lg lg:text-xl rounded-xl md:rounded-2xl active:scale-95 transition-all flex justify-center items-center gap-2 md:gap-3"
        >
          <FlaskConical className="w-[18px] h-[18px] md:w-5 md:h-5 lg:w-6 lg:h-6" />{" "}
          サンプルデータで試す
        </button>
      </div>
    </div>
  );
};

// ==========================================
// Main Application Entry
// ==========================================
const SessionOperationsContext = React.createContext<{ pending: () => StudySessionOperation[]; confirmedStopIds: Record<string, string> }>({ pending: () => [], confirmedStopIds: {} });

export default function App() {
  const gate = useFamilySession(auth, firebaseConfig, FAMILY_ID);
  const [sample, setSample] = useState(!auth);
  const logout = async () => { setSample(false); await gate.logout(); };
  if (gate.status === "checking") return <div role="status" className="flex min-h-screen items-center justify-center">認証・所属を確認中...</div>;
  if (gate.status === "denied" || gate.status === "error") return <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6" role="alert">
    <p>{gate.status === "denied" ? "このアカウントでは利用できません。" : "所属を確認できませんでした。通信を確認して再試行してください。"}</p>
    <button type="button" onClick={gate.retry}>再試行</button>
    <button type="button" onClick={() => { void logout(); }}>ログアウト</button>
  </div>;
  if (!gate.session && !sample) return <LoginForm onLogin={async (email: string, pass: string) => {
    if (auth) await signInWithEmailAndPassword(auth, email, pass);
  }} onSampleMode={() => setSample(true)} />;
  return <SessionApp key={gate.session?.generation ?? "sample"} session={gate.session} logout={logout} initialSample={!gate.session && sample} />;
}

function SessionApp({ session, logout, initialSample }: { session?: FamilySession; logout: () => Promise<void>; initialSample: boolean }) {
  const user = session?.user ?? null;
  const isAuthChecking = false;
  const db = session?.database ?? null;
  const getSafeDb = useCallback(() => session?.active() ? db : null, [db, session]);
  const cache = useMemo(() => createSessionCache(firebaseConfig.projectId ?? "sample", FAMILY_ID, user?.uid ?? "sample"), [user]);
  const getCache = cache.get;
  const setCache = cache.set;
  const readStudyStops = useCallback((): StudySessionOperation[] => {
    try { return cache.listStudyStops().filter((item): item is StudySessionOperation => item?.kind === "save" && typeof item.operationId === "string"); }
    catch { return []; }
  }, [cache]);
  const [retainedStops, setRetainedStops] = useState(readStudyStops);
  const [confirmedStopIds, setConfirmedStopIds] = useState<Record<string, string>>({});
  const [recoveryNotice, setRecoveryNotice] = useState("");
  const [recoveringStop, setRecoveringStop] = useState(false);
  const recoverStopInFlight = useRef(false);
  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (!event.key || event.key.includes("-session-stop/")) setRetainedStops(readStudyStops());
    };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [readStudyStops]);
  const retainStudyStop = useCallback((operation: StudySessionOperation) => {
    try {
      const key = studyStopKey(operation.operationId);
      const previous: StudySessionOperation | null = getCache(key);
      if (!operation.recovery && previous && (previous.recovery || previous.capturedSeconds !== undefined || operation.capturedSeconds === undefined)) return;
      setCache(key, operation);
      setRetainedStops(readStudyStops());
    } catch { throw new StudySaveError("local-storage-failed"); }
  }, [getCache, readStudyStops, setCache]);
  const { getPendingTaskUpdates, queuePendingTaskUpdate, clearPendingTaskUpdate, getPendingSessionOperations, getRetryQueueCount } = useMemo(() => {
  const getPendingTaskUpdates = (): Record<string, any> => getCache(CACHE_KEY_PENDING_TASK_UPDATES) || {};
  const queuePendingTaskUpdate = (id: string, updates: any) => {
    const pending = getPendingTaskUpdates();
    pending[id] = { ...(pending[id] || {}), ...updates };
    setCache(CACHE_KEY_PENDING_TASK_UPDATES, pending);
  };
  const clearPendingTaskUpdate = (id: string) => {
    const pending = getPendingTaskUpdates(); delete pending[id]; setCache(CACHE_KEY_PENDING_TASK_UPDATES, pending);
  };
  const getPendingSessionOperations = (): StudySessionOperation[] => {
    const queue: StudySessionOperation[] = getCache(CACHE_KEY_SESSION_OPERATIONS) || [];
    const combined = new Map(queue.map(operation => [operation.operationId, operation]));
    const stops = readStudyStops();
    for (const stop of stops) combined.set(stop.operationId, stop);
    const pending = [...combined.values()].filter(operation => !operation.recovery);
    // Recover a STOP that was saved before the shared queue write completed.
    return stops.some(stop => !stop.recovery && !queue.some(item => item.operationId === stop.operationId))
      ? pending.sort((a, b) => a.at - b.at) : pending;
  };
  const getRetryQueueCount = () => Object.keys(getPendingTaskUpdates()).length + getPendingSessionOperations().length;
    return { getPendingTaskUpdates, queuePendingTaskUpdate, clearPendingTaskUpdate, getPendingSessionOperations, getRetryQueueCount };
  }, [getCache, setCache, readStudyStops]);
  const sessionOperations = useMemo(() => ({ pending: getPendingSessionOperations, confirmedStopIds }), [getPendingSessionOperations, confirmedStopIds]);
  const [legacyPending, setLegacyPending] = useState(cache.legacyPending);
  const [syncState, setSyncState] = useState<"synced" | "syncing" | "offline">(
    "synced",
  );
  const [lastSync, setLastSync] = useState(
    new Date().toLocaleTimeString("ja-JP", {
      hour: "2-digit",
      minute: "2-digit",
    }),
  );
  const [isSampleMode, setIsSampleMode] = useState(initialSample);
  const [gachaStartsLater] = useState(() => Date.now() < GACHA_FEATURE_START_DATE);
  const [deviceOnline, setDeviceOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [deviceVisibility, setDeviceVisibility] = useState<DocumentVisibilityState>(() =>
    typeof document === "undefined" ? "visible" : document.visibilityState,
  );
  const [cloudActiveStudyTaskId, setCloudActiveStudyTaskId] = useState<string | null>();
  const [activeStudyTaskReadError, setActiveStudyTaskReadError] = useState(false);
  const [deviceRestoreState, setDeviceRestoreState] = useState("not checked");

  const [scheduleOpened, setScheduleOpened] = useState(false);
  const [activeTab, setActiveTab] = useState("daily");
  const planningActive = useCallback(() => isSampleMode || !!session?.active(), [isSampleMode, session]);
  const learningSchedule = useLearningSchedule(db, FAMILY_ID, isSampleMode ? "sample" : user?.uid ?? "sample", isSampleMode, planningActive, true, activeTab === "schedule");
  const [studyDay, setStudyDay] = useState(() => getJstDay(Date.now()));
  useEffect(() => {
    const timer = setInterval(() => setStudyDay(getJstDay(Date.now())), 30000);
    return () => clearInterval(timer);
  }, []);
  const [calculationRunning, setCalculationRunning] = useState(false);
  const [encoreStudySource, setEncoreStudySource] = useState<{ status: EncoreReadStatus; tasks: EncoreTask[] } | null>(null);
  const encoreGameSource = useEncoreGame(session, FAMILY_ID);
  const [sampleCalculationAttempts, setSampleCalculationAttempts] = useState<CalculationAttempt[]>([]);
  const [tasks, setTasks] = useState<Task[]>(initialSample ? INITIAL_TASKS : []);
  const [tests, setTestsState] = useState<TestResult[]>(initialSample ? INITIAL_TESTS : []);
  const [testReadError, setTestReadError] = useState("");
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const testWatchVersion = useRef(0);
  const testRead = useRef<{generation:number; at:number; rows?:TestResult[]; pending?:Promise<TestResult[]>} | null>(null);
  const setTests = useCallback((update: React.SetStateAction<TestResult[]>) => {
    testRead.current = null;
    setTestsState(update);
  }, []);
  const [game, setGame] = useState<ProducerGameState>(() => getCache(CACHE_KEY_GAME) ?? createInitialGameState());
  const [weeklyResults, setWeeklyResults] = useState<WeeklyResult[]>([]);
  const [performances, setPerformances] = useState<Performance[]>([]);
  const [rivalBattles, setRivalBattles] = useState<RivalBattleRecord[]>([]);
  const [gachaState, setGachaState] = useState<GachaState>(normalizeGachaState);
  const [lastGachaDraw, setLastGachaDraw] = useState<GachaDraw | null>(null);
  const [gachaHistory, setGachaHistory] = useState<GachaDraw[]>([]);

  const [isAddModalOpen, setAddModalOpen] = useState(false);
  const [selectedUnit, setSelectedUnit] = useState<string | null>(null);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [recommendedTaskId, setRecommendedTaskId] = useState<string | null>(null);
  const [savedTasks, setSavedTasks] = useState<{ readFrom: typeof db; byId: Map<string, Task> } | null>(null);
  const planningTasks = useMemo(() => tasks.map(task => isSampleMode ? task : savedLearningTask(task,
    savedTasks?.readFrom === db ? savedTasks?.byId.get(task.id) : undefined)), [tasks, isSampleMode, savedTasks, db]);
  const progressUnconfirmed = !isSampleMode && (!deviceOnline || syncState === "offline" || savedTasks?.readFrom !== db || tasks.some(task => task.pendingSync));
  const calendar = learningSchedule.plan?.calendar ?? DEFAULT_CALENDAR;
  const tutorDates = useMemo(() => projectTutorDates(planningTasks, learningSchedule.plan, studyDay, learningSchedule.confirmedCapacities, calendar),
    [planningTasks, learningSchedule.plan, studyDay, learningSchedule.confirmedCapacities, calendar]);
  const planningCalculation = usePlanningCalculation(user ? db : null, FAMILY_ID, user?.uid ?? "sample", studyDay,
    isSampleMode ? sampleCalculationAttempts : null, planningActive);
  const timeline = useMemo(() => tutorGantt(planningTasks, learningSchedule.plan, studyDay, tutorDates, calendar,
    learningSchedule.confirmedCapacities, planningCalculation.attempts), [planningTasks, learningSchedule.plan, studyDay,
    tutorDates, calendar, learningSchedule.confirmedCapacities, planningCalculation.attempts]);
  const detailTask = tasks.find(task => task.id === detailTaskId);
  const detailStudyTask = planningTasks.find(task => task.id === detailTaskId);
  const savedDetailTutor = detailStudyTask && displayItem(detailStudyTask, learningSchedule.plan).tutor;
  const detailTutor = savedDetailTutor?.wbs?.calculation ? undefined : savedDetailTutor ??
    (detailTask && (recommendedTaskId === detailTaskId || detailStudyTask?.planning?.tutorProgress) ? UNSCHEDULED_TUTOR_GUIDE : undefined);
  const detailTutorPhase = detailStudyTask && detailTutor && detailStudyTask.status !== "completed" ? tutorWorkflow(detailStudyTask).phases[0] : undefined;
  const detailMaterials = useMaterialBindings(db,FAMILY_ID,user?.uid??'sample',isSampleMode,planningActive,tasks.filter(t=>t.id===detailTaskId));

  const [confirmModalData, setConfirmModalData] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const tasksRef = useRef<Task[]>([]);
  const serverTasks = useRef(new Map<string, DocumentData>());
  const [deletedTasks,setDeletedTasks] = useState<DeletedTask[]>([]);
  const [taskSafetyError,setTaskSafetyError] = useState('');
  const deviceRestoreLoggedRef = useRef(false);
  const retryMountLoggedRef = useRef(false);

  const recordDeviceTestEvent = useCallback((event: {
    type: DeviceTestEventType;
    taskId?: string;
    sessionId?: string;
    detail?: string;
  }) => {
    recordDiagnostic({ type: event.type, source: "study" });
  }, []);

  useEffect(() => {
    try { localStorage.removeItem(`study-app-v5-${FAMILY_ID}-device-test-history`); } catch { /* Remove legacy free-text diagnostics only. */ }
  }, []);

  useEffect(() => {
    if (isAuthChecking) return;
    let active = true;
    const session = user ? `${user.uid}:${user.metadata.lastSignInTime ?? ""}` : "signed-out";
    void configureDiagnostics(`${location.origin}:${firebaseConfig.projectId}:${FAMILY_ID}:${isSampleMode ? "sample" : session}`).then(() => {
      if (active) recordDiagnostic({ type: "AUTH", source: "auth", code: isSampleMode ? "SAMPLE" : user ? "AUTHENTICATED" : "SIGNED_OUT" });
    });
    return () => { active = false; };
  }, [user, isSampleMode, isAuthChecking]);

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  useEffect(() => {
    const handleOnline = () => {
      setDeviceOnline(true);
      recordDeviceTestEvent({ type: "ONLINE" });
    };
    const handleOffline = () => {
      setDeviceOnline(false);
      recordDeviceTestEvent({ type: "OFFLINE" });
    };
    const handleVisibility = () => setDeviceVisibility(document.visibilityState);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [recordDeviceTestEvent]);

  useEffect(() => {
    if (!DEVICE_TEST_ENABLED || !user || isSampleMode) return;
    const database = getSafeDb();
    if (!database) return;
    const log = scopedDiagnosticRecorder();
    return onSnapshot(doc(database, ...FIRESTORE_ROOT), (snapshot) => {
      const members = snapshot.data()?.memberUids;
      log({ type: "READ_SUCCESS", source: "family", code: Array.isArray(members) && members.includes(user.uid) ? "MEMBER_ALLOWED" : "MEMBER_DENIED" });
      const value = snapshot.data()?.activeStudyTaskId;
      setCloudActiveStudyTaskId(typeof value === "string" ? value : null);
      setActiveStudyTaskReadError(false);
    }, (error) => {
      log({ type: "READ_FAILURE", source: "family", code: normalizeDiagnosticError(error) });
      setActiveStudyTaskReadError(true);
    });
  }, [user, isSampleMode, getSafeDb]);

  const handleEmailLogin = async (email: string, pass: string) => {
    if (auth) await signInWithEmailAndPassword(auth, email, pass);
  };

  const handleLogout = () => {
    if (!auth) return;
    setConfirmModalData({
      title: "ログアウト",
      message: "本当にログアウトしますか？",
      onConfirm: async () => {
        await logout();
      },
    });
  };

  const loadTests = useCallback((refresh = false): Promise<TestResult[]> => {
    const database = getSafeDb();
    if (!database || !session?.active() || isSampleMode) return Promise.resolve([]);
    const generation = session.generation;
    const watchVersion = testWatchVersion.current;
    const previous = testRead.current;
    if (previous?.generation === generation && previous.pending) return previous.pending;
    if (!refresh && previous?.generation === generation && previous.rows && Date.now() - previous.at < 120000) {
      return Promise.resolve(previous.rows);
    }
    const read: NonNullable<typeof testRead.current> = { generation, at: 0 };
    testRead.current = read;
    read.pending = getDocsFromServer(getTestsCol(database)).then(snapshot => {
      if (!session.active() || testRead.current !== read) throw new Error("成績が更新されました。再度確認してください。");
      const rows = snapshot.docs.map(item => ({ ...item.data(), id: item.id } as TestResult));
      read.rows = rows;
      read.at = Date.now();
      if (testWatchVersion.current === watchVersion) {
        setTestsState(rows);
        setCache(CACHE_KEY_TESTS, rows);
        setTestReadError("");
      }
      return rows;
    }).catch(error => {
      if (session.active() && testRead.current === read) setTestReadError("成績を更新できませんでした。通信を確認してください。");
      throw error;
    }).finally(() => { read.pending = undefined; });
    return read.pending;
  }, [getSafeDb, isSampleMode, session, setCache]);
  const testsVisible = activeTab === "tests" || activeTab === "review" || activeTab === "produce" ||
    (activeTab === "schedule" && analysisOpen);
  useEffect(() => {
    const database = getSafeDb();
    if (!testsVisible || !database || !session?.active() || isSampleMode) return;
    let live = true;
    const stop = onSnapshot(getTestsCol(database), { includeMetadataChanges: true }, snapshot => {
      if (!live || !session.active() || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      const rows = snapshot.docs.map(item => ({ ...item.data(), id: item.id } as TestResult));
      testWatchVersion.current += 1;
      setTestsState(rows);
      setCache(CACHE_KEY_TESTS, rows);
      setTestReadError("");
    }, () => {
      if (live && session.active()) setTestReadError("成績を更新できませんでした。通信を確認してください。");
    });
    return () => { live = false; stop(); };
  }, [testsVisible, getSafeDb, session, isSampleMode, setCache]);

  const fetchData = useCallback(
    async (isSilent = false) => {
      const log = scopedDiagnosticRecorder();
      const dbInstance = getSafeDb();
      if (!dbInstance || !auth?.currentUser || isSampleMode) {
        if (!dbInstance && !isSilent)
          console.warn(
            "Firebase未設定のため、データ取得をスキップしサンプルモードで動作します",
          );
        return;
      }

      if (!isSilent) setSyncState("syncing");
      const previousSnapshot = serverTasks.current;

      try {
        recordDiagnostic({ type: "READ_START", source: "study" });
        const taskSnap = await getDocsFromServer(query(getTasksCol(dbInstance)));
        if (!session?.active()) return;
        log({ type: "READ_SUCCESS", source: "study", code: "READ_ALLOWED" });

        const fetchedTasks = taskSnap.docs.filter(d=>!isDeletedTask(d.data())).map((doc) => {
          const data = doc.data();
          return { ...normalizeTask({ ...data, id: doc.id } as Task), pendingSync: false };
        });
        if (!taskSnap.metadata.hasPendingWrites && serverTasks.current === previousSnapshot) {
          const records = new Map(taskSnap.docs.map(d=>[d.id,d.data()]));
          serverTasks.current = records;
          setDeletedTasks(taskSnap.docs.filter(d=>d.data()._deletion?.uid===session.user.uid).map(d=>({id:d.id,label:d.data().unit+' / '+d.data().materialName,operationId:d.data()._deletion.operationId})));
          setSavedTasks({ readFrom: dbInstance, byId: new Map(fetchedTasks.map(task => [task.id, task])) });
          setTasks(prev => mergeTasksFromCloud(prev.filter(t=>!records.get(t.id)?._deletion), fetchedTasks));
        }
        setSyncState("synced");
        if (DEVICE_TEST_ENABLED) {
          setDeviceRestoreState((current) => current.endsWith("cloud synchronized")
            ? current
            : current === "not checked"
              ? "cloud synchronized"
              : `${current} → cloud synchronized`);
        }
        setLastSync(
          new Date().toLocaleTimeString("ja-JP", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
        void loadTests(true).catch(() => {});
      } catch (err) {
        if (!session?.active()) return;
        log({ type: "READ_FAILURE", source: "study", code: normalizeDiagnosticError(err) });
        console.error(err);
        setSyncState("offline");
        const ctTasks = getCache(CACHE_KEY_TASKS);
        if (ctTasks && serverTasks.current === previousSnapshot) {
          setTasks(ctTasks.map(normalizeTask));
          if (DEVICE_TEST_ENABLED) setDeviceRestoreState("cache fallback");
        }
      }
    },
    [isSampleMode, getCache, getSafeDb, loadTests, session],
  );

  useEffect(() => {
    if (user && !isSampleMode) {
      const ctTasks = getCache(CACHE_KEY_TASKS);
      const ctTests = getCache(CACHE_KEY_TESTS);
      if (ctTasks) {
        const restoredTasks = ctTasks.map(normalizeTask);
        setTasks(restoredTasks);
        if (DEVICE_TEST_ENABLED) {
          const restored = restoredTasks.find((task: Task) => task.isRunning) || restoredTasks.find((task: Task) => task.currentDuration > 0);
          setDeviceRestoreState(restored ? "local timer restored" : "local cache restored");
          if (!deviceRestoreLoggedRef.current) {
            deviceRestoreLoggedRef.current = true;
            recordDeviceTestEvent({
              type: "RESTORE",
              taskId: restored?.id,
              sessionId: restored?.sessionId,
              detail: restored ? (restored.isRunning ? "running" : "paused") : `${restoredTasks.length} tasks`,
            });
          }
        }
      } else if (DEVICE_TEST_ENABLED) {
        setDeviceRestoreState("no local cache");
      }
      if (ctTests) setTests(ctTests);
    }
  }, [user, isSampleMode, recordDeviceTestEvent, getCache, setTests]);

  useEffect(() => {
    const dbInstance = getSafeDb();
    if (!dbInstance || !user || isSampleMode) return;
    const log = scopedDiagnosticRecorder();
    let active = true;
    const unsubscribe = onSnapshot(query(getTasksCol(dbInstance)), { includeMetadataChanges: true }, (snapshot) => {
      if (!active || !session?.active()) return;
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
        setEncoreStudySource({ status: "loading", tasks: [] });
        return;
      }
      serverTasks.current = new Map(snapshot.docs.map(d=>[d.id,d.data()]));
      setDeletedTasks(snapshot.docs.filter(d=>d.data()._deletion?.uid===user.uid).map(d=>({id:d.id,label:d.data().unit+' / '+d.data().materialName,operationId:d.data()._deletion.operationId})));
      setEncoreStudySource({ status: "ready", tasks: snapshot.docs.filter(d=>!isDeletedTask(d.data())).map(item => item.data() as EncoreTask) });
      const cloudTasks = snapshot.docs.filter(d=>!isDeletedTask(d.data())).map((item) => ({
        ...normalizeTask({ ...item.data(), id: item.id } as Task), pendingSync: false,
      }));
      const records = serverTasks.current;
      setSyncState("synced");
      setLastSync(new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }));
      if (DEVICE_TEST_ENABLED) {
        setDeviceRestoreState(current => current.endsWith("cloud synchronized") ? current
          : current === "not checked" ? "cloud synchronized" : current + " → cloud synchronized");
      }
      setSavedTasks({ readFrom: dbInstance, byId: new Map(cloudTasks.map(task => [task.id, task])) });
      setTasks((current) => mergeTasksFromCloud(current.filter(t=>!records.get(t.id)?._deletion), cloudTasks));
    }, (error) => {
      if (!active || !session?.active()) return;
      setEncoreStudySource({ status: "error", tasks: [] });
      log({ type: "READ_FAILURE", source: "study", code: normalizeDiagnosticError(error) }); setSyncState("offline");
    });
    return () => { active = false; unsubscribe(); };
  }, [user, isSampleMode, getSafeDb, session]);

  useEffect(() => {
    const loadGame = async () => {
      if (isSampleMode || !auth?.currentUser) return;
      const cached = getCache(CACHE_KEY_GAME);
      if (cached) setGame(cached as ProducerGameState);
      const dbInstance = getSafeDb();
      if (!dbInstance) return;
      try {
        const snapshot = await getDoc(getGameDoc(dbInstance));
        if (snapshot.exists()) setGame(normalizeGameState(snapshot.data() as Partial<ProducerGameState>));
        const gachaSnapshot = await getDoc(getGachaStateDoc(dbInstance));
        if (gachaSnapshot.exists()) setGachaState(normalizeGachaState(gachaSnapshot.data() as Partial<GachaState>));
        const drawsSnapshot = await getDocs(getGachaDrawsCol(dbInstance));
        setGachaHistory(drawsSnapshot.docs.map((draw) => normalizeGachaDraw({ drawId: draw.id, ...draw.data() } as Partial<GachaDraw> & { drawId: string })).sort((a, b) => b.drawnAt - a.drawnAt).slice(0, 20));
        const weeks = await getDocs(getWeeksCol(dbInstance));
        setWeeklyResults(weeks.docs.map((week) => week.data() as WeeklyResult).sort((a, b) => b.startAt - a.startAt));
        const performanceSnap = await getDocs(getPerformancesCol(dbInstance));
        setPerformances(performanceSnap.docs.map((item) => item.data() as Performance).sort((a, b) => b.performedAt - a.performedAt).slice(0, 5));
        const rivalSnap = await getDocs(getRivalBattlesCol(dbInstance));
        setRivalBattles(rivalSnap.docs.map((item) => item.data() as RivalBattleRecord).sort((a, b) => b.playedAt - a.playedAt));
      } catch { setSyncState("offline"); }
    };
    loadGame();
  }, [user, isSampleMode, getCache, getSafeDb]);

  useEffect(() => {
    setCache(CACHE_KEY_GAME, game);
  }, [game, setCache]);

  useEffect(() => {
    if (!isSampleMode && tasks.length > 0) {
      setCache(CACHE_KEY_TASKS, tasks);
      setCache(CACHE_KEY_TESTS, tests);
    }
  }, [tasks, tests, isSampleMode, setCache]);

  useEffect(() => {
    const persistRunningSnapshot = () => {
      setCache(CACHE_KEY_TASKS, tasksRef.current.map(normalizeTask));
    };

    document.addEventListener("visibilitychange", persistRunningSnapshot);
    window.addEventListener("pagehide", persistRunningSnapshot);
    window.addEventListener("beforeunload", persistRunningSnapshot);
    return () => {
      document.removeEventListener("visibilitychange", persistRunningSnapshot);
      window.removeEventListener("pagehide", persistRunningSnapshot);
      window.removeEventListener("beforeunload", persistRunningSnapshot);
    };
  }, [setCache]);

  // ==========================================
  // Cloud Sync Optimizations
  // ==========================================

  const updateLocalTask = useCallback((id: string, updates: Partial<Task>) => {
    tasksRef.current = tasksRef.current.map((task) => task.id === id ? { ...task, ...updates } : task);
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...updates } : t)),
    );
  }, []);

  const sessionFlushRef = useRef<Promise<Map<string, string>> | null>(null);
  const flushStudySessionOperations = useCallback(() => {
    if (sessionFlushRef.current) return sessionFlushRef.current;
    const database = getSafeDb();
    if (!database || !auth?.currentUser || isSampleMode) return Promise.resolve(new Map<string, string>());
    const log = scopedDiagnosticRecorder();
    const work = async () => {
      const results = new Map<string, string>();
      const hadPendingOperations = getPendingSessionOperations().length > 0;
      await drainStudySessionOperations(getPendingSessionOperations,
        (remaining) => {
          remaining.filter(operation => operation.recovery).forEach(retainStudyStop);
          setCache(CACHE_KEY_SESSION_OPERATIONS, remaining.filter(operation => !operation.recovery));
        },
        (operation) => {
          if (operation.kind === "save") retainStudyStop(operation);
          return commitStudySessionOperation(database, getTasksCol(database), operation, () => getSafeDb() === database);
        },
        (operation, result, remaining) => {
          const recovery = studyRecoveryReason(operation, result);
          if (operation.kind === "save" && !recovery) {
            cache.remove(studyStopKey(operation.operationId));
            setRetainedStops(readStudyStops());
            setConfirmedStopIds(current => ({ ...current, [operation.taskId]: operation.operationId }));
          }
          if (operation.kind === "save" || operation.kind === "confirm") log({ type: recovery ? "SAVE_FAILURE" : "SAVE_SUCCESS", source: "study", button: operation.kind === "save" ? "STOP" : undefined, code: recovery ?? "NONE", retry: false });
          results.set(operation.operationId, recovery ?? result.status);
          const pendingIds = new Set(remaining.map((item) => item.taskId));
          setTasks((current) => current.filter((task) => result.status !== "missing" || task.id !== operation.taskId || pendingIds.has(task.id)).map((task) => {
            if (pendingIds.has(task.id)) return task;
            const saved = result.tasks.find((item) => item.id === task.id);
            return saved ? mergeSyncedTask({...task,pendingSync:false},{ ...normalizeTask(saved as Task), pendingSync: false }) : task;
          }));
        },
        (operation) => {
          const stored: Task[] = (getCache(CACHE_KEY_TASKS) || []).map(normalizeTask);
          const matching = [...tasksRef.current, ...stored].filter(task => task.id === operation.taskId && getStudySessionId(task) === operation.sessionId);
          const capturedSeconds = Math.max(0, ...matching.map(task => getElapsedSeconds(task, getStudyStopReview(task, operation.at).endAt)));
          return capturedSeconds ? { ...operation, capturedSeconds } : operation;
        });
      setSyncState("synced");
      if (hadPendingOperations) log({ type: "QUEUE", source: "study", retry: getPendingSessionOperations().length > 0 });
      if (DEVICE_TEST_ENABLED && hadPendingOperations) {
        setLastSync(new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }));
      }
      return results;
    };
    sessionFlushRef.current = work().catch((error) => {
      log({ type: "SAVE_FAILURE", source: "study", code: normalizeDiagnosticError(error), retry: getPendingSessionOperations().length > 0 });
      setSyncState("offline");
      throw error;
    }).finally(() => { sessionFlushRef.current = null; });
    return sessionFlushRef.current;
  }, [cache, isSampleMode, getCache, getPendingSessionOperations, getSafeDb, readStudyStops, retainStudyStop, setCache]);

  const syncTaskToCloud = useCallback(
    async (id: string, cloudUpdates: any, requireConfirmation = false) => {
      if (cloudUpdates.__studyOperation?.kind === "pause") {
        const local = prepareStudySessionOperation(tasksRef.current, cloudUpdates.__studyOperation);
        local.updates.forEach((updates, taskId) => updateLocalTask(taskId, { ...updates, pendingSync: !isSampleMode } as Partial<Task>));
      }
      const dbInstance = getSafeDb();
      if (cloudUpdates.__studyOperation) {
        const operation = cloudUpdates.__studyOperation as StudySessionOperation;
        const currentTask = tasksRef.current.find((task) => task.id === operation.taskId);
        if (isSampleMode) {
          if (operation.kind === "save") {
            const updates = prepareStudySessionOperation(tasksRef.current, operation).updates.get(id);
            if (updates) updateLocalTask(id, { ...updates, pendingSync: false } as Partial<Task>);
          }
          return;
        }
        const eventType: DeviceTestEventType = operation.kind === "save"
          ? "STOP"
          : operation.kind === "pause"
            ? "PAUSE"
            : currentTask && currentTask.currentDuration > 0
              ? "RESUME"
              : "START";
        if (operation.kind !== "observe") recordDeviceTestEvent({
          type: eventType,
          taskId: operation.taskId,
          sessionId: operation.kind === "start" ? operation.operationId : operation.sessionId,
        });
        try {
          const queued = getPendingSessionOperations();
          const tail = queued.at(-1);
          if (operation.kind === "observe" && !operation.visibility && queued.length > 1 && tail?.kind === "observe" && !tail.visibility && tail.taskId === operation.taskId && tail.sessionId === operation.sessionId) queued.pop();
          if (operation.kind === "save") retainStudyStop(operation);
          if (!queued.some((item) => item.operationId === operation.operationId)) {
            try { setCache(CACHE_KEY_SESSION_OPERATIONS, [...queued, operation]); }
            catch { throw new StudySaveError("local-storage-failed"); }
          }
          if (operation.kind === "save" && currentTask && getStudySessionId(currentTask) === operation.sessionId) {
            const paused = prepareStudySessionOperation([currentTask], { ...operation, kind: "pause" }).updates.get(id);
            updateLocalTask(id, { ...paused, pendingSync: true } as Partial<Task>);
          }
          if (operation.kind !== "observe") recordDiagnostic({ type: "QUEUE", source: "study", retry: true });
          if (!dbInstance || !auth?.currentUser) throw new StudySaveError("unauthenticated");
          let results = await flushStudySessionOperations();
          if (getPendingSessionOperations().some((item) => item.operationId === operation.operationId)) results = await flushStudySessionOperations();
          if (requireConfirmation && !["applied", "duplicate"].includes(results.get(operation.operationId) ?? "")) {
            const saved: StudySessionOperation | null = getCache(studyStopKey(operation.operationId));
            throw new StudySaveError(saved?.recovery ?? "study-conflict");
          }
        } catch (error) {
          const saved: StudySessionOperation | null = getCache(studyStopKey(operation.operationId));
          const code = normalizeDiagnosticError(error);
          if (requireConfirmation) throw new StudySaveError(code, saved?.recovery ? "review" : saved?.capturedSeconds ? "retry" : undefined, operation.operationId);
          if (operation.kind === "save" && code === "local-storage-failed") setTaskSafetyError(studySaveMessage(error));
        }
        return;
      }
      if (!dbInstance || !auth?.currentUser || isSampleMode) return;
      if (isLegacyTimerUpdate(cloudUpdates)) { setSyncState("offline"); return; }
      try {
        const { pendingSync, __taskBase, ...safeCloudUpdates } = cloudUpdates;
        const source = serverTasks.current.get(id);
        if (!source) throw Error('最新の課題を取得してから保存してください。');
        const base = __taskBase ?? taskUpdateBase(source, safeCloudUpdates);
        cloudUpdates = {...safeCloudUpdates,__taskBase:base};
        await updateTaskSafely(dbInstance,FAMILY_ID,id,safeCloudUpdates,base,()=>!!session?.active());
        const retainedLegacy = isLegacyTimerUpdate(getPendingTaskUpdates()[id] || {});
        if (!retainedLegacy) clearPendingTaskUpdate(id);
        updateLocalTask(id, { pendingSync: retainedLegacy || getPendingSessionOperations().some((item) => item.taskId === id) });
        setSyncState(retainedLegacy ? "offline" : "synced");
        setLastSync(
          new Date().toLocaleTimeString("ja-JP", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
      } catch (e) {
        queuePendingTaskUpdate(id, cloudUpdates);
        setTaskSafetyError((e as Error).message);
        updateLocalTask(id, { pendingSync: true });
        setSyncState("offline");
      }
    },
    [isSampleMode, updateLocalTask, flushStudySessionOperations, recordDeviceTestEvent, clearPendingTaskUpdate, getCache, getPendingSessionOperations, getPendingTaskUpdates, getSafeDb, queuePendingTaskUpdate, retainStudyStop, setCache, session],
  );

  const flushPendingTaskUpdates = useCallback(async () => {
    const dbInstance = getSafeDb();
    if (!dbInstance || !auth?.currentUser || isSampleMode) return;

    try { await flushStudySessionOperations(); } catch { return; }
    const pending = getPendingTaskUpdates();
    const entries = Object.entries(pending);
    if (entries.length === 0) return;

    setSyncState("syncing");
    try {
      for (const [id, updates] of entries) {
        // v1.81のセッション照合情報がないタイマー更新はblind replayしない。
        if (isLegacyTimerUpdate(updates)) { setSyncState("offline"); continue; }
        const { pendingSync, __taskBase, ...safeCloudUpdates } = updates as any;
        if (!__taskBase) { setTaskSafetyError('古い未同期データは自動上書きしていません。最新の課題を確認して再保存してください。'); setSyncState('offline'); continue; }
        await updateTaskSafely(dbInstance,FAMILY_ID,id,safeCloudUpdates,__taskBase,()=>!!session?.active());
        clearPendingTaskUpdate(id);
        updateLocalTask(id, { pendingSync: getPendingSessionOperations().some((item) => item.taskId === id) });
      }
      setSyncState(Object.values(getPendingTaskUpdates()).some(isLegacyTimerUpdate) ? "offline" : "synced");
      setLastSync(
        new Date().toLocaleTimeString("ja-JP", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      );
    } catch (e) {
      setSyncState("offline");
    }
  }, [isSampleMode, updateLocalTask, flushStudySessionOperations, clearPendingTaskUpdate, getPendingSessionOperations, getPendingTaskUpdates, getSafeDb, session]);

  useEffect(() => {
    const retry = (source: string) => {
      const queued = getRetryQueueCount();
      if (queued > 0 && (source !== "mount" || !retryMountLoggedRef.current)) {
        if (source === "mount") retryMountLoggedRef.current = true;
        recordDeviceTestEvent({ type: "RETRY", detail: `${source}: ${queued} queued` });
      }
      void flushPendingTaskUpdates();
    };
    const retryOnline = () => retry("online");
    const retryFocus = () => retry("focus");
    const retryPageShow = () => retry("pageshow");
    window.addEventListener("online", retryOnline);
    window.addEventListener("focus", retryFocus);
    window.addEventListener("pageshow", retryPageShow);
    retry("mount");
    return () => {
      window.removeEventListener("online", retryOnline);
      window.removeEventListener("focus", retryFocus);
      window.removeEventListener("pageshow", retryPageShow);
    };
  }, [flushPendingTaskUpdates, recordDeviceTestEvent, getRetryQueueCount]);

  useStudyObserver(tasksRef, updateLocalTask, syncTaskToCloud);

  // グローバルタイマー制御：稼働中タイマーは常に最新1件だけに補正する。
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      const currentTasks = tasksRef.current;
      const updatesToSync = getDuplicateTimerUpdates(currentTasks, now);

      if (updatesToSync.length === 0) return;

      setTasks((prev) =>
        prev.map((t) => {
          const hit = updatesToSync.find((u) => u.id === t.id);
          return hit ? { ...t, ...hit.updates, sessionId: getStudySessionId(t) } : t;
        }),
      );

      updatesToSync.forEach(({ id }) => {
        const task = currentTasks.find((item) => item.id === id)!;
        syncTaskToCloud(id, { __studyOperation: createStudySessionOperation(task, "pause", now) });
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [syncTaskToCloud]);

  const saveTestToCloud = async (testResult: TestResult): Promise<string | null> => {
    const database = getSafeDb();
    const identity = testIdentity(testResult);
    const matches = (test: TestResult) => test.id !== testResult.id && testIdentity(test) === identity;
    const original = tests.find(test => test.id === testResult.id);
    const checkDuplicate = !original || testIdentity(original) !== identity;
    const localDuplicate = checkDuplicate ? tests.find(matches) : undefined;
    if (localDuplicate) return localDuplicate.id;
    if (!isSampleMode && !database) throw new Error("Inactive session");

    const { id, subjects, total4, date, name, type } = testResult;
    const fields = {
      date, name, type,
      ...(subjects && Object.keys(subjects).length ? { subjects } : {}),
      ...(total4 && (Object.keys(total4).length > 1 || total4.rank || id) ? { total4 } : {}),
    };
    let saved: TestResult;
    if (isSampleMode) {
      saved = { ...tests.find(test => test.id === id), ...fields, id: id || crypto.randomUUID() };
    } else {
      try {
        // Check legacy IDs too. New registrations also use a transaction on the
        // same name/date key so simultaneous registrations cannot create two rows.
        const cloudTests = checkDuplicate ? await getDocsFromServer(getTestsCol(database!)) : null;
        const duplicate = cloudTests?.docs.map(item => ({ ...item.data(), id: item.id }) as TestResult).find(matches);
        if (getSafeDb() !== database) throw new Error("Inactive session");
        if (duplicate) {
          setTests(current => current.some(test => test.id === duplicate.id) ? current : [duplicate, ...current]);
          return duplicate.id;
        }
        const digest = id ? null : await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity));
        const key = digest ? "test-" + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("") : id;
        const result = await runTransaction(database!, async transaction => {
          let ref = getTestDoc(database!, key);
          let snapshot = await transaction.get(ref);
          if (id && !snapshot.exists()) throw new Error("Test no longer exists");
          // An earlier test may have been renamed while retaining its ID.
          for (let suffix = 1; !id && snapshot.exists(); suffix++) {
            const existing = { ...snapshot.data(), id: snapshot.id } as TestResult;
            if (testIdentity(existing) === identity) return { test: existing, duplicate: true };
            ref = getTestDoc(database!, key + "-" + suffix);
            snapshot = await transaction.get(ref);
          }
          if (getSafeDb() !== database) throw new Error("Inactive session");
          transaction.set(ref, { ...fields, ...(!id ? { id: ref.id } : {}), updatedAt: serverTimestamp() }, { merge: true });
          return { test: { ...snapshot.data(), ...fields, id: ref.id } as TestResult, duplicate: false };
        });
        if (getSafeDb() !== database) throw new Error("Inactive session");
        if (result.duplicate) {
          setTests(current => current.some(test => test.id === result.test.id) ? current : [result.test, ...current]);
          return result.test.id;
        }
        saved = result.test;
        setSyncState("synced");
        setLastSync(new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }));
      } catch (error) {
        setSyncState("offline");
        throw error;
      }
    }
    setTests(current => current.some(test => test.id === saved.id)
      ? current.map(test => test.id === saved.id ? { ...saved, reflection: test.reflection ?? saved.reflection } : test)
      : [saved, ...current]);
    return null;
  };

  const saveReflection = async (id: string, original: TestReflection, draft: TestReflection) => {
    const database = getSafeDb();
    if (!isSampleMode && !database) throw new Error("Inactive session");
    const reflection = isSampleMode
      ? mergeReflection(tests.find(test => test.id === id)?.reflection ?? {}, original, draft)
      : await saveTestReflection(getTestDoc(database!, id), original, draft, () => getSafeDb() === database);
    setTests(current => current.map(test => test.id === id ? { ...test, reflection } : test));
  };

  const deleteTestFromCloud = (id: string) => {
    setConfirmModalData({
      title: "テスト記録の削除",
      message:
        "本当にこのテスト記録を削除しますか？\nこの操作は取り消せません。",
      onConfirm: async () => {
        setTests((prev) => prev.filter((t) => t.id !== id));
        const dbInstance = getSafeDb();
        if (!dbInstance || !auth?.currentUser || isSampleMode) return;
        try {
          const testRef = getTestDoc(dbInstance, id);
          await deleteDoc(testRef);
          setSyncState("synced");
          setLastSync(
            new Date().toLocaleTimeString("ja-JP", {
              hour: "2-digit",
              minute: "2-digit",
            }),
          );
        } catch (e) {
          setSyncState("offline");
        }
      },
    });
  };

  // ==========================================

  const cycleStatus = (task: Task) => {
    const tutor = learningSchedule.plan?.items.find(item => item.taskId === task.id)?.tutor;
    if (task.status === "in_progress" && (task.planning?.tutorProgress || tutor && !tutor.wbs?.calculation) && tutorWorkflow(task).phases.length) {
      setDetailTaskId(task.id);
      return;
    }
    const now = Date.now();
    const next =
      task.status === "not_started"
        ? "in_progress"
        : task.status === "in_progress"
          ? "completed"
          : "not_started";
    const updates = { status: next, lastUpdatedAt: now, pendingSync: true };
    updateLocalTask(task.id, updates as Partial<Task>);
    syncTaskToCloud(task.id, { status: next, lastUpdatedAt: now });
  };

  const saveTutor: TutorSave = async (task, action) => {
    const latest = tasksRef.current.find(item => item.id === task.id);
    if (!planningActive() || !latest || latest.status === "completed") throw Error("課題を開き直してください。");
    if (latest.pendingSync && !isSampleMode) throw Error("学習記録の同期が完了してから、工程を記録してください。");
    if (latest.isRunning || latest.currentDuration > 0) throw Error("タイマーの学習記録を先に保存してください。");
    const at = Date.now();
    const next = recordTutorAction(latest, planOf(latest), action, at);
    if (!isSampleMode) {
      const database = getSafeDb();
      if (!database) throw Error("通信を確認して、もう一度記録してください。");
      await saveTaskPlan(database, FAMILY_ID, latest.id, next.revision, next, planningActive, false, undefined, { action, at });
    }
    if (planningActive() && (tasksRef.current.find(item => item.id === task.id)?.planning?.revision ?? 0) <= next.revision) {
      updateLocalTask(task.id, { planning: { ...next, revision: next.revision + 1 } });
    }
  };

  const closeTaskDetail = () => {
    setRecommendedTaskId(null);
    setDetailTaskId(null);
  };

  const saveHistoryRecord = async (task: Task, keepDetail = false) => {
    const latest = tasksRef.current.find((item) => item.id === task.id);
    const snapshot = latest && getStudySessionId(latest) === getStudySessionId(task) ? latest : task;
    const current = { ...snapshot, sessionReviewFlags: Array.from(new Set([...(snapshot.sessionReviewFlags ?? []), ...(task.sessionReviewFlags ?? [])])) };
    const queued = getPendingSessionOperations().find((item) => item.kind === "save" && item.taskId === task.id && item.sessionId === getStudySessionId(current));
    const exercisePending = task.id === detailTaskId && detailTutorPhase === "exercise";
    const operation = queued ?? createStudySessionOperation(exercisePending ? { ...current, timerGraded: false } : current, "save");
    if (!queued || operation.capturedSeconds === undefined) {
      const captured = Math.max(operation.capturedSeconds ?? 0, getElapsedSeconds(task, getStudyStopReview(task, operation.at).endAt));
      if (captured > 0 || !queued) operation.capturedSeconds = captured;
    }
    // STOPとhistory追加を分割しない。クラウド上の最新historyに一度だけ追加する。
    if (operation.capturedSeconds === 0) throw new StudySaveError("study-conflict");
    await syncTaskToCloud(task.id, { __studyOperation: operation }, true);
    if (!keepDetail) closeTaskDetail();
  };

  const recoverStudyStop = async (operationId: string) => {
    if (recoverStopInFlight.current) return;
    const operation = readStudyStops().find(stop => stop.operationId === operationId && stop.recovery);
    const database = getSafeDb();
    if (!operation || !operation.capturedSeconds || !database) return;
    recoverStopInFlight.current = true;
    setRecoveringStop(true);
    setRecoveryNotice("");
    try {
      const result = await commitStudySessionOperation(database, getTasksCol(database), operation, () => getSafeDb() === database);
      if (getSafeDb() !== database) return;
      const reason = studyRecoveryReason(operation, result);
      if (reason) throw new StudySaveError(reason, "review");
      cache.remove(studyStopKey(operation.operationId));
      setRetainedStops(readStudyStops());
      setRecoveryNotice(result.status === "duplicate" ? "同じ計測の保存を学習履歴で確認しました。" : "元の計測を学習履歴に保存しました。");
    } catch (error) {
      if (getSafeDb() === database) setRecoveryNotice(studySaveMessage(error));
    } finally {
      recoverStopInFlight.current = false;
      setRecoveringStop(false);
    }
  };

  const allStudyEntries = useMemo(
    () => tasks.flatMap((task) => task.history.filter((entry) => entry.reviewStatus !== "pending").map((entry) => ({ ...entry, taskId: task.id, id: entry.id || `${task.id}-${entry.endAt || entry.date}` }))),
    [tasks],
  );
  const pendingReviews = useMemo(() => tasks.flatMap((task) => task.history.filter((entry) => entry.reviewStatus === "pending").map((entry) => ({ taskId: task.id, subject: SUBJECT_CONFIG[task.subject].label, title: task.title, entry }))), [tasks]);
  const hasPendingReview = pendingReviews.length > 0;
  useEffect(() => { if (hasPendingReview) recordDiagnostic({ type: "REVIEW_PENDING", source: "study", state: "review_pending" }); }, [hasPendingReview]);
  const confirmStudyTime = async (taskId: string, sessionId: string, seconds: number) => {
    const log = scopedDiagnosticRecorder();
    recordDiagnostic({ type: "HANDLER", source: "study", button: "SAVE", state: "review_pending" });
    log({ type: "SAVE_START", source: "study", state: "saving" });
    try {
      const operation: StudySessionOperation = { operationId: crypto.randomUUID(), kind: "confirm", taskId, sessionId, at: Date.now(), confirmedDurationSeconds: seconds };
      const task = tasksRef.current.find((item) => item.id === taskId);
      if (!task) throw new Error("記録が見つかりません。");
      if (isSampleMode) {
        const result = prepareStudySessionOperation([task], operation);
        const updates = result.updates.get(taskId);
        if (updates) updateLocalTask(taskId, updates as Partial<Task>);
        log({ type: "SAVE_SUCCESS", source: "study", state: "saved" });
        return;
      }
      if (!db || !auth?.currentUser) throw new Error("接続を確認してね。");
      await flushStudySessionOperations();
      const result = await commitStudySessionOperation(db, getTasksCol(db), operation);
      if (result.status === "conflict" || result.status === "missing") throw new Error("記録を確認してね。");
      const saved = result.tasks.find((item) => item.id === taskId);
      const confirmed = saved?.history.find((entry) => entry.id === sessionId);
      const latestLocal = tasksRef.current.find((item) => item.id === taskId);
      if (confirmed && latestLocal) updateLocalTask(taskId, { history: latestLocal.history.map((entry) => entry.id === sessionId ? { ...entry, ...confirmed } : entry) });
      recordDeviceTestEvent({ type: "REVIEW_CONFIRMED", taskId, sessionId, detail: `${confirmed?.duration ?? seconds}s` });
      log({ type: "SAVE_SUCCESS", source: "study", state: "saved" });
    } catch (error) { log({ type: "SAVE_FAILURE", source: "study", code: normalizeDiagnosticError(error), state: "retryable", retry: true }); throw error; }
  };
  const currentBoostPercent = useMemo(() => boostForTests(tests), [tests]);

  const claimStudyRewards = async () => {
    const entries = allStudyEntries.filter((entry) => !game.claimedSessionIds.includes(entry.id));
    if (entries.length === 0) return;
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) {
      setGame((current) => claimRewards(current, entries, currentBoostPercent));
      return;
    }
    const dbInstance = getSafeDb()!;
    try {
      const confirmedBoost = boostForTests(await loadTests(true));
      const result = await runTransaction(dbInstance, async (transaction) => {
        const gameRef = getGameDoc(dbInstance);
        const gameSnapshot = await transaction.get(gameRef);
        const current = gameSnapshot.exists() ? gameSnapshot.data() as ProducerGameState : createInitialGameState();
        const ledgerSnapshots = await Promise.all(entries.map((entry) => transaction.get(getRewardLedgerDoc(dbInstance, entry.id))));
        const sourceSnapshots = await Promise.all([...new Set(entries.map((entry) => entry.taskId))].map((id) => transaction.get(getTaskDoc(dbInstance, id))));
        const persistedEntries = sourceSnapshots.flatMap((snapshot) => ((snapshot.data()?.history ?? []) as Task["history"]).map((entry) => ({ ...entry, id: entry.id || `${snapshot.id}-${toMillis(entry.endAt) || entry.date}` })));
        const unclaimed = entries.filter((entry, index) => !ledgerSnapshots[index].exists() && persistedEntries.some((saved) => saved.id === entry.id && saved.reviewStatus !== "pending" && saved.duration === entry.duration && saved.creditedDuration === entry.creditedDuration));
        const basePoints = unclaimed.reduce((total, entry) => total + getSessionActivityPoints(entry), 0);
        const boosted = calculateBoostedPoints(basePoints, confirmedBoost, current.boostRemainder || 0);
        for (const [index, entry] of unclaimed.entries()) {
          const ledgerRef = getRewardLedgerDoc(dbInstance, entry.id);
          const entryBase = getSessionActivityPoints(entry);
          transaction.set(ledgerRef, { sessionId: entry.id, creditedDuration: entry.creditedDuration ?? entry.duration, basePoints: entryBase, boostPercent: confirmedBoost, boostType: confirmedBoost ? "test" : null, bonusPoints: index === 0 ? boosted.bonusPoints : 0, totalPoints: entryBase + (index === 0 ? boosted.bonusPoints : 0), createdAt: Date.now() });
        }
        const next = claimRewards({ ...current, claimedSessionIds: current.claimedSessionIds || [], boostRemainder: current.boostRemainder || 0 }, unclaimed, confirmedBoost);
        transaction.set(gameRef, next);
        return next;
      });
      setGame(result);
    } catch (error) { console.error("reward claim failed", error); setSyncState("offline"); }
  };

  const finalizePreviousWeek = useCallback(async () => {
    const dates = getUnfinalizedWeeks(weeklyResults.map((result) => result.weekId));
    if (dates.length === 0) return;
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) {
      let nextGame = game;
      const finalized: WeeklyResult[] = [];
      for (const date of dates) {
        if (hasPendingStudyReviewForWeek(tasksRef.current.flatMap((task) => task.history), date)) break;
        const result = createWeeklyResult(nextGame, allStudyEntries, date);
        nextGame = { ...nextGame, fans: result.fanAfter };
        const reward = calculateWeeklyGachaReward(result.achievementRate, result.endAt);
        if (reward) setGachaState((current) => grantWeeklyGachaReward(current, reward));
        finalized.push(result);
      }
      setGame(nextGame);
      setWeeklyResults((current) => mergeWeeklyResults(current, finalized));
      return;
    }
    const dbInstance = getSafeDb()!;
    try {
      const finalized: WeeklyResult[] = [];
      await flushStudySessionOperations();
      const taskRefs = (await getDocsFromServer(getTasksCol(dbInstance))).docs.map((item) => item.ref);
      for (const date of dates) {
        const weekId = createWeeklyResult(game, allStudyEntries, date).weekId;
        const result = await runTransaction(dbInstance, async (transaction) => {
          const weekRef = getWeekDoc(dbInstance, weekId); const existing = await transaction.get(weekRef);
          if (existing.exists()) return existing.data() as WeeklyResult;
          const gameRef = getGameDoc(dbInstance); const gameSnapshot = await transaction.get(gameRef);
          const current = gameSnapshot.exists() ? gameSnapshot.data() as ProducerGameState : createInitialGameState();
          const taskSnapshots = await Promise.all(taskRefs.map((ref) => transaction.get(ref)));
          const weekBounds = createWeeklyResult(current, [], date);
          if (taskSnapshots.some((snapshot) => {
            const task = normalizeTask({ ...snapshot.data(), id: snapshot.id } as Task);
            const deadline = getIdleDeadline(task);
            return task.isRunning && deadline <= Date.now() && deadline >= weekBounds.startAt && deadline <= weekBounds.endAt;
          })) return null;
          const history = taskSnapshots.flatMap((snapshot) => (snapshot.data()?.history ?? []) as Task["history"]);
          if (hasPendingStudyReviewForWeek(history, date)) return null;
          const persistedEntries = history.filter((entry) => entry.reviewStatus !== "pending");
          const week = createWeeklyResult(current, persistedEntries, date);
          const reward = calculateWeeklyGachaReward(week.achievementRate, week.endAt); const gachaWeekRef = getGachaWeekDoc(dbInstance, week.weekId); const gachaRef = getGachaStateDoc(dbInstance); const [gachaWeekSnapshot, gachaSnapshot] = await Promise.all([transaction.get(gachaWeekRef), transaction.get(gachaRef)]);
          transaction.set(weekRef, week); transaction.set(gameRef, { ...current, fans: week.fanAfter });
          if (week.endAt >= GACHA_FEATURE_START_DATE && !gachaWeekSnapshot.exists()) { const gacha = grantWeeklyGachaReward(normalizeGachaState(gachaSnapshot.exists() ? gachaSnapshot.data() as Partial<GachaState> : undefined), reward); const gachaWeek: GachaWeek = { weekId: week.weekId, targetMinutes: week.targetMinutes, creditedMinutes: week.actualMinutes, achievementRate: week.achievementRate, reward, grantedAt: Date.now() }; transaction.set(gachaWeekRef, gachaWeek); transaction.set(gachaRef, gacha); }
          return week;
        });
        if (!result) break;
        finalized.push(result);
      }
      if (!finalized.length) return;
      const latest = finalized[finalized.length - 1];
      setGame((current) => ({ ...current, fans: latest.fanAfter }));
      setWeeklyResults((current) => mergeWeeklyResults(current, finalized));
      const gachaSnapshot = await getDoc(getGachaStateDoc(dbInstance));
      if (gachaSnapshot.exists()) setGachaState(normalizeGachaState(gachaSnapshot.data() as Partial<GachaState>));
    } catch { setSyncState("offline"); }
  }, [allStudyEntries, game, isSampleMode, weeklyResults, flushStudySessionOperations, getSafeDb]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return finalizePreviousWeek(); });
    return () => { cancelled = true; };
  }, [finalizePreviousWeek]);

  const runLesson = async (memberId: string) => {
    const focus = memberId === "science" ? "dance" : memberId === "japanese" ? "lyrics" : memberId === "social" || memberId === "yuna" ? "character" : "vocal";
    const next = lessonMember(game, memberId, focus);
    if (next === game) return;
    setGame(next);
    const dbInstance = getSafeDb();
    if (!isSampleMode && dbInstance && auth?.currentUser) {
      try { await setDoc(getGameDoc(dbInstance), next); } catch { setSyncState("offline"); }
    }
  };

  const joinMember = async () => {
    const hasFirstLive = performances.length > 0;
    const next = canRecruitThirdMember(game, hasFirstLive) ? recruitThirdMember(game, hasFirstLive) : joinNextMember(game);
    if (next === game) return;
    setGame(next);
    const dbInstance = getSafeDb();
    if (!isSampleMode && dbInstance && auth?.currentUser) {
      try { await setDoc(getGameDoc(dbInstance), next); } catch { setSyncState("offline"); }
    }
  };

  const recruitYunaMember = async () => {
    if (!getYunaRecruitmentStatus(game).canRecruit) return;
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) {
      setGame(recruitYuna(game));
      return;
    }
    const dbInstance = getSafeDb()!;
    try {
      const next = await runTransaction(dbInstance, async (transaction) => {
        const ref = getGameDoc(dbInstance);
        const snapshot = await transaction.get(ref);
        const current = snapshot.exists() ? normalizeGameState(snapshot.data() as Partial<ProducerGameState>) : createInitialGameState();
        const updated = recruitYuna(current);
        if (updated === current) throw new Error("YUNA_NOT_AVAILABLE");
        transaction.set(ref, updated);
        return updated;
      });
      setGame(next);
    } catch { setSyncState("offline"); }
  };

  const changeLeader = async (memberId: string) => {
    const next = setLeader(game, memberId);
    if (next === game) return;
    setGame(next);
    const dbInstance = getSafeDb();
    if (!isSampleMode && dbInstance && auth?.currentUser) {
      try { await updateDoc(getGameDoc(dbInstance), { leaderMemberId: memberId }); } catch { setSyncState("offline"); }
    }
  };

  const changeFormation = async (memberIds: string[]) => {
    const formation = normalizeFormation(game, memberIds, game.leaderMemberId);
    if (formation.activeMemberIds.length !== memberIds.length || (game.members.filter((member) => member.joined).length >= 4 && formation.activeMemberIds.length !== 4)) return;
    setGame((current) => ({ ...current, ...formation }));
    const dbInstance = getSafeDb();
    if (!isSampleMode && dbInstance && auth?.currentUser) {
      try { await updateDoc(getGameDoc(dbInstance), formation); } catch { setSyncState("offline"); }
    }
  };

  const drawGacha = async (ticketType: GachaTicketType) => {
    const random = new Uint32Array(3); crypto.getRandomValues(random); const rolls: GachaRandomRolls = { rarityRoll: random[0] / 2 ** 32, categoryRoll: random[1] / 2 ** 32, poolRoll: random[2] / 2 ** 32 }; const drawId = `gacha-${crypto.randomUUID?.() || Date.now()}`;
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) { const result = resolveGachaDraw(game, gachaState, drawId, ticketType, rolls); if (!result) return; setGame(result.game); setGachaState(result.gacha); setLastGachaDraw(result.draw); setGachaHistory((current) => [result.draw, ...current.filter((draw) => draw.drawId !== result.draw.drawId)]); return; }
    const dbInstance = getSafeDb()!;
    try {
      const result = await runTransaction(dbInstance, async (transaction) => {
        const drawRef = getGachaDrawDoc(dbInstance, drawId); const stateRef = getGachaStateDoc(dbInstance); const gameRef = getGameDoc(dbInstance); const [existing, stateSnapshot, gameSnapshot] = await Promise.all([transaction.get(drawRef), transaction.get(stateRef), transaction.get(gameRef)]);
        if (existing.exists()) return { draw: existing.data() as GachaDraw, game: null, gacha: null };
        const currentGame = gameSnapshot.exists() ? normalizeGameState(gameSnapshot.data() as Partial<ProducerGameState>) : createInitialGameState(); const currentGacha = normalizeGachaState(stateSnapshot.exists() ? stateSnapshot.data() as Partial<GachaState> : undefined); const resolved = resolveGachaDraw(currentGame, currentGacha, drawId, ticketType, rolls); if (!resolved) throw new Error("NO_TICKET");
        transaction.set(drawRef, resolved.draw); transaction.set(stateRef, resolved.gacha); if (resolved.game !== currentGame) transaction.set(gameRef, resolved.game); return resolved;
      });
      setLastGachaDraw(result.draw); setGachaHistory((current) => [result.draw, ...current.filter((draw) => draw.drawId !== result.draw.drawId)]); if (result.game) setGame(result.game); if (result.gacha) setGachaState(result.gacha);
    } catch { setSyncState("offline"); }
  };

  const useTrainingItem = async (itemId: string, memberId: string) => {
    const itemUseId = `item-${crypto.randomUUID?.() || Date.now()}`;
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) { const result = applyTrainingItem(game, gachaState, itemId, memberId, itemUseId); if (!result) return; setGame(result.game); setGachaState(result.gacha); return; }
    const dbInstance = getSafeDb()!;
    try { const result = await runTransaction(dbInstance, async (transaction) => { const stateRef = getGachaStateDoc(dbInstance); const gameRef = getGameDoc(dbInstance); const [stateSnapshot, gameSnapshot] = await Promise.all([transaction.get(stateRef), transaction.get(gameRef)]); const currentGame = gameSnapshot.exists() ? normalizeGameState(gameSnapshot.data() as Partial<ProducerGameState>) : createInitialGameState(); const currentGacha = normalizeGachaState(stateSnapshot.exists() ? stateSnapshot.data() as Partial<GachaState> : undefined); const applied = applyTrainingItem(currentGame, currentGacha, itemId, memberId, itemUseId); if (!applied) throw new Error("ITEM_NOT_AVAILABLE"); transaction.set(stateRef, applied.gacha); transaction.set(gameRef, applied.game); return applied; }); setGame(result.game); setGachaState(result.gacha); } catch { setSyncState("offline"); }
  };

  const exchangeGachaFragments = async (exchangeItemId: string, selectedStat?: IdolAbility) => {
    const requestExchangeId = `exchange-${crypto.randomUUID?.() || Date.now()}`;
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) { const result = exchangeStarFragments(gachaState, exchangeItemId, requestExchangeId, selectedStat); if (result) setGachaState(result.gacha); return; }
    const dbInstance = getSafeDb()!;
    try {
      const result = await runTransaction(dbInstance, async (transaction) => {
        const exchangeRef = getGachaExchangeDoc(dbInstance, requestExchangeId); const stateRef = getGachaStateDoc(dbInstance); const [existing, stateSnapshot] = await Promise.all([transaction.get(exchangeRef), transaction.get(stateRef)]);
        const current = normalizeGachaState(stateSnapshot.exists() ? stateSnapshot.data() as Partial<GachaState> : undefined); const exchanged = exchangeStarFragments(current, exchangeItemId, requestExchangeId, selectedStat, Date.now(), existing.exists() ? existing.data() as never : undefined); if (!exchanged) throw new Error("NOT_ENOUGH_FRAGMENTS");
        if (existing.exists()) return exchanged;
        transaction.set(exchangeRef, exchanged.exchange); transaction.set(stateRef, exchanged.gacha); return exchanged;
      });
      if (result.gacha) setGachaState(result.gacha);
    } catch { setSyncState("offline"); }
  };

  const createSongFor = async (songId: string) => {
    const next = createSong(game, songId, Date.now(), performances);
    if (next === game) return;
    setGame(next);
    const dbInstance = getSafeDb();
    if (!isSampleMode && dbInstance && auth?.currentUser) {
      try { await setDoc(getGameDoc(dbInstance), next); } catch { setSyncState("offline"); }
    }
  };

  const performFirstLive = async (songId: string) => {
    const selectedSong = game.songs.find((item) => item.id === songId);
    if (!selectedSong || !canPerformLive(game, selectedSong)) return;
    const performanceId = `performance-${crypto.randomUUID?.() || Date.now()}`;
    const createResult = (current: ProducerGameState): { next: ProducerGameState; performance: Performance } => {
      const song = current.songs.find((item) => item.id === songId); const venue = getCurrentVenue(current, performances);
      if (!song) throw new Error("SONG_NOT_AVAILABLE");
      if (!canPerformLive(current, song, venue.id)) throw new Error("LIVE_NOT_AVAILABLE");
      const audience = calculateAudience(current, song, venue.id); const rating = getLiveRating(calculateAudience(current, song, venue.id));
      const leaderBonus = applyLeaderSkillToLiveFanGain(current, calculateFanGain(audience, rating, song));
      const performance: Performance = { performanceId, songId: song.id, venueId: venue.id, performedAt: Date.now(), audience, capacity: venue.capacity, rating, fanGain: leaderBonus.finalFanGain, fanBefore: current.fans, fanAfter: current.fans + leaderBonus.finalFanGain, version: APP_VERSION, formation: getFormationSnapshot(current), leaderBonus: leaderBonus.skillId ? leaderBonus : null };
      const next = { ...current, activityPoints: current.activityPoints - getLiveCost(venue.id), fans: current.fans + leaderBonus.finalFanGain, milestones: { ...current.milestones, miniLiveHouseSoldOut: current.milestones?.miniLiveHouseSoldOut || isVenueSoldOut(performance), regionalHallSoldOut: current.milestones?.regionalHallSoldOut || isRegionalHallSoldOut(performance), cityHallSoldOut: current.milestones?.cityHallSoldOut || (performance.venueId === "city-hall" && performance.audience === 800) }, songs: current.songs.map((item) => item.id === song.id ? { ...item, performanceCount: item.performanceCount + 1 } : item) };
      return { next, performance };
    };
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) { const result = createResult(game); setGame(result.next); setPerformances((current) => [result.performance, ...current].slice(0, 5)); return; }
    const dbInstance = getSafeDb()!;
    try { const result = await runTransaction(dbInstance, async (transaction) => { const performanceRef = getPerformanceDoc(dbInstance, performanceId); const existing = await transaction.get(performanceRef); if (existing.exists()) return null; const gameRef = getGameDoc(dbInstance); const gameSnap = await transaction.get(gameRef); const current = gameSnap.exists() ? normalizeGameState(gameSnap.data() as Partial<ProducerGameState>) : createInitialGameState(); const prepared = createResult(current); transaction.set(performanceRef, prepared.performance); transaction.set(gameRef, prepared.next); return prepared; }); if (result) { setGame(result.next); setPerformances((current) => [result.performance, ...current].slice(0, 5)); } } catch { setSyncState("offline"); }
  };

  const performTour = async (tourStopId: TourStopId, songId: string): Promise<TourPerformanceResult | null> => {
    const performanceId = `tour-performance-${crypto.randomUUID?.() || Date.now()}`;
    const performedAt = Date.now();
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) {
      const prepared = prepareTourPerformance(game, performanceId, tourStopId, songId, performedAt);
      if (!prepared) return null;
      const result = { ...prepared, alreadyApplied: false };
      setGame(result.game);
      setPerformances((current) => [result.performance, ...current.filter((performance) => performance.performanceId !== result.performance.performanceId)].slice(0, 5));
      return result;
    }
    const dbInstance = getSafeDb()!;
    try {
      const result = await commitTourPerformance({ database: dbInstance, root: FIRESTORE_ROOT, performanceId, tourStopId, songId, performedAt });
      if (!result) return null;
      setGame(result.game);
      setPerformances((current) => [result.performance, ...current.filter((performance) => performance.performanceId !== result.performance.performanceId)].slice(0, 5));
      setSyncState("synced");
      return result;
    } catch (error) {
      console.error("tour performance failed", error);
      setSyncState("offline");
      throw error;
    }
  };

  const performMajorDebut = async (songId: string): Promise<MajorDebutResult | null> => {
    const performanceId = `major-debut-performance-${crypto.randomUUID?.() || Date.now()}`;
    const performedAt = Date.now();
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) {
      const prepared = prepareMajorDebutPerformance(game, performanceId, songId, performedAt);
      if (!prepared) return null;
      const result = { ...prepared, alreadyApplied: false };
      setGame(result.game);
      setPerformances((current) => [result.performance, ...current.filter((performance) => performance.performanceId !== result.performance.performanceId)].slice(0, 5));
      return result;
    }
    const dbInstance = getSafeDb()!;
    try {
      const result = await commitMajorDebutPerformance({ database: dbInstance, root: FIRESTORE_ROOT, performanceId, songId, performedAt });
      if (!result) return null;
      setGame(result.game);
      setPerformances((current) => [result.performance, ...current.filter((performance) => performance.performanceId !== result.performance.performanceId)].slice(0, 5));
      setSyncState("synced");
      return result;
    } catch (error) {
      console.error("major debut performance failed", error);
      setSyncState("offline");
      throw error;
    }
  };
  const performArena = async (liveId: ArenaLiveId, songId: string): Promise<ArenaResult | null> => {
    const performanceId = `arena-performance-${crypto.randomUUID?.() || Date.now()}`;
    const performedAt = Date.now();
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) {
      const prepared = prepareArenaPerformance(game, performanceId, songId, performedAt, liveId);
      if (!prepared) return null;
      const result = { ...prepared, alreadyApplied: false };
      setGame(result.game);
      setPerformances((current) => [result.performance, ...current.filter((performance) => performance.performanceId !== result.performance.performanceId)].slice(0, 5));
      return result;
    }
    const dbInstance = getSafeDb()!;
    try {
      const result = await commitArenaPerformance({ database: dbInstance, root: FIRESTORE_ROOT, performanceId, songId, performedAt, liveId });
      if (!result) return null;
      setGame(result.game);
      setPerformances((current) => [result.performance, ...current.filter((performance) => performance.performanceId !== result.performance.performanceId)].slice(0, 5));
      setSyncState("synced");
      return result;
    } catch (error) {
      console.error("arena performance failed", error);
      setSyncState("offline");
      throw error;
    }
  };

  const performTokyoDome = async (songId: string): Promise<TokyoDomeResult | null> => {
    const performanceId = `tokyo-dome-performance-${crypto.randomUUID?.() || Date.now()}`;
    const performedAt = Date.now();
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) {
      const prepared = prepareTokyoDomePerformance(game, performanceId, songId, performedAt);
      if (!prepared) return null;
      const result = { ...prepared, alreadyApplied: false };
      setGame(result.game);
      setPerformances((current) => [result.performance, ...current.filter((performance) => performance.performanceId !== result.performance.performanceId)].slice(0, 5));
      return result;
    }
    const dbInstance = getSafeDb()!;
    try {
      const result = await commitTokyoDomePerformance({ database: dbInstance, root: FIRESTORE_ROOT, performanceId, songId, performedAt });
      if (!result) return null;
      setGame(result.game);
      setPerformances((current) => [result.performance, ...current.filter((performance) => performance.performanceId !== result.performance.performanceId)].slice(0, 5));
      setSyncState("synced");
      return result;
    } catch (error) {
      console.error("tokyo dome performance failed", error);
      setSyncState("offline");
      throw error;
    }
  };

  const startSparkleBattle = async (songId: string, stage = 1) => {
    const isNova = stage >= 3; const novaStage = stage - 3; const song = game.songs.find((item) => item.id === songId); const canStart = stage === 4 ? canStartNovaStage2(game) : isNova ? canStartNovaStage1(game, performances) : stage === 2 ? canStartSparkleStage2(game, performances) : canStartRivalBattle(game, performances); if (!song || song.status !== "completed" || !canStart) return;
    const stageConfig = isNova ? NOVA_STAGES[novaStage] : SPARKLE_STAGES[stage - 1]; const battleId = stageConfig.battleId;
    const createResult = (current: ProducerGameState): { next: ProducerGameState; record: RivalBattleRecord } => {
      const currentSong = current.songs.find((item) => item.id === songId); const allowed = stage === 4 ? canStartNovaStage2(current) : isNova ? canStartNovaStage1(current, performances) : stage === 2 ? canStartSparkleStage2(current, performances) : canStartRivalBattle(current, performances); if (!currentSong || currentSong.status !== "completed" || !allowed) throw new Error("BATTLE_NOT_AVAILABLE");
      const basePlayer = calculateBattleStats(current, currentSong); const leaderPlayer = applyLeaderSkillToBattleStats(current, basePlayer); const player = stage === 1 ? leaderPlayer : applySongAffinityToBattleStats(leaderPlayer, currentSong); const outcome = calculateRivalBattleResult(player, stage, isNova ? stageConfig.stats : undefined); const alreadyClaimed = current.claimedRivalBattleIds?.includes(battleId) ?? false; const alreadyWon = current.wonRivalBattleIds?.includes(battleId) ?? false; const reward = getRivalBattleRewards(outcome.overallResult, alreadyWon, alreadyClaimed, stage, isNova ? "nova" : "sparkle");
      const record: RivalBattleRecord = { battleId, attemptId: `attempt-${crypto.randomUUID?.() || Date.now()}`, rivalId: isNova ? "nova" : "sparkle", stage: isNova ? novaStage + 1 : stage, playedAt: Date.now(), songId, selectedSongId: songId, categoryResults: outcome.categoryResults, overallResult: outcome.overallResult, fanGain: reward.fans, bonusPoints: reward.points, version: APP_VERSION, formation: getFormationSnapshot(current), baseCategoryStats: basePlayer, finalCategoryStats: player, rivalStats: stageConfig.stats, categoryScores: Object.fromEntries(Object.entries(player).map(([category, score]) => [category, { playerScore: score, rivalScore: stageConfig.stats[category as keyof typeof player], leaderBonusApplied: score - basePlayer[category as keyof typeof basePlayer] }])) };
      const won = outcome.overallResult === "PERFECT WIN" || outcome.overallResult === "WIN";
      return { record, next: { ...current, fans: current.fans + reward.fans, activityPoints: current.activityPoints + reward.points, rivalEventsCompleted: current.rivalEventsCompleted + reward.event, claimedRivalBattleIds: alreadyClaimed ? current.claimedRivalBattleIds : [...(current.claimedRivalBattleIds ?? []), battleId], wonRivalBattleIds: won && !current.wonRivalBattleIds?.includes(battleId) ? [...(current.wonRivalBattleIds ?? []), battleId] : current.wonRivalBattleIds } };
    };
    if (isSampleMode || !auth?.currentUser || !getSafeDb()) { const result = createResult(game); setGame(result.next); setRivalBattles((current) => [result.record, ...current.filter((item) => item.battleId !== battleId)]); return; }
    const dbInstance = getSafeDb()!;
    try { const result = await runTransaction(dbInstance, async (transaction) => { const gameRef = getGameDoc(dbInstance); const snapshot = await transaction.get(gameRef); const current = snapshot.exists() ? normalizeGameState(snapshot.data() as Partial<ProducerGameState>) : createInitialGameState(); const prepared = createResult(current); transaction.set(getRivalBattleDoc(dbInstance, `${battleId}-${prepared.record.playedAt}`), prepared.record); transaction.set(gameRef, prepared.next); return prepared; }); setGame(result.next); setRivalBattles((current) => [result.record, ...current]); } catch { setSyncState("offline"); }
  };

  // タイマー排他制御：指定したタスク以外の稼働中タスクをすべてストップさせる
  const pauseAllOtherTasks = useCallback(
    async (currentTaskId: string) => {
      const now = Date.now();
      const tasksToPause = tasksRef.current.filter((t) => t.isRunning && t.id !== currentTaskId);
      const pausedUpdates = new Map(tasksToPause.map((t) => [t.id, { ...getPausedTaskUpdates(t, now), sessionId: getStudySessionId(t) }]));
      setTasks((prev) => prev.map((t) => {
        const updates = pausedUpdates.get(t.id);
        return updates ? { ...t, ...updates } : t;
      }));

      // START transactionがクラウド上の停止対象を確定してまとめて更新する。

    },
    [isSampleMode],
  );

  const addUnitWithPresets = async (unitNumber: number, registrationId: string) => {
    const unitName = `第${unitNumber}回`;
    const newTasks: Task[] = [];
    (Object.keys(SUBJECT_CONFIG) as Subject[]).forEach((subject) => {
      CURRICULUM_PRESETS[subject as Subject].forEach((preset) => {
        preset.items.forEach(item => {
          newTasks.push({
            id: registrationId + "-" + newTasks.length,
            unit: unitName,
            subject: subject as Subject,
            category: preset.category,
            title: item,
            materialName: `${preset.category} - ${item}`,
            status: "not_started",
            currentDuration: 0,
            sessionStartTime: null,
            isRunning: false,
            lastUpdatedAt: Date.now(),
            currentMemo: "",
            history: [],
            createdAt: new Date().toISOString(),
          });
        });
      });
    });

    const dbInstance = getSafeDb();
    if (isSampleMode && tasksRef.current.some(task => task.unit === unitName)) throw Error('この回は登録済みです。');
    if (!isSampleMode && (!dbInstance || !session?.active())) throw Error('接続を確認してください。');
    const saved = isSampleMode ? newTasks : await createTasksSafely(dbInstance!, FAMILY_ID, newTasks,
      () => !!session?.active(), { exclusiveUnit: unitName, retry: true });
    setTasks(prev => [...saved.filter(task => !prev.some(current => current.id === task.id)), ...prev]);
    setSelectedUnit(unitName);
  };

  const deleteTasksSafely = async (ids:string[], bulk=false) => {
    try {
      if (bulk && window.prompt(`${ids.length}課題をバックアップ付きで削除します。確認のため件数を入力してください。`) !== String(ids.length)) return;
      if (!isSampleMode) {
        const database=getSafeDb(); if(!database||!user||!session?.active())throw Error('接続を確認してください。');
        await archiveTasks({db:database,family:FAMILY_ID,uid:user.uid,active:()=>!!session?.active()},ids,ids.length,undefined,new Map(serverTasks.current));
      }
      setTasks(prev=>prev.filter(t=>!ids.includes(t.id))); setTaskSafetyError('');
    } catch(e) { setTaskSafetyError((e as Error).message); }
  };
  const deleteUnitTasks = async (unit:string) => {
    await deleteTasksSafely(tasks.filter(t=>t.unit===unit).map(t=>t.id),true);
  };
  const restoreDeletedTask = async(id:string) => {
    const database=getSafeDb(); if(!database||!user||!session?.active())throw Error('接続を確認してください。');
    await restoreTask({db:database,family:FAMILY_ID,uid:user.uid,active:()=>!!session?.active()},id);
  };

  const onAddCustomTask = async (
    unit: string,
    subject: Subject,
    title: string,
    category: string,
    id: string,
  ) => {
    const newTask: Task = {
      id,
      unit,
      subject,
      category,
      title,
      materialName: `${category} - ${title}`,
      status: "not_started",
      currentDuration: 0,
      sessionStartTime: null,
      isRunning: false,
      lastUpdatedAt: Date.now(),
      currentMemo: "",
      history: [],
      createdAt: new Date().toISOString(),
    };
    const dbInstance = getSafeDb();
    if (!isSampleMode && (!dbInstance || !session?.active())) throw Error('接続を確認してください。');
    const [saved] = isSampleMode ? [newTask] : await createTasksSafely(dbInstance!, FAMILY_ID, [newTask],
      () => !!session?.active(), { retry: true });
    setTasks(prev => prev.some(task => task.id === saved.id) ? prev : [...prev, saved]);
  };

  const unitsWithTasks = useMemo(
    () =>
      Array.from(new Set(tasks.map((t) => t.unit))).sort((a, b) => {
        const numA = parseInt(a.replace("第", "").replace("回", "")) || 0;
        const numB = parseInt(b.replace("第", "").replace("回", "")) || 0;
        return numB - numA;
      }),
    [tasks],
  );

  // --- Routing / Auth Gate ---
  if (isAuthChecking)
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 text-slate-400 font-bold">
        起動中...
      </div>
    );

  if (!user && !isSampleMode) {
    return (
      <LoginForm
        onLogin={handleEmailLogin}
        onSampleMode={() => {
          setIsSampleMode(true);
          setTasks(INITIAL_TASKS);
          setTests(INITIAL_TESTS);
          setGachaState(createSampleGachaState());
          setGachaHistory(createSampleGachaDraws());
        }}
      />
    );
  }

  return (
    <SessionOperationsContext.Provider value={sessionOperations}>
    <div data-protected-session data-design20-tab={activeTab} className="design20-app flex flex-col h-screen w-full bg-slate-50 font-sans text-slate-900 max-w-[1600px] mx-auto shadow-2xl overflow-x-hidden relative">
      {legacyPending && !isSampleMode && <div role="alert" className="bg-amber-100 p-3 text-sm">この端末に以前の未保存記録があります。自分の記録か確認してから引き継いでください。<button type="button" onClick={() => setConfirmModalData({ title: "未保存記録の引き継ぎ", message: "以前の未保存記録が自分の記録であることを確認しましたか？", onConfirm: async () => { cache.adoptLegacy(); setLegacyPending(false); await fetchData(); await flushPendingTaskUpdates(); } })}>未保存記録を確認して引き継ぐ</button></div>}
      {retainedStops.some(stop => stop.recovery) && !isSampleMode && <details className="bg-amber-100 p-3 text-sm">
        <summary className="cursor-pointer font-bold">確認が必要な学習記録</summary>
        <p>この端末に残した記録です。保護者と学習履歴を確認してください。</p>
        <ul className="space-y-2">{retainedStops.filter(stop => stop.recovery).map(stop => {
          const title = tasks.find(task => task.id === stop.taskId)?.title ?? "課題を確認できません";
          return <li key={stop.operationId}>
            <p>{new Date(stop.at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}・{title}・{stop.capturedSeconds == null ? "時間は要確認" : formatTime(stop.capturedSeconds)}</p>
            <div className="flex flex-wrap gap-2">
              {stop.capturedSeconds ? <button type="button" className="underline" disabled={recoveringStop} onClick={() => void recoverStudyStop(stop.operationId)}>元の計測を確認して再送</button> : null}
              <button type="button" className="underline" onClick={() => downloadJson("study-record-recovery.json", { task: title, stoppedAt: new Date(stop.at).toISOString(), seconds: stop.capturedSeconds ?? null, reason: stop.recovery })}>学習時間の控えを保存</button>
            </div>
          </li>;
        })}</ul>
      </details>}
      {recoveryNotice && <p role="status" className="bg-amber-100 px-3 text-sm">{recoveryNotice}</p>}
      {DEVICE_TEST_ENABLED && (
        <DeviceTestPanel
          version={APP_VERSION}
          tasks={tasks}
          syncState={syncState}
          lastSync={lastSync}
          online={deviceOnline}
          visibility={deviceVisibility}
          retryQueueCount={getRetryQueueCount()}
          activeStudyTaskId={cloudActiveStudyTaskId}
          activeStudyTaskError={activeStudyTaskReadError}
          restoreState={deviceRestoreState}
        />
      )}
      {isSampleMode && (
        <div className="bg-amber-100 text-amber-800 text-[10px] md:text-xs lg:text-sm font-bold text-center py-1 md:py-2 flex items-center justify-center gap-1.5 z-40 relative">
          <AlertTriangle className="w-3 h-3 md:w-4 md:h-4 lg:w-5 lg:h-5" />
          サンプルモード表示中（データは保存されません）
        </div>
      )}
      <header className="design20-header bg-white/80 backdrop-blur-xl pt-4 md:pt-6 lg:pt-8 sticky top-0 z-30 border-b border-slate-100">
        <div className="h-14 md:h-16 lg:h-20 flex items-center justify-between px-5 md:px-8 lg:px-10">
          <div>
            <h1 className="font-black text-lg md:text-2xl lg:text-3xl text-slate-800 tracking-tight flex items-center gap-2 md:gap-3">
              Level Up Study
              <span className="bg-blue-100 text-blue-600 px-2 py-0.5 md:px-3 md:py-1 rounded text-[10px] md:text-sm lg:text-base">
                {APP_VERSION}
              </span>
            </h1>
          </div>
          <div className="flex items-center gap-2 md:gap-4 lg:gap-6">
            {!isSampleMode ? (
              <div className="flex items-center gap-2 md:gap-4">
                <div className="flex flex-col items-end mr-1 md:mr-2">
                  <div className="text-[9px] md:text-xs lg:text-sm text-slate-400 font-bold mb-0.5 md:mb-1 flex items-center gap-1 md:gap-1.5">
                    {syncState === "syncing" ? (
                      <RefreshCw className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 lg:w-4 lg:h-4 animate-spin text-blue-500" />
                    ) : syncState === "offline" ? (
                      <CloudOff className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 lg:w-4 lg:h-4 text-red-400" />
                    ) : (
                      <Cloud className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 lg:w-4 lg:h-4 text-green-500" />
                    )}
                    {lastSync} 同期
                  </div>
                  <button
                    type="button"
                    onClick={() => fetchData(false)}
                    className="text-[10px] md:text-xs lg:text-sm bg-slate-100 hover:bg-slate-200 text-slate-600 px-2 py-1 md:px-3 md:py-1.5 rounded font-bold transition-colors flex items-center gap-1 active:scale-95"
                  >
                    手動更新
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="ログアウト"
                  className="text-slate-400 hover:text-slate-600 p-1 md:p-2"
                  title="ログアウト"
                >
                  <LogOut className="w-4 h-4 md:w-5 md:h-5 lg:w-6 lg:h-6" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsSampleMode(false);
                  fetchData(true);
                }}
                className="text-[10px] md:text-xs lg:text-sm bg-slate-800 text-white px-3 py-1.5 md:px-4 md:py-2 rounded font-bold transition-colors active:scale-95"
              >
                データに戻る
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!isSampleMode) {
                  setIsSampleMode(true);
                  setTasks(generateDummyTasks());
                  setTests(INITIAL_TESTS);
                  setGachaState(createSampleGachaState());
                  setGachaHistory(createSampleGachaDraws());
                } else {
                  setIsSampleMode(false);
                  fetchData(true);
                }
              }}
              className={`text-[10px] md:text-xs lg:text-sm px-2 py-2 md:px-3 md:py-2.5 rounded-lg font-bold transition-colors flex items-center gap-1 md:gap-2 active:scale-95 ${isSampleMode ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}
              title="サンプル表示"
              aria-label={isSampleMode ? "サンプルモードを終了" : "サンプルモードを表示"}
            >
              <FlaskConical className="w-3.5 h-3.5 md:w-4 md:h-4 lg:w-5 lg:h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="design20-main flex-1 overflow-y-auto overscroll-contain no-scrollbar flex flex-col pb-24 md:pb-32 lg:pb-40">
        {taskSafetyError&&<p role="alert" className="p-3 text-red-700 bg-red-50">{taskSafetyError}</p>}
        {activeTab==='schedule'&&!isSampleMode&&<DeletedTasks tasks={deletedTasks} onRestore={restoreDeletedTask}/>}
        {activeTab === "schedule" && !isSampleMode && session && user && (
          <TutorAnalyses key={session.generation} db={session.database} family={FAMILY_ID} uid={user.uid}
            active={planningActive} tests={tests} onOpenChange={setAnalysisOpen} currentPlanVersion={learningSchedule.plan
              ? learningSchedule.plan.planId + "--r" + learningSchedule.plan.revision : null} />
        )}
        <StudyReview records={pendingReviews} onConfirm={confirmStudyTime} />
        {scheduleOpened && <section hidden={activeTab !== "schedule"} id="household-study-schedule" aria-label="スケジュール画面" className="min-w-0"><StudyGantt key={`${user?.uid ?? "sample"}-${isSampleMode}`} studyDay={studyDay} timeline={timeline} unconfirmed={progressUnconfirmed} calculationReadError={planningCalculation.error} tasks={planningTasks} db={session?.database ?? null} familyId={FAMILY_ID} uid={isSampleMode ? "sample" : user!.uid} sample={isSampleMode} schedule={learningSchedule} tutorDates={tutorDates} onTutorSave={saveTutor} calculationAttempts={sampleCalculationAttempts} onTaskList={()=>setActiveTab("daily")} active={planningActive} onLocal={(id, updates) => { const latest = tasksRef.current.find(t => t.id === id); if (latest && (latest.planning?.revision ?? 0) <= updates.planning.revision) updateLocalTask(id, updates); }} onActual={(id, rangeId, actual) => { const latest = tasksRef.current.find(t => t.id === id); if (latest) updateLocalTask(id, { scheduleActuals: { ...latest.scheduleActuals, [rangeId]: actual } }); }} onOpen={(id, guided)=>{setActiveTab("daily");setRecommendedTaskId(guided ? id : null);setDetailTaskId(id);}} onCreated={task => setTasks(current => current.some(t => t.id === task.id) ? current : [...current, task])} /></section>}
          <section hidden={activeTab !== "daily"} aria-label="学習トップ" className="min-w-0">
          <TodayStudyPlan tasks={planningTasks} plan={learningSchedule.plan} tutorDates={tutorDates} timeline={timeline} unconfirmed={progressUnconfirmed} today={studyDay}
            capacity={learningSchedule.confirmedCapacities?.[studyDay] ?? (learningSchedule.plan?.confirmedCapacityDays?.includes(studyDay) ? learningSchedule.plan.capacities[studyDay] : undefined)}
            capacityLoading={deviceOnline && !learningSchedule.error && !learningSchedule.capacityError && learningSchedule.confirmedCapacities === null}
            loading={deviceOnline && learningSchedule.loading} error={learningSchedule.error}
            onOpen={(id, recommended) => { setRecommendedTaskId(recommended ? id : null); setDetailTaskId(id); }}
            onSchedule={() => { setScheduleOpened(true); setActiveTab("schedule"); }} />
          <DailyView
            game={game}
            gachaState={gachaState}
            tasks={tasks}
            updateLocalTask={updateLocalTask}
            syncTaskToCloud={syncTaskToCloud}
            cycleStatus={cycleStatus}
            saveHistoryRecord={saveHistoryRecord}
            deleteUnitTasks={deleteUnitTasks}
            deleteTask={(id: string) => {
              setConfirmModalData({
                title: "タスクの削除",
                message: "バックアップを保存して、この課題を一覧から削除します。スケジュール画面から復元できます。",
                onConfirm: async () => {
                  await deleteTasksSafely([id]);
                },
              });
            }}
            setAddModalOpen={setAddModalOpen}
            selectedUnit={selectedUnit}
            setSelectedUnit={setSelectedUnit}
            unitsWithTasks={unitsWithTasks}
            onAddCustomTask={onAddCustomTask}
            setDetailTaskId={setDetailTaskId}
            setDeleteConfirmation={setConfirmModalData}
            pauseAllOtherTasks={pauseAllOtherTasks}
          />
          </section>
        {testReadError && (activeTab === "tests" || activeTab === "review" || activeTab === "produce" || activeTab === "schedule") && <p role="alert">{testReadError}</p>}
        {activeTab === "tests" ? (
          <TestsView
            tests={tests}
            onSaveTest={saveTestToCloud}
            onDeleteTest={deleteTestFromCloud}
            onSaveReflection={saveReflection}
          />
        ) : activeTab === "review" ? (
          <ReviewWorkspace key={`${user?.uid ?? "sample"}-${isSampleMode}`} familyId={FAMILY_ID} sample={isSampleMode} session={session} enabled={isSampleMode || import.meta.env.VITE_REVIEW_STORAGE_ENABLED === "true"} tests={tests} />
        ) : activeTab === "produce" ? (
          <ProducerHome
            encore={{
              scope: `${FAMILY_ID}:${user?.uid ?? "sample"}:${session?.generation ?? "sample"}`,
              status: isSampleMode ? "ready" : !deviceOnline || encoreStudySource?.status === "error" || encoreGameSource?.status === "error" ? "error" : encoreStudySource?.status === "ready" && encoreGameSource?.status === "ready" ? "ready" : "loading",
              game: isSampleMode ? game : encoreGameSource?.game ?? createInitialGameState(),
              tasks: isSampleMode ? tasks : encoreStudySource?.tasks ?? [],
              timerRunning: calculationRunning || tasks.some(task => task.isRunning),
            }}
            game={game}
            weeklyMinutes={getWeekStudyMinutes(allStudyEntries)}
            weeklyGoalMinutes={getWeeklyGoalMinutes()}
            claimableBasePoints={getUnclaimedRewards(allStudyEntries, game.claimedSessionIds)}
            claimablePoints={calculateBoostedPoints(getUnclaimedRewards(allStudyEntries, game.claimedSessionIds), currentBoostPercent, game.boostRemainder || 0).totalPoints}
            onClaim={claimStudyRewards}
            onLesson={runLesson}
            onJoin={joinMember}
            onRecruitYuna={recruitYunaMember}
            onSetLeader={changeLeader}
            onChangeFormation={changeFormation}
            gachaState={gachaState}
            gachaForecast={getNextTicketThreshold(getWeekStudyMinutes(allStudyEntries), getWeeklyGoalMinutes())}
            lastGachaDraw={lastGachaDraw}
            gachaHistory={gachaHistory}
            onDrawGacha={drawGacha}
            onUseTrainingItem={useTrainingItem}
            onExchangeGacha={exchangeGachaFragments}
            gachaStartsLater={!isSampleMode && gachaStartsLater}
            boostPercent={currentBoostPercent}
            weeklyResults={weeklyResults}
            performances={performances}
            rivalBattles={rivalBattles}
            onCreateSong={createSongFor}
            onPerform={performFirstLive}
            onRivalBattle={startSparkleBattle}
            onPerformTour={performTour}
            onPerformTokyoDome={performTokyoDome}
            onPerformArena={performArena}
            onPerformMajorDebut={performMajorDebut}
          />
        ) : activeTab === "achievements" ? (
          <AchievementsView tasks={tasks} calculationRecords={<DailyCalculation key={`${user?.uid ?? "sample"}-${isSampleMode}`} db={db} familyId={FAMILY_ID} uid={isSampleMode ? "sample" : user!.uid} sample={isSampleMode} sampleAttempts={sampleCalculationAttempts} sharedAttempts={planningCalculation.attempts} />} />
        ) : null}
      </main>

      <nav aria-label="メインナビゲーション" className="design20-nav bg-white/90 backdrop-blur-lg border-t border-slate-100 fixed bottom-0 left-0 right-0 z-40 pb-6 md:pb-8 lg:pb-8 w-full max-w-[1600px] mx-auto rounded-t-3xl md:rounded-t-[2rem] shadow-[0_-10px_30px_rgba(0,0,0,0.04)]">
        <div className="design20-nav-items h-16 md:h-20 lg:h-24 grid grid-cols-6 items-center px-1 md:px-6 lg:px-10 [&>button]:min-w-0 [&_span]:whitespace-nowrap">
          <button
            aria-current={activeTab === "daily" ? "page" : undefined}
            onClick={() => setActiveTab("daily")}
            className={`flex-1 flex flex-col items-center justify-center h-full space-y-1 md:space-y-2 transition-all duration-300 ${activeTab === "daily" ? "text-blue-600 -translate-y-1 md:-translate-y-2" : "text-slate-400 hover:text-slate-500"}`}
          >
            <div
              className={`p-1.5 md:p-3 rounded-xl md:rounded-2xl ${activeTab === "daily" ? "bg-blue-50" : ""}`}
            >
              <FileText
                className="w-[22px] h-[22px] md:w-6 md:h-6 lg:w-7 lg:h-7"
                strokeWidth={activeTab === "daily" ? 2.5 : 2}
                fill={activeTab === "daily" ? "currentColor" : "none"}
              />
            </div>
            <span className="text-[10px] md:text-sm lg:text-base font-bold">
              学習
            </span>
          </button>
          <button
            aria-current={activeTab === "schedule" ? "page" : undefined}
            onClick={() => { setScheduleOpened(true); setActiveTab("schedule"); }}
            className={`flex-1 flex flex-col items-center justify-center h-full space-y-1 md:space-y-2 transition-all duration-300 ${activeTab === "schedule" ? "text-blue-600 -translate-y-1 md:-translate-y-2" : "text-slate-400 hover:text-slate-500"}`}
          >
            <div className={`p-1.5 md:p-3 rounded-xl md:rounded-2xl ${activeTab === "schedule" ? "bg-blue-50" : ""}`}>
              <CalendarIcon className="w-[22px] h-[22px] md:w-6 md:h-6 lg:w-7 lg:h-7" strokeWidth={activeTab === "schedule" ? 2.5 : 2} />
            </div>
            <span className="text-[10px] md:text-sm lg:text-base font-bold">スケジュール</span>
          </button>
          <button
            aria-current={activeTab === "achievements" ? "page" : undefined}
            onClick={() => setActiveTab("achievements")}
            className={`flex-1 flex flex-col items-center justify-center h-full space-y-1 md:space-y-2 transition-all duration-300 ${activeTab === "achievements" ? "text-blue-600 -translate-y-1 md:-translate-y-2" : "text-slate-400 hover:text-slate-500"}`}
          >
            <div
              className={`p-1.5 md:p-3 rounded-xl md:rounded-2xl ${activeTab === "achievements" ? "bg-blue-50" : ""}`}
            >
              <BarChart2
                className="w-[22px] h-[22px] md:w-6 md:h-6 lg:w-7 lg:h-7"
                strokeWidth={activeTab === "achievements" ? 2.5 : 2}
              />
            </div>
            <span className="text-[10px] md:text-sm lg:text-base font-bold">
              実績
            </span>
          </button>
          <button
            aria-current={activeTab === "tests" ? "page" : undefined}
            onClick={() => setActiveTab("tests")}
            className={`flex-1 flex flex-col items-center justify-center h-full space-y-1 md:space-y-2 transition-all duration-300 ${activeTab === "tests" ? "text-blue-600 -translate-y-1 md:-translate-y-2" : "text-slate-400 hover:text-slate-500"}`}
          >
            <div
              className={`p-1.5 md:p-3 rounded-xl md:rounded-2xl ${activeTab === "tests" ? "bg-blue-50" : ""}`}
            >
              <Award
                className="w-[22px] h-[22px] md:w-6 md:h-6 lg:w-7 lg:h-7"
                strokeWidth={activeTab === "tests" ? 2.5 : 2}
              />
            </div>
            <span className="text-[10px] md:text-sm lg:text-base font-bold">
              成績
            </span>
          </button>
          <button
            aria-current={activeTab === "produce" ? "page" : undefined}
            onClick={() => setActiveTab("produce")}
            className={`flex-1 flex flex-col items-center justify-center h-full space-y-1 md:space-y-2 transition-all duration-300 ${activeTab === "produce" ? "text-violet-600 -translate-y-1 md:-translate-y-2" : "text-slate-400 hover:text-slate-500"}`}
          >
            <div className={`p-1.5 md:p-3 rounded-xl md:rounded-2xl ${activeTab === "produce" ? "bg-violet-50" : ""}`}>
              <Zap className="w-[22px] h-[22px] md:w-6 md:h-6 lg:w-7 lg:h-7" strokeWidth={activeTab === "produce" ? 2.5 : 2} />
            </div>
            <span className="text-[10px] md:text-sm lg:text-base font-bold">プロデュース</span>
          </button>
          <button type="button" aria-current={activeTab === "review" ? "page" : undefined} onClick={() => setActiveTab("review")} className={`flex flex-col items-center justify-center h-full space-y-1 md:space-y-2 transition-all ${activeTab === "review" ? "text-blue-600 -translate-y-1 md:-translate-y-2" : "text-slate-400 hover:text-slate-500"}`}>
            <div className={`p-1.5 md:p-3 rounded-xl md:rounded-2xl ${activeTab === "review" ? "bg-blue-50" : ""}`}><CheckCircle className="w-[22px] h-[22px] md:w-6 md:h-6 lg:w-7 lg:h-7" strokeWidth={activeTab === "review" ? 2.5 : 2} /></div>
            <span className="text-[10px] md:text-sm lg:text-base font-bold">対策・復習</span>
          </button>
        </div>
      </nav>

      <CreateUnitOverlay
        isOpen={isAddModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreate={addUnitWithPresets}
      />

      {detailTaskId && detailTask && (
        <TaskDetailModal
          displayName={detailMaterials.tasks[0]&&bindingFamily(detailMaterials.tasks[0])?taskDisplayName(detailMaterials.tasks[0]):undefined}
          allTasks={tasks}
          task={detailTask}
          tutorExercise={detailTutorPhase === "exercise"}
          tutorPhasePending={!!detailTutorPhase}
          tutorInstructions={detailTutor && <TutorInstructions key={detailTaskId} task={detailStudyTask ?? detailTask} plan={detailTutor}
            today={studyDay} day={studyDay} provisionalSteps={timeline.byTask.get(detailTaskId)?.steps} guided onSave={saveTutor} onContinue={closeTaskDetail} />}
          onClose={closeTaskDetail}
          updateLocalTask={updateLocalTask}
          syncTaskToCloud={syncTaskToCloud}
          onSaveRecord={(task: Task) => saveHistoryRecord(task, !!detailTutor)}
          calculationRunning={calculationRunning}
          calculationInput={(() => {
            const task = tasks.find(item => item.id === detailTaskId);
            if (!task || !isCalculationTask(task)) return null;
            return <CalculationInput key={`${user?.uid ?? "sample"}-${isSampleMode}-${task.id}`} db={db} familyId={FAMILY_ID} uid={isSampleMode ? "sample" : user!.uid} sample={isSampleMode} sampleAttempts={sampleCalculationAttempts} today={studyDay} calculation={planningCalculation} onSampleSave={attempt => setSampleCalculationAttempts(current => current.some(item => item.id === attempt.id) ? current : [...current, attempt])} diagnostic={DEVICE_TEST_ENABLED} onRunningChange={setCalculationRunning} taskId={task.id} taskLabel={`${task.unit} / 計算${task.title}`} blocked={tasks.some(item => item.isRunning) || task.currentDuration > 0} blockedReason={tasks.some(item => item.isRunning) ? "OTHER_TIMER" : "UNSAVED_TIME"} />;
          })()}
          onDelete={() => {
            setConfirmModalData({
              title: "タスクの削除",
              message: "バックアップを保存して、この課題を一覧から削除します。スケジュール画面から復元できます。",
              onConfirm: async () => {
                await deleteTasksSafely([detailTaskId]);
                closeTaskDetail();
              },
            });
          }}
          pauseAllOtherTasks={pauseAllOtherTasks}
        />
      )}

      <ConfirmModal
        isOpen={!!confirmModalData}
        onClose={() => setConfirmModalData(null)}
        onConfirm={confirmModalData?.onConfirm || (() => {})}
        title={confirmModalData?.title}
        message={confirmModalData?.message}
      />

    </div>
    </SessionOperationsContext.Provider>
  );
}
