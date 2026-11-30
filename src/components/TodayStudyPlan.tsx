import { useMemo } from 'react';
import type { PlanningTask } from '../planning/model';
import type { LearningSchedule } from '../planning/schedule';
import type { TutorDateProjection } from '../planning/tutor-dates';
import { nextSavedStudy, todayStudyChoices } from '../planning/study-pacemaker';
import { confirmedStudyTests, DEFAULT_CALENDAR, roundStudyStart } from '../planning/events';
import { tutorPhaseNames, tutorWorkflow, type TutorPhase } from '../planning/tutor-workflow';
import { SUBJECTS } from '../review/model';
import './ChildStudy.css';

const actionName = {
  exercise: '学習を始める', grading: '採点する', correction: '解き直す', check: '理解を確認する', review: '復習する',
};

const shortDay = (day: string) => day.slice(5).replace('-', '/');

function StudyCard({ task, phase, scopes, minutes, missedDay, retry, paused, notes, onOpen }: {
  task: PlanningTask;
  phase?: TutorPhase;
  scopes?: string[];
  minutes?: number;
  missedDay?: string;
  retry?: boolean;
  paused?: boolean;
  notes?: string[];
  onOpen: () => void;
}) {
  return <li className={`child-card child-${task.subject} min-w-0`}>
    <span className="child-subject">{SUBJECTS[task.subject as keyof typeof SUBJECTS] ?? task.subject}</span>
    <p className="child-material">{task.materialName}</p>
    <h4>{task.title}</h4>
    {!!scopes?.length && <p>{scopes.join('／')}</p>}
    {missedDay && <p className="today-study-origin">{shortDay(missedDay)}のやり残し</p>}
    <p><strong>{phase ? tutorPhaseNames[phase] : '演習'}</strong>{minutes ? ` · 約${Math.round(minutes)}分` : ' · 目安時間未定'}</p>
    {notes?.map(note => <p className="today-study-origin" key={note}>{note}</p>)}
    <button type="button" className="child-start" disabled={paused || retry} onClick={onOpen}>
      {paused ? '今日はお休み' : retry ? '明日から再復習' : (task.isRunning ? 'タイマーに戻る' : actionName[phase ?? 'exercise'])}
    </button>
  </li>;
}

