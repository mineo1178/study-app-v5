import { assignmentsOn } from '../planning/child-study';
import type { PlanningTask } from '../planning/model';
import type { LearningSchedule } from '../planning/schedule';
import { tutorAgenda } from '../planning/study-pacemaker';
import { tutorPhaseNames } from '../planning/tutor-workflow';
import { SUBJECTS } from '../review/model';
import './ChildStudy.css';

export function TodayStudyPlan({ tasks, plan, today, capacity, loading, error, onOpen, onSchedule }: {
  tasks: PlanningTask[];
  plan: LearningSchedule | null;
  today: string;
  capacity?: number;
  loading: boolean;
  error: string;
  onOpen: (id: string) => void;
  onSchedule: () => void;
}) {
  const agenda = tutorAgenda(tasks, plan, today);
  const due = agenda.filter(({ steps, state }) => state.phases.length && steps.some(step => step.day === today));
  const manual = assignmentsOn(tasks, plan, today).filter(entry => !entry.completed &&
    !due.some(({ task }) => task.id === entry.task.id) &&
    !agenda.some(({ task, state }) => task.id === entry.task.id && state.deferredDay === today));
  const next = agenda.flatMap(entry => entry.steps.filter(step => step.day > today).map(step => ({ ...entry, step })))
    .sort((a, b) => a.step.day.localeCompare(b.step.day))[0];
  const paused = capacity === 0;
  const date = new Date(today + 'T00:00:00+09:00').toLocaleDateString('ja-JP', {
    timeZone: 'Asia/Tokyo', month: 'long', day: 'numeric', weekday: 'long',
  });
  const actionName = {
    exercise: '学習を始める', grading: '採点する', correction: '解き直す', check: '理解を確認する', review: '復習する',
  };

  return <section className="child-study today-study-plan" aria-label="今日の学習プラン">
    <header className="child-heading">
      <div><h2>今日の学習プラン</h2><p>{date}</p></div>
      <button type="button" className="child-secondary" onClick={onSchedule}>これからの予定</button>
    </header>
    {loading && !plan && <p role="status">今日の予定を読み込んでいます…</p>}
    {error && <p role="status">予定を更新できませんでした。時間をおいて開き直してください。</p>}
    {paused ? <p className="child-finished">今日はお休みです。</p> : <>
      {!loading && !due.length && !manual.length && <p className="child-finished">今日これから取り組む予定はありません。</p>}
      {!!(due.length || manual.length) && <ol className="child-cards today-study-list">
        {due.map(({ task, tutor, state, steps }) => {
          const phase = state.phases[0];
          const minutes = steps.filter(step => step.day === today && step.phase === phase).reduce((sum, step) => sum + step.minutes, 0);
          const retry = phase === 'review' && !!state.retryDay && state.retryDay >= today;
          return <li className={`child-card child-${task.subject} min-w-0`} key={task.id}>
            <span className="child-subject">{SUBJECTS[task.subject as keyof typeof SUBJECTS] ?? task.subject}</span>
            <p className="child-material">{task.materialName}</p>
            <h3>{task.title}</h3>
            {tutor.scope && <p>{tutor.scope}</p>}
            <p><strong>{tutorPhaseNames[phase]}</strong>{minutes > 0 ? ` · 約${minutes}分` : ' · 目安時間未定'}</p>
            <button type="button" className="child-start" disabled={retry} onClick={() => onOpen(task.id)}>
              {retry ? '明日から再復習' : task.isRunning ? 'タイマーに戻る' : actionName[phase]}
            </button>
          </li>;
        })}
        {manual.map(({ task, scopes, knownMinutes }) => <li className={`child-card child-${task.subject} min-w-0`} key={task.id}>
          <span className="child-subject">{SUBJECTS[task.subject as keyof typeof SUBJECTS] ?? task.subject}</span>
          <p className="child-material">{task.materialName}</p>
          <h3>{task.title}</h3>
          {scopes.length > 0 && <p>{scopes.join('／')}</p>}
          <p><strong>演習</strong>{knownMinutes > 0 && ` · 約${Math.round(knownMinutes)}分`}</p>
          <button type="button" className="child-start" onClick={() => onOpen(task.id)}>学習を始める</button>
        </li>)}
      </ol>}
    </>}
    {!loading && (paused || !due.length && !manual.length) && next && <p className="today-study-next">
      次の予定は {next.step.day.slice(5).replace('-', '/')}、{next.task.title}の{tutorPhaseNames[next.step.phase]}（約{next.step.minutes}分）です。
    </p>}
  </section>;
}
