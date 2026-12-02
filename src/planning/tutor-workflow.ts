import type { PlanningTask, TaskPlan } from './model';
import { validateQuestionMeasurement } from './question-progress';
import { getJstDay } from '../review/model';

export const tutorPhaseNames = {
  exercise: '初回演習',
  grading: '採点',
  correction: '解き直し',
  check: '理解確認',
  review: '再復習',
} as const;

export type TutorPhase = keyof typeof tutorPhaseNames;
export type TutorEstimate = {
  phase: TutorPhase;
  minutes: number;
  estimated: boolean;
  conditional: boolean;
};
export type TutorStep = TutorEstimate & { day: string };
export const tutorCorrectionMinutes=(wrongCount:number)=>Math.min(90,Math.max(3,wrongCount*2));
export type TutorWbs = {
  priority: 'P1' | 'P2' | 'P3';
  startDay: string;
  targetDay: string;
  hints: { phase: TutorPhase; day: string; minutes: number; instruction: string }[];
  calculation?: true;
};
export type TutorPlan = {
  steps: TutorStep[];
  scope: string | null;
  remaining?: TutorEstimate[];
  recoveryDeadline?: string;
  wbs?: TutorWbs;
};
type Assessment = { at: number; count: number; questions: string[] };
export type TutorProgress = {
  exerciseAt?: number;
  assessment?: Assessment;
  correctedAt?: number;
  check?: { at: number; passed: boolean };
  reviewedAt?: number;
  deferredAt?: number;
};

export type TutorAction =
  | { phase: 'exercise' | 'correction' | 'review' }
  | { phase: 'grading'; count: number; questions: string[] }
  | { phase: 'check'; passed: boolean };
export type TutorRecordAction = TutorAction | { phase: 'defer' };

const validTime = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

export function validateTutorProgress(progress: TutorProgress) {
  const { exerciseAt, assessment, correctedAt, check, reviewedAt, deferredAt } = progress;
  for (const time of [exerciseAt, assessment?.at, correctedAt, check?.at, reviewedAt, deferredAt]) {
    if (time !== undefined && !validTime(time)) throw Error('学習工程の記録日時を確認してください。');
  }
  if (assessment && (!validTime(assessment.at) || !Number.isSafeInteger(assessment.count) ||
      assessment.count < 0 || assessment.count > 100000 || !Array.isArray(assessment.questions) ||
      assessment.questions.length > Math.min(assessment.count, 100) ||
      new Set(assessment.questions).size !== assessment.questions.length ||
      assessment.questions.some(question => typeof question !== 'string' || !question.trim() || question.length > 32))) {
    throw Error('実際の誤答数と問題番号を確認してください。');
  }
  if (check && (!validTime(check.at) || typeof check.passed !== 'boolean')) throw Error('理解確認の結果を選んでください。');
}

