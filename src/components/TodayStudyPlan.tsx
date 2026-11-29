import { useMemo } from 'react';
import type { PlanningTask } from '../planning/model';
import type { LearningSchedule } from '../planning/schedule';
import { nextSavedStudy, todayStudyChoices } from '../planning/study-pacemaker';
import { tutorPhaseNames, type TutorPhase } from '../planning/tutor-workflow';
import { SUBJECTS } from '../review/model';
import './ChildStudy.css';

const actionName = {
  exercise: '学習を始める', grading: '採点する', correction: '解き直す', check: '理解を確認する', review: '復習する',
};

const shortDay = (day: string) => day.slice(5).replace('-', '/');

function StudyCard({ task, phase, scopes, minutes, missedDay, retry, onOpen }: {
  task: PlanningTask;
  phase?: TutorPhase;
  scopes?: string[];
  minutes?: number;
  missedDay?: string;
  retry?: boolean;
  onOpen: () => void;
}) {
  return <li className={`child-card child-${task.subject} min-w-0`}>
    <span className="child-subject">{SUBJECTS[task.subject as keyof typeof SUBJECTS] ?? task.subject}</span>
    <p className="child-material">{task.materialName}</p>
    <h4>{task.title}</h4>
    {!!scopes?.length && <p>{scopes.join('／')}</p>}
    {missedDay && <p className="today-study-origin">{shortDay(missedDay)}のやり残し</p>}
    <p><strong>{phase ? tutorPhaseNames[phase] : '演習'}</strong>{minutes ? ` · 約${Math.round(minutes)}分` : ' · 目安時間未定'}</p>
    <button type="button" className="child-start" disabled={retry} onClick={onOpen}>
      {retry ? '明日から再復習' : task.isRunning ? 'タイマーに戻る' : actionName[phase ?? 'exercise']}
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
  const paused = capacity === 0;
  const hasToday = due.length > 0 || manual.length > 0;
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

  return <section className="child-study today-study-plan" aria-label="今日の学習プラン">
    <header className="child-heading">
      <div><h2>今日の学習プラン</h2><p>{date}</p></div>
      <button type="button" className="child-secondary" onClick={onSchedule}>これからの予定</button>
    </header>
    {error && <p role="status">保存されている学習内容を表示しています。</p>}
    {paused ? <p className="child-finished">今日はお休みです。</p> : <>
      {!hasToday && !fallbackReady && <p role="status">今日の予定を確認しています…</p>}
      {hasToday && <section aria-label="今日の予定" className="today-study-group">
        <h3>今日の予定</h3>
        <ol className="child-cards today-study-list">
          {due.map(({ task, tutor, state, steps }) => {
            const phase = state.phases[0];
            const minutes = steps.filter(step => step.day === today && step.phase === phase).reduce((sum, step) => sum + step.minutes, 0);
            return <StudyCard key={task.id} task={task} phase={phase} minutes={minutes}
              scopes={tutor.scope ? [tutor.scope] : undefined} retry={phase === 'review' && !!state.retryDay && state.retryDay >= today}
              onOpen={() => onOpen(task.id)} />;
          })}
          {manual.map(({ task, scopes, knownMinutes }) =>
            <StudyCard key={task.id} task={task} scopes={scopes} minutes={knownMinutes} onOpen={() => onOpen(task.id)} />)}
        </ol>
      </section>}
      {showCarryover && <section aria-label="持ち越し" className="today-study-group">
        <h3>持ち越し</h3>
        <ol className="child-cards today-study-list">
          {carryover.map(({ task, tutor, missed }) =>
            <StudyCard key={task.id} task={task} phase={missed.phase} missedDay={missed.day} minutes={missed.minutes}
              scopes={tutor.scope ? [tutor.scope] : undefined} onOpen={() => onOpen(task.id)} />)}
        </ol>
      </section>}
      {showRecommendations && <section aria-label="次のおすすめ" className="today-study-group">
        <h3>次のおすすめ</h3>
        <p>日付が決まっていない学習候補です。</p>
        <ol className="child-cards today-study-list">
          {recommendations.map(({ task, state, tutor, remaining }) =>
            <StudyCard key={task.id} task={task} phase={state.phases[0]} minutes={remaining.find(step => step.phase === state.phases[0])?.minutes}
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