export function TodayStudyPlan({ tasks, plan, tutorDates, today, capacity, capacityLoading, loading, error, onOpen, onSchedule }: {
  tasks: PlanningTask[];
  plan: LearningSchedule | null;
  tutorDates: TutorDateProjection;
  today: string;
  capacity?: number;
  capacityLoading: boolean;
  loading: boolean;
  error: string;
  onOpen: (id: string, guided?: boolean) => void;
  onSchedule: () => void;
}) {
  const { due, manual, carryover, recommendations, next, reviewTomorrow, deferred, recoveryWaiting } = useMemo(() =>
    todayStudyChoices(tasks, plan, today), [tasks, plan, today]);
  const calendar = plan?.calendar ?? DEFAULT_CALENDAR;
  const calculation = confirmedStudyTests(calendar).some(event => event.day === today) ? undefined : plan?.items.flatMap(item => {
    const task = tasks.find(task => task.id === item.taskId);
    const start = task ? roundStudyStart(task.unit, calendar) : null;
    const hints = item.tutor?.wbs?.calculation && task?.status !== 'completed' && (!start || today >= start)
      ? item.tutor.wbs.hints.filter(hint => hint.day === today) : [];
    return task && hints.length ? [{ task, hints }] : [];
  }).sort((a, b) => Number(b.hints.some(hint => hint.phase === 'exercise')) - Number(a.hints.some(hint => hint.phase === 'exercise')))[0];
  const orderedDue = [...due].sort((a, b) => (a.tutor.wbs?.priority ?? 'P2').localeCompare(b.tutor.wbs?.priority ?? 'P2') ||
    (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') ||
    (a.tutor.wbs?.targetDay ?? '9999').localeCompare(b.tutor.wbs?.targetDay ?? '9999'));
  const paused = capacity === 0;
  const entries = orderedDue.map(entry => {
    const todaySteps = entry.steps.filter(step => step.day === today);
    const pendingCorrection = (step: { conditional: boolean }) => step.conditional && entry.state.count === null;
    const planned = todaySteps.filter(step => !pendingCorrection(step));
    return { ...entry, conditionalOnly: planned.length === 0, reserve: todaySteps.some(pendingCorrection),
      minutes: planned.reduce((sum, step) => sum + step.minutes, 0),
      remaining: entry.tutor.remaining?.some(step => entry.state.phases.includes(step.phase) && !pendingCorrection(step)) };
  });
  const optionalExercise = (entry: typeof entries[number]) => entry.tutor.wbs?.priority === 'P3' && entry.state.phases[0] === 'exercise';
  const required = entries.filter(entry => !entry.conditionalOnly && !optionalExercise(entry));
  const optional = entries.filter(entry => !entry.conditionalOnly && optionalExercise(entry));
  const conditional = entries.filter(entry => entry.conditionalOnly);
  const capacityForToday = capacity ?? plan?.capacities[today];
  const manualMinutes = manual.reduce((sum, entry) => sum + entry.remainingMinutes, 0);
  const calculationMinutes = paused ? 0 : calculation?.hints.reduce((sum, hint) => sum + hint.minutes, 0) ?? 0;
  let requiredMinutes = manualMinutes + calculationMinutes;
  const overCapacity = new Set<string>();
  for (const entry of required) {
    requiredMinutes += entry.minutes;
    if (capacityForToday !== undefined && requiredMinutes > capacityForToday) overCapacity.add(entry.task.id);
  }
  const occupied = new Set([...due, ...manual, ...carryover].map(entry => entry.task.id));
  const draftDay = tutorDates.plus30.byDate.get(today);
  const draftToday = [...tutorDates.plus30.byTask.values()].flatMap(row => {
    if (occupied.has(row.task.id) || row.recovery) return [];
    const nextStep = tutorWorkflow(row.task).phases[0];
    const steps = row.steps.filter(step => step.day === today && step.phase === nextStep && step.kind !== 'recovery');
    if (!steps.length || row.parts[0]?.from > today) return [];
    return [{ row, step: steps[0], minutes: steps.reduce((sum, step) => sum + step.minutes, 0),
      needsTime: steps.some(step => step.kind === 'additional') }];
  });
  const canShowDrafts = !capacityLoading && (!loading || tasks.length > 0);
  const runnable = canShowDrafts ? draftToday.filter(entry => !entry.needsTime) : [];
  const focusCount = required.length + manual.length + Number(!!calculation);
  const focus = runnable.filter(entry => entry.row.priority === 'P1' || entry.row.priority === 'P2' || entry.step.phase !== 'exercise')
    .slice(0, Math.max(0, 4 - focusCount));
  const optionalDrafts = runnable.filter(entry => !focus.includes(entry)).slice(0, 3);
  const extraTime = canShowDrafts && draftToday.some(entry => entry.needsTime);
  const draftCorrections = draftDay?.steps.filter(step => step.conditional && step.kind !== 'recovery') ?? [];
  const nextDraft = tutorDates.plus30.steps.find(step => step.day > today && step.kind !== 'recovery');
  const hasToday = due.length > 0 || manual.length > 0 || !!calculation || focus.length > 0 || optionalDrafts.length > 0;
  const fallbackReady = !capacityLoading && (!loading || tasks.length > 0);
  const showCarryover = fallbackReady && carryover.length > 0;
  const unscheduled = recommendations.filter(({ task }) => !tutorDates.plus30.byTask.get(task.id)?.steps.length);
  const showRecommendations = fallbackReady && unscheduled.length > 0;
  const showPreview = !loading && (paused || !hasToday && !showCarryover && !showRecommendations);
  const saved = showPreview ? nextSavedStudy(tasks, plan, today) : undefined;
  const preview = saved && (!next || saved.day < next.day)
    ? `${saved.task.title}${saved.isEnd ? 'の終了予定は' : 'の予定は'} ${shortDay(saved.day)} です。`
    : next ? `次の予定は ${shortDay(next.day)}、${next.task.title}の${tutorPhaseNames[next.phase]}（約${next.minutes}分）です。` :
    nextDraft ? `次の仮日程は ${shortDay(nextDraft.day)}、${tutorDates.plus30.byTask.get(nextDraft.taskId)?.task.title}です。` : '';
  const date = new Date(today + 'T00:00:00+09:00').toLocaleDateString('ja-JP', {
    timeZone: 'Asia/Tokyo', month: 'long', day: 'numeric', weekday: 'long',
  });
  const tutorCard = ({ task, tutor, state, steps, deadline, reserve }: typeof entries[number]) => {
    const phase = state.phases[0];
    const minutes = steps.filter(step => step.day === today && step.phase === phase).reduce((sum, step) => sum + step.minutes, 0);
    const hints = tutor.wbs?.hints.filter(hint => hint.phase === phase) ?? [];
    const instruction = (hints.find(hint => hint.day === today) ?? hints.find(hint => hint.day > today) ?? hints.at(-1))?.instruction;
    const notes = [
      deadline && today > deadline ? '期限後の回復学習' : null,
      instruction,
      overCapacity.has(task.id) ? '時間が足りなければ続きは次の学習へ' : null,
      reserve ? '採点結果次第で解き直し' : null,
    ].filter((note): note is string => !!note);
    return <StudyCard key={task.id} task={task} phase={phase} minutes={minutes}
      scopes={tutor.scope ? [tutor.scope] : undefined} retry={phase === 'review' && !!state.retryDay && state.retryDay >= today}
      notes={notes} paused={paused} onOpen={() => onOpen(task.id)} />;
  };

  const draftCard = ({ row, step, minutes }: typeof draftToday[number]) =>
    <StudyCard key={row.task.id} task={row.task} phase={step.phase} minutes={minutes}
      notes={step.instruction ? [step.instruction] : undefined} onOpen={() => onOpen(row.task.id, true)} />;

  return <section className="child-study today-study-plan" aria-label="今日の学習プラン">
    <header className="child-heading">
      <div><h2>今日の学習プラン</h2><p>{date}</p></div>
      <button type="button" className="child-secondary" onClick={onSchedule}>これからの予定</button>
    </header>
    {error && <p role="status">保存されている学習内容を表示しています。</p>}
    {paused && <p className="child-finished">今日はお休みです。</p>}
    {!paused && !hasToday && !fallbackReady && <p role="status">今日の予定を確認しています…</p>}
    {(required.length > 0 || manual.length > 0 || !paused && (calculation || focus.length > 0)) && <section aria-label="今日の予定" className="today-study-group">
        <h3>必須</h3>
        {capacityForToday !== undefined && requiredMinutes > capacityForToday &&
          <p role="status">時間が足りなければ、上から進めて残りは次の学習に回そう。</p>}
        <ol className="child-cards today-study-list">
          {required.map(tutorCard)}
          {!paused && focus.map(draftCard)}
          {manual.map(({ task, scopes, knownMinutes }) =>
            <StudyCard key={task.id} task={task} scopes={scopes} minutes={knownMinutes} paused={paused} onOpen={() => onOpen(task.id)} />)}
          {!paused && calculation && <li className="child-card min-w-0">
            <h4>毎日計算 {calculation.task.title}</h4>
            {calculation.hints.map(hint => <p key={hint.phase}>{tutorPhaseNames[hint.phase]} 約{hint.minutes}分。{hint.instruction}</p>)}
            <button type="button" className="child-start" onClick={() => onOpen(calculation.task.id)}>毎日計算を開く</button>
          </li>}
        </ol>
      </section>}
    {!paused && <>
      {(required.length > 0 || focus.length > 0) &&
        <p className="today-study-origin">途中で終えるときは、課題を開いて時間を保存し「今日はここまで」を押しましょう。</p>}
      {extraTime && <p className="today-study-origin">時間を足せばできる課題もあります。おうちの人と
        <button type="button" className="child-secondary" onClick={onSchedule}>これからの予定を確認</button></p>}
      {fallbackReady && !runnable.length && nextDraft && <section aria-label="次の仮日程" className="today-study-group">
        <h3>次の仮日程</h3>
        <p>{shortDay(nextDraft.day)} {tutorDates.plus30.byTask.get(nextDraft.taskId)?.task.title}の{tutorPhaseNames[nextDraft.phase]}（約{nextDraft.minutes}分）
          {nextDraft.kind === 'additional' && '・おうちの人と時間を確認'}</p>
        <button type="button" className="child-secondary" onClick={onSchedule}>仮日程を確認</button>
      </section>}
      {(optional.length > 0 || fallbackReady && optionalDrafts.length > 0) && <section aria-label="余裕があれば" className="today-study-group">
        <h3>余裕があれば</h3><ol className="child-cards today-study-list">{optional.map(tutorCard)}{fallbackReady && optionalDrafts.map(draftCard)}</ol>
      </section>}
      {(conditional.length > 0 || fallbackReady && draftCorrections.length > 0) && <section aria-label="採点結果次第" className="today-study-group">
        <h3>採点結果次第</h3><p>まちがいがあったときの解き直し枠です。</p>
        <ul>{conditional.map(({ task, state }) => <li key={task.id}>{task.title}
          {state.phases[0] === 'grading' && <button type="button" className="child-secondary" onClick={() => onOpen(task.id)}>先に採点する</button>}
        </li>)}{fallbackReady && draftCorrections.map((step,index) => <li key={step.taskId+index}>
          {tutorDates.plus30.byTask.get(step.taskId)?.task.title} 約{step.minutes}分（仮日程）
        </li>)}</ul>
      </section>}
      {showCarryover && <section aria-label="持ち越し" className="today-study-group">
        <h3>持ち越し</h3>
        <ol className="child-cards today-study-list">
          {carryover.map(({ task, tutor, missed }) =>
            <StudyCard key={task.id} task={task} phase={missed.phase} missedDay={missed.day} minutes={missed.minutes}
              scopes={tutor.scope ? [tutor.scope] : undefined} onOpen={() => onOpen(task.id)} />)}
        </ol>
      </section>}
      {!calculation && showRecommendations && <section aria-label="次のおすすめ" className="today-study-group">
        <h3>次のおすすめ</h3>
        <p>日付が決まっていない学習候補です。</p>
        <ol className="child-cards today-study-list">
          {unscheduled.map(({ task, state, tutor, remaining }) =>
            <StudyCard key={task.id} task={task} phase={state.phases[0]} minutes={remaining.find(step => step.phase === state.phases[0])?.minutes}
              scopes={tutor?.scope ? [tutor.scope] : undefined} onOpen={() => onOpen(task.id, true)} />)}
        </ol>
      </section>}
      {fallbackReady && (recoveryWaiting || [...tutorDates.plus30.byTask.values()].some(row => row.recovery && row.parts.length)) &&
        <section aria-label="回復学習" className="today-study-group"><h3>回復学習</h3>
          <p>期限を過ぎた課題は、別に時間を確保してから進めます。</p>
          <button type="button" className="child-secondary" onClick={onSchedule}>回復の仮日程を見る</button>
        </section>}
      {fallbackReady && !hasToday && !showCarryover && !showRecommendations && !preview && !nextDraft &&
        <p className="child-finished">{reviewTomorrow ? `${reviewTomorrow.title}の再復習は明日からできます。` :
          deferred ? '今日はここまで。残った課題は次の学習で確認できます。' :
          recoveryWaiting ? '持ち越した課題は、取り組む時間が決まってから進めます。' : '今日これから取り組む予定はありません。'}</p>}
    </>}
    {showPreview && preview && <p className="today-study-next">{preview}</p>}
  </section>;
}