export function tutorWorkflow(task: PlanningTask) {
  const progress = task.planning?.tutorProgress;
  const measured = task.planning?.questionMeasurement;
  let measurement = measured;
  if (measurement) {
    try { validateQuestionMeasurement(measurement); }
    catch { measurement = undefined; }
  }
  const ranges = task.planning?.ranges ?? [];
  const actuals = ranges.length ? ranges.map(range => task.scheduleActuals?.[range.id] ?? range) :
    Object.values(task.scheduleActuals ?? {});
  const all = (key: 'done' | 'graded' | 'corrected') => actuals.length > 0 && actuals.every(actual => actual[key]);
  const measuredGrading = measurement?.confirmed && measurement.graded === measurement.total ? measurement : undefined;
  const reported = progress?.assessment;
  const useReport = reported && (!measuredGrading || reported.at >= measuredGrading.observedAt);
  const count = useReport ? reported.count :
    measuredGrading && measuredGrading.correctionStatus !== 'unknown' ? measuredGrading.redoNeeded : null;
  const questions = useReport ? reported.questions : [];
  const gradingAt = useReport ? reported.at : measuredGrading?.observedAt ?? 0;
  const correctedAt = progress?.correctedAt ?? 0;
  const corrected = count === 0 || count !== null && (correctedAt >= gradingAt && correctedAt > 0 ||
    !useReport && (all('corrected') || !!measuredGrading && (measuredGrading.redoDone ?? 0) >= count));
  const gradedHistory = !!measurement?.confirmed && !!measurement.total && task.history.some(entry =>
    !entry.operationCheck && entry.reviewStatus !== 'pending' && entry.attemptType === 'first' &&
    entry.graded === true && entry.units === measurement.total);
  const graded = !!reported || !!measuredGrading || all('graded') || gradedHistory;
  const firstDone = graded || !!(progress?.exerciseAt || all('done') ||
    measurement?.confirmed && measurement.firstDone === measurement.total);
  const check = progress?.check && progress.check.at >= Math.max(gradingAt, correctedAt) ? progress.check : undefined;
  const phases: TutorPhase[] = [];
  if (!firstDone) phases.push('exercise');
  if (!graded || count === null && firstDone) phases.push('grading');
  if (!corrected) phases.push('correction');
  const retry = !!check && !check.passed;
  if (retry && !(progress?.reviewedAt && progress.reviewedAt > check.at)) phases.push('review');
  if (!check?.passed || !corrected) phases.push('check');
  return { phases, count, questions, graded, corrected,
    exerciseProgress: measurement?.confirmed && measurement.total && measurement.firstDone !== null
      ? { done: measurement.firstDone, total: measurement.total } : null,
    retryDay: retry ? getJstDay(check.at) : null,
    deferredDay: progress?.deferredAt ? getJstDay(progress.deferredAt) : null };
}

export function tutorMinutesOn(steps: readonly TutorStep[], day: string, phase: TutorPhase) {
  return steps.reduce((total, step) => total + (step.day === day && step.phase === phase ? step.minutes : 0), 0);
}

export function tutorStepPending(state: ReturnType<typeof tutorWorkflow>, step: TutorStep) {
  return state.phases.includes(step.phase) && step.day !== state.deferredDay &&
    (!(step.phase === 'review' || step.phase === 'check') || !state.retryDay || step.day > state.retryDay);
}

export function recordTutorAction(task: PlanningTask, plan: TaskPlan, action: TutorRecordAction, now: number): TaskPlan {
  const state = tutorWorkflow(task);
  const progress = { ...plan.tutorProgress };
  if (action.phase === 'defer') {
    if (!state.phases.length || state.deferredDay === getJstDay(now)) throw Error('今日の学習プランを確認してください。');
    return { ...plan, tutorProgress: { ...progress, deferredAt: now } };
  }
  const addingNumbers = action.phase === 'grading' && state.phases[0] === 'correction' && state.count === action.count;
  if (state.phases[0] !== action.phase && !addingNumbers) throw Error('先に表示されている工程を終えてください。');
  if (action.phase === 'exercise') progress.exerciseAt = now;
  if (action.phase === 'grading') {
    const total = plan.questionMeasurement?.confirmed ? plan.questionMeasurement.total : null;
    if (total !== null && action.count > total) throw Error('誤答数が確認済みの総問題数を超えています。');
    progress.assessment = { count: action.count, questions: action.questions, at: now };
    delete progress.correctedAt;
    delete progress.check;
    delete progress.reviewedAt;
  }
  if (action.phase === 'correction') {
    if (!state.graded || state.count === null || state.count === 0) throw Error('採点結果を先に確認してください。');
    progress.correctedAt = now;
  }
  if (action.phase === 'check') progress.check = { at: now, passed: action.passed };
  if (action.phase === 'review') {
    if (state.retryDay && getJstDay(now) <= state.retryDay) throw Error('翌日以降に再復習してください。');
    progress.reviewedAt = now;
  }
  validateTutorProgress(progress);
  return { ...plan, tutorProgress: progress };
}
