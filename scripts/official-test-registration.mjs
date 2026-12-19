const subjectKeys = ["math", "japanese", "science", "social"];
const gradeKeys = ["score", "avg", "dev", "rank"];
const dateKey = day => day.replace(/\//g, "-");
const comparableName = name => name.normalize("NFKC").replace(/[\s、・]/g, "");
const keysOf = grade => grade.maxScore === undefined ? gradeKeys : [...gradeKeys, "maxScore"];
const fieldsOf = grade => Object.fromEntries(keysOf(grade).map(key => [
  key, key === "rank" ? {stringValue: grade[key]}
    : Number.isInteger(grade[key]) ? {integerValue: String(grade[key])} : {doubleValue: grade[key]},
]));
const unpack = value => {
  const [type, data] = Object.entries(value)[0];
  if (type === "mapValue") return decode(data.fields);
  if (type === "integerValue") return Number(data);
  return data;
};
const decode = (fields = {}) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, unpack(value)]));

function validateCandidate(candidate) {
  const { testId, expectedDate, date, name, type, total4, subjects, aliases } = candidate;
  const validGrade = grade => grade && gradeKeys.every(key => key === "rank"
    ? /^[1-9]\d*$/.test(grade[key]) : typeof grade[key] === "number" && finite(grade[key])) &&
    (grade.maxScore === undefined || Number.isInteger(grade.maxScore) && grade.maxScore > 0 && grade.maxScore >= grade.score);
  if (!/^[A-Za-z0-9_-]{1,150}$/.test(testId) || ![expectedDate, date].every(day => /^\d{4}\/\d{2}\/\d{2}$/.test(day)) ||
      typeof name !== "string" || !name.trim() || typeof type !== "string" || !type ||
      !validGrade(total4) || !subjectKeys.every(key => validGrade(subjects?.[key])) ||
      !Array.isArray(aliases) || !aliases.every(alias => typeof alias === "string" && alias.trim()) ||
      (candidate.reflectionRecordedDay !== undefined && candidate.reflectionRecordedDay !== expectedDate) ||
      subjectKeys.reduce((sum, key) => sum + subjects[key].score, 0) !== total4.score) {
    throw Error("成績候補の試験識別情報・得点・偏差値・順位を確認してください。");
  }
}
const finite = number => Number.isFinite(number) && number >= 0;

function gradePatch(existing, grade, prefix, updateMask) {
  if (existing !== undefined && (typeof existing !== "object" || !existing || Array.isArray(existing))) {
    throw Error("既存の成績形式を確認してください。");
  }
  for (const key of keysOf(grade)) {
    const old = existing?.[key];
    if (old !== undefined && old !== null && old !== "" && old !== grade[key]) {
      throw Error("既存の正式成績と候補が異なります。");
    }
    if (old !== grade[key]) updateMask.push(prefix + "." + key);
  }
  return {mapValue: {fields: fieldsOf(grade)}};
}

export function verifyOfficialTestPatch(candidate, documents) {
  validateCandidate(candidate);
  const nameKeys = new Set([candidate.name, ...candidate.aliases].map(comparableName));
  const target = documents.find(document => document.name.split("/").at(-1) === candidate.testId);
  const state = target && decode(target.fields);
  if (!state || state.type !== candidate.type || state.name !== candidate.name ||
      ![dateKey(candidate.expectedDate), dateKey(candidate.date)].includes(dateKey(state.date))) {
    throw Error("予定していた既存の振り返りを照合できません。");
  }
  if (documents.some(document => {
    if (document === target) return false;
    const row = decode(document.fields);
    return row.type === candidate.type && typeof row.name === "string" && typeof row.date === "string" &&
      [dateKey(candidate.expectedDate), dateKey(candidate.date)].includes(dateKey(row.date)) &&
      nameKeys.has(comparableName(row.name));
  })) throw Error("同じ試験の候補が複数あります。登録を中止しました。");
  const updateMask = state.date === candidate.date ? [] : ["date"];
  const recordedDay = candidate.reflectionRecordedDay;
  if (recordedDay && (!state.reflection || state.reflectionRecordedDay && state.reflectionRecordedDay !== recordedDay)) {
    throw Error("既存の振り返りと登録日を照合できません。");
  }
  const reflectionDate = recordedDay && !state.reflectionRecordedDay ? {reflectionRecordedDay: {stringValue: recordedDay}} : {};
  if (reflectionDate.reflectionRecordedDay) updateMask.push("reflectionRecordedDay");
  const total4 = gradePatch(state.total4, candidate.total4, "total4", updateMask);
  const subjects = {mapValue: {fields: Object.fromEntries(subjectKeys.map(key =>
    [key, gradePatch(state.subjects?.[key], candidate.subjects[key], "subjects." + key, updateMask)]))}};
  return {
    update: {name: target.name, fields: {date: {stringValue: candidate.date}, total4, subjects, ...reflectionDate}},
    updateMask: {fieldPaths: updateMask},
    currentDocument: {updateTime: target.updateTime},
    updateTransforms: [{fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME"}],
  };
}

// Use the normal Firebase ID token for the selected family. All reads, the date/grade
// patch, and its update-time precondition share a single Firestore transaction.
export async function registerOfficialTestResult({ databaseUrl, family, idToken, candidate, active, fetcher = fetch }) {
  if (!/^[A-Za-z0-9_-]{1,150}$/.test(family) || !active()) throw Error("認証済みの対象家族を確認してください。");
  const call = async (path, body) => {
    const response = await fetcher(databaseUrl + "/documents" + path, {
      method: "POST", headers: {Authorization: "Bearer " + idToken, "Content-Type": "application/json"},
      body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw Object.assign(Error("Firestore成績登録 HTTP " + response.status), {status: response.status});
    return response.json();
  };
  async function register() {
    if (!active()) throw Error("アカウントが切り替わりました。");
    const {transaction} = await call(":beginTransaction", {options: {readWrite: {}}});
    let committed = false;
    try {
      const rows = await call("/families/" + family + ":runQuery", {
        transaction, structuredQuery: {from: [{collectionId: "tests"}]},
      });
      const patch = verifyOfficialTestPatch(candidate, rows.flatMap(row => row.document ? [row.document] : []));
      if (!patch.updateMask.fieldPaths.length) return {changed: false, fields: []};
      if (!active()) throw Error("アカウントが切り替わりました。");
      await call(":commit", {transaction, writes: [patch]});
      committed = true;
      return {changed: true, fields: patch.updateMask.fieldPaths};
    } finally {
      if (!committed) await call(":rollback", {transaction}).catch(() => undefined);
    }
  }
  for (let attempt = 0;; attempt++) {
    try { return await register(); }
    catch (error) {
      if (error?.status !== 409 || attempt === 2 || !active()) throw error;
      await new Promise(resolve => setTimeout(resolve, 80 * (attempt + 1) + Math.random() * 160));
    }
  }
}
