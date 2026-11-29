import { useMemo } from 'react';
import type { PlanningTask } from '../planning/model';
import type { LearningSchedule } from '../planning/schedule';
import { nextSavedStudy, todayStudyChoices } from '../planning/study-pacemaker';
import { confirmedStudyTests, DEFAULT_CALENDAR, roundStudyStart } from '../planning/events';
import { tutorPhaseNames, type TutorPhase } from '../planning/tutor-workflow';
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
      {paused ? '今日はお休み' : retry ? '明日から再復習' : task.isRunning ? 'タイマーに戻る' : actionName[phase ?? 'exercise']}
    </button>
  </li>;
}

export function TodayStudyPlan({ tasks, plan, today, capacity, capacityLoading, loading, error, onOpen, onSchedule }: {
  tasks: PlanningTask[];
  plan: LearningSchedule | null;
  today: string;
  capacity?: number;
  capacityLoading: boolean;
  loading: boolean;
  error: string;
  onOpen: (id: string, guided?: boolean) => void;
  onSchedule: () => void;
}) {
  const { due, manual, carryover, recommendations, next, reviewTomorrow, deferred } = useMemo(() =>
    todayStudyChoices(tasks, plan, today), [tasks, plan, today]);
  const hasWbs = due.some(({ tutor }) => tutor.wbs);
  const calendar = plan?.calendar ?? DEFAULT_CALENDAR;
  const calculation = confirmedStudyTests(calendar).some(event => event.day === today) ? undefined : plan?.items.flatMap(item => {
    const task = tasks.find(task => task.id === item.taskId);
    const start = task ? roundStudyStart(task.unit, calendar) : null;
    const hints = item.tutor?.wbs?.calculation && task?.status !== 'completed' && (!start || today >= start)
      ? item.tutor.wbs.hints.filter(hint => hint.day === today) : [];
    return task && hints.length ? [{ task, hints }] : [];
  }).sort((a, b) => Number(b.hints.some(hint => hint.phase === 'exercise')) - Number(a.hints.some(hint => hint.phase === 'exercise')))[0];
  const orderedDue = hasWbs
    ? [...due].sort((a, b) => (a.tutor.wbs?.priority ?? 'P2').localeCompare(b.tutor.wbs?.priority ?? 'P2'))
    : due;
  const paused = capacity === 0;
  const entries = orderedDue.map(entry => {
    const todaySteps = entry.steps.filter(step => step.day === today);
    const pendingCorrection = (step: { conditional: boolean }) => step.conditional && entry.state.count === null;
    const planned = todaySteps.filter(step => !pendingCorrection(step));
    return { ...entry, conditionalOnly: planned.length === 0, reserve: todaySteps.some(pendingCorrection),
      minutes: planned.reduce((sum, step) => sum + step.minutes, 0),
      remaining: entry.tutor.remaining?.some(step => entry.state.phases.includes(step.phase) && !pendingCorrection(step)) };
  });
  const required = entries.filter(entry => !entry.conditionalOnly && entry.tutor.wbs?.priority !== 'P3');
  const optional = entries.filter(entry => !entry.conditionalOnly && entry.tutor.wbs?.priority === 'P3');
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
  const hasToday = due.length > 0 || manual.length > 0 || !!calculation;
  const fallbackReady = !capacityLoading && (!loading || tasks.length > 0);
  const showCarryover = fallbackReady && carryover.length > 0;
  const showRecommendations = fallbackReady && recommendations.length > 0;
  const showPreview = !loading && (paused || !hasToday && !showCarryover && !showRecommendations);
  const saved = showPreview ? nextSavedStudy(tasks, plan, today) : undefined;
  const preview = saved && (!next || saved.day < next.day)
    ? `${saved.task.title}${saved.isEnd ? 'の終了予定は' : 'の予定は'} ${shortDay(saved.day)} です。`
    : next ? `次の予定は ${shortDay(next.day)}、${next.task.title}の${tutorPhaseNames[next.phase]}（約${next.minutes}分）です。` : '';
  const date = new Date(today + 'T00:00:00+09:00').toLocaleDateString('ja-JP', {
    timeZone: 'Asia/Tokyo', month: 'long', day: 'numeric', weekday: 'long',
  });
  const tutorCard = ({ task, tutor, state, steps, deadline, reserve, remaining }: typeof entries[number]) => {
    const phase = state.phases[0];
    const minutes = steps.filter(step => step.day === today && step.phase === phase).reduce((sum, step) => sum + step.minutes, 0);
    const notes = [
      deadline && today > deadline ? '期限後の回復学習' : null,
      overCapacity.has(task.id) ? '学習枠超過・再計画待ち' : remaining && tutor.wbs?.priority !== 'P3' ? '日付のない残りの工程は再計画待ち' : null,
      reserve ? '採点結果次第で解き直し' : null,
    ].filter((note): note is string => !!note);
    return <StudyCard key={task.id} task={task} phase={phase} minutes={minutes}
      scopes={tutor.scope ? [tutor.scope] : undefined} retry={phase === 'review' && !!state.retryDay && state.retryDay >= today}
      notes={notes} paused={paused} onOpen={() => onOpen(task.id)} />;
  };

  return <section className="child-study today-study-plan" aria-label="今日の学習プラン">
    <header className="child-heading">
      <div><h2>今日の学習プラン</h2><p>{date}</p></div>
      <button type="button" className="child-secondary" onClick={onSchedule}>これからの予定</button>
    </header>
    {error && <p role="status">保存されている学習内容を表示しています。</p>}
    {paused && <p className="child-finished">今日はお休みです。</p>}
    {!paused && !hasToday && !fallbackReady && <p role="status">今日の予定を確認しています…</p>}
    {(required.length > 0 || manual.length > 0 || !paused && calculation) && <section aria-label="今日の予定" className="today-study-group">
        <h3>{hasWbs || calculation ? '必須' : '今日の予定'}</h3>
        {capacityForToday !== undefined && requiredMinutes > capacityForToday &&
          <p role="status">必須の予定は約{Math.round(requiredMinutes)}分です。学習枠は{capacityForToday}分で、収まらない分は再計画待ちです。</p>}
        <ol className="child-cards today-study-list">
          {required.map(tutorCard)}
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
      {optional.length > 0 && <section aria-label="余裕があれば" className="today-study-group">
        <h3>余裕があれば</h3><ol className="child-cards today-study-list">{optional.map(tutorCard)}</ol>
      </section>}
      {conditional.length > 0 && <section aria-label="採点結果次第" className="today-study-group">
        <h3>採点結果次第</h3><p>まちがいがあったときの解き直し枠です。</p>
        <ul>{conditional.map(({ task, state }) => <li key={task.id}>{task.title}
          {state.phases[0] === 'grading' && <button type="button" className="child-secondary" onClick={() => onOpen(task.id)}>先に採点する</button>}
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
          {recommendations.map(({ task, state, tutor, remaining, deadline }) =>
            <StudyCard key={task.id} task={task} phase={state.phases[0]} minutes={remaining.find(step => step.phase === state.phases[0])?.minutes}
              notes={deadline && today > deadline ? ['期限後の回復学習'] : undefined}
              scopes={tutor?.scope ? [tutor.scope] : undefined} onOpen={() => onOpen(task.id, true)} />)}
        </ol>
      </section>}
      {fallbackReady && !hasToday && !showCarryover && !showRecommendations && !preview &&
        <p className="child-finished">{reviewTomorrow ? `${reviewTomorrow.title}の再復習は明日からできます。` :
          deferred ? '今日はここまで。残った課題は次の学習で確認できます。' : '今日これから取り組む予定はありません。'}</p>}
    </>}
    {showPreview && preview && <p className="today-study-next">{preview}</p>}
  </section>;
}
