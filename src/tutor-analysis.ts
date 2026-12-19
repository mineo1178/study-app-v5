import { validDay } from "./planning/model";
import { reflectionSubjects } from "./test-reflection";

export const ANALYSIS_FILE_LIMIT = 64_000;
export const ANALYSIS_PAGE_SIZE = 10;
export const analysisIdPattern = /^[A-Za-z0-9_-]{1,150}$/;

export type TutorAnalysis = {
  schemaVersion: 1;
  testId: string;
  baseRevision: number;
  testName: string;
  testDay: string;
  analyzedAt: string;
  child: string;
  overall: string;
  subjects: Record<typeof reflectionSubjects[number], string>;
  comparison: string;
  improvements: string;
  priorities: string;
  previousEffect: string;
  sources: string;
  nextTest: { day: string; name: string; eventId: string; planVersion: string | null; goal: string; actions: string };
};

function shape(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

const text = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= limit;
const day = (value: unknown) => typeof value === "string" && validDay(value);
const id = (value: unknown) => typeof value === "string" && analysisIdPattern.test(value);
const analysisFields = ["schemaVersion", "testId", "baseRevision", "testName", "testDay", "analyzedAt", "child",
  "overall", "subjects", "comparison", "improvements", "priorities", "previousEffect", "sources", "nextTest"];
const parentFields = ["overall", "comparison", "improvements", "priorities", "previousEffect", "sources"];

export function validateTutorAnalysis(value: unknown): TutorAnalysis {
  if (!shape(value, analysisFields) || value.schemaVersion !== 1 || !id(value.testId) ||
      typeof value.baseRevision !== "number" || !Number.isInteger(value.baseRevision) ||
      value.baseRevision < 0 || value.baseRevision >= 1_000_000 ||
      !text(value.testName, 160) || !day(value.testDay) || !text(value.child, 1_500) ||
      typeof value.analyzedAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value.analyzedAt) ||
      !Number.isFinite(Date.parse(value.analyzedAt)) || new Date(value.analyzedAt).toISOString() !== value.analyzedAt ||
      !parentFields.every(key => text(value[key], 2_000)) ||
      !shape(value.subjects, reflectionSubjects) || !Object.values(value.subjects).every(subject => text(subject, 2_000))) {
    throw Error("対象テスト・分析日時・4教科と本人／保護者向けの項目を確認してください。");
  }
  const next = value.nextTest;
  if (!shape(next, ["day", "name", "eventId", "planVersion", "goal", "actions"]) || !day(next.day) ||
      String(next.day) <= String(value.testDay) || !text(next.name, 160) || !id(next.eventId) ||
      !(next.planVersion === null || id(next.planVersion)) || !text(next.goal, 2_000) || !text(next.actions, 2_000)) {
    throw Error("次回テストの日付・目標・学習計画の参照を確認してください。");
  }
  return value as unknown as TutorAnalysis;
}

export function parseTutorAnalysis(raw: string) {
  if (new TextEncoder().encode(raw).length > ANALYSIS_FILE_LIMIT) throw Error("分析ファイルは64KBまでです。");
  let value: unknown;
  try { value = JSON.parse(raw.replace(/^\uFEFF/, "")); }
  catch { throw Error("分析JSONの書式を確認してください。"); }
  return validateTutorAnalysis(value);
}
