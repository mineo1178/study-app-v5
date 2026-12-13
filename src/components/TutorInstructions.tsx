import { useEffect, useRef, useState } from 'react';
import type { PlanningTask } from '../planning/model';
import { tutorPhaseNames, tutorStepPending, tutorWorkflow, type TutorRecordAction, type TutorPlan, type TutorStep } from '../planning/tutor-workflow';

export type TutorSave = (task: PlanningTask, action: TutorRecordAction) => Promise<void>;

export function TutorInstructions({ task, plan, day, today, onOpen, onSave, provisionalSteps, guided = false, onContinue }: {
  task: PlanningTask;
  plan: TutorPlan;
  day?: string;
  today: string;
  onOpen?: () => void;
  onSave: TutorSave;
  provisionalSteps?: (TutorStep & {instruction?:string})[];
  guided?: boolean;
  onContinue?: () => void;
}) {
  const state = tutorWorkflow(task);
  const next = state.phases[0];
  const date = day ?? plan.steps.find(step => step.phase === next)?.day;
  const steps = plan.steps.filter(step => step.day === date && tutorStepPending(state,step));
  const scheduled = plan.steps.filter(step => step.day >= today && tutorStepPending(state,step));
  const remaining = plan.remaining?.filter(step => state.phases.includes(step.phase)) ?? [];
  const unlisted = state.phases.filter(phase=>!scheduled.some(step=>step.phase===phase)&&!remaining.some(step=>step.phase===phase));
  const canReview = !state.retryDay || today > state.retryDay;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmExercise, setConfirmExercise] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (guided && next !== 'exercise') heading.current?.focus();
  }, [guided, next]);
  if (task.status === 'completed') return null;
  if (plan.wbs?.calculation) return <section className="sheet-tutor-instructions" aria-label="家庭教師からの指示">
    <h4>毎日計算 {task.title}</h4>
    <p>WBSの見込み {plan.wbs.startDay} 〜 {plan.wbs.targetDay}</p>
    <ul>{plan.wbs.hints.filter(hint => !day || hint.day === day).map(hint =>
      <li key={hint.day+hint.phase}>{hint.day} {tutorPhaseNames[hint.phase]} 約{hint.minutes}分。{hint.instruction}</li>)}</ul>
    {onOpen && <button type="button" onClick={onOpen}>毎日計算を開く</button>}
  </section>;

  async function save(action: TutorRecordAction) {
    setError('');
    setSaving(true);
    try {
      await onSave(task, action);
      if (action.phase === 'defer') onContinue?.();
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : '記録を保存できません。'); }
    finally { setSaving(false); }
  }

  const instructions = {
    exercise: '教材を開いて取り組もう。範囲が終わったら記録しよう。',
    grading: state.graded ? '採点した答案で、まちがえた数と問題番号を確認して記録しよう。' :
      '答え合わせをして、まちがえた数と問題番号を記録しよう。',
    correction: state.graded && state.count !== null ?
      'まちがえた問題を、解答を閉じてもう一度解こう。' :
      '答え合わせのあと、まちがいがあれば解き直そう。',
    check: '解答を見ずに自分で解き、理由や考え方を説明しよう。',
    review: '前に手が止まったところを振り返り、もう一度自分で解こう。',
  };
  const missingNumbers = state.count !== null && state.count > state.questions.length;
  const showNumbers = (next === 'correction' || next === 'review' || next === 'check') && state.questions.length > 0;
  const timerPending = task.isRunning || (task.currentDuration ?? 0) > 0;
  const deferred = state.deferredDay === today;
  const blocked = saving || timerPending || deferred || task.pendingSync;
  const showAssessment = next === 'grading' || next === 'correction' && missingNumbers;

  const nextMinutes = scheduled.find(step => step.phase === next)?.minutes ??
    provisionalSteps?.find(step => step.phase === next && step.day === today)?.minutes ??
    plan.remaining?.find(step => step.phase === next)?.minutes;
  const splitPhase = (next === 'exercise' || next === 'correction') &&
    (plan.steps.some(step => step.phase === next && step.day > today) || remaining.some(step => step.phase === next));
  const spansDays = (entries: Pick<TutorPlan['steps'][number], 'day' | 'phase'>[]) =>
    new Set(entries.filter(step => step.phase === 'exercise').map(step => step.day)).size > 1;
  const splitExercise = next === 'exercise' && (splitPhase || !!state.deferredDay || spansDays(plan.steps) || spansDays(plan.wbs?.hints ?? []) || spansDays(provisionalSteps ?? []) ||
    !!provisionalSteps?.some(step => step.phase === 'exercise' && step.day > today));
  const wbsHints = plan.wbs?.hints.filter(hint => hint.phase === next) ?? [];
  const guideDay = guided ? today : date;
  const hint = wbsHints.find(entry => entry.day === guideDay) ??
    provisionalSteps?.find(entry => entry.phase === next && entry.day === guideDay && entry.instruction) ??
    wbsHints.find(entry => entry.day >= today) ?? wbsHints.at(-1);
  return <section className={`sheet-tutor-instructions${guided ? ' sheet-tutor-guided' : ''}`} aria-label="家庭教師からの指示">
    <h4 ref={heading} tabIndex={guided ? -1 : undefined}>{guided ? '次にやること' : '家庭教師からの指示' + (date ? '　' + date : '')}</h4>
    {!guided && <>
      <p>{task.materialName} ／ {task.title}</p>
      <p>範囲 {plan.scope ?? '未確認'}</p>
      {plan.wbs && <p>WBSの見込み {plan.wbs.startDay} 〜 {plan.wbs.targetDay}{!plan.wbs.hints.length && ' ／ 工程日・指示は未登録'}</p>}
      {scheduled.length > 0 && <p>配置済みの残工程 {scheduled[0].day} 〜 {scheduled.at(-1)!.day}</p>}
      {plan.recoveryDeadline && <p className="sheet-deadline-badge sheet-deadline-overdue">期限後の回復予定（確定期限 {plan.recoveryDeadline}）</p>}
    </>}
    {!guided && steps.length > 0 && <ul>{steps.map((step, index) => <li key={index}>
      <strong>{tutorPhaseNames[step.phase]}{step.conditional && state.count === null && '（予備枠）'}</strong>
      {' '}{step.minutes}分{step.estimated && '（仮見積）'}。{step.phase === 'grading' && next === 'exercise'
        ? '全範囲の演習を終えてから採点しよう。' : instructions[step.phase]}
      {plan.wbs?.hints.filter(entry=>entry.phase===step.phase&&entry.day===step.day).map(entry=><p key={entry.phase}>{entry.instruction}</p>)}
    </li>)}</ul>}
    {!guided && (scheduled.length > 0 || remaining.length > 0 || unlisted.length > 0) && <details>
      <summary>予定済み工程と残工程</summary>
      {scheduled.length > 0 && <ul aria-label="予定済み工程">{scheduled.map((step,index)=>
        <li key={index}>{step.day} {tutorPhaseNames[step.phase]} {step.minutes}分{step.conditional && state.count === null && '（予備枠）'}</li>)}</ul>}
      {(remaining.length > 0 || unlisted.length > 0) && <>
        <p>未配置の残工程{remaining.length > 0 && '（仮'+remaining.reduce((sum,step)=>sum+step.minutes,0)+'分）'}</p>
        <ul aria-label="残工程">{remaining.map(step=>
          <li key={step.phase}>{tutorPhaseNames[step.phase]} {step.minutes}分{step.conditional && state.count === null && '（予備枠）'}</li>)}
          {unlisted.map(phase=><li key={phase}>{tutorPhaseNames[phase]}（時間未確認）</li>)}</ul>
      </>}
    </details>}
    {next ? <p><strong>{guided ? '' : '次にやること '}{tutorPhaseNames[next]}{guided && nextMinutes ? '（約' + nextMinutes + '分）' : ''}</strong>。{instructions[next]}</p> :
      <p>理解確認までできました。</p>}
    {guided && plan.scope && <p>範囲 {plan.scope}</p>}
    {hint?.instruction && (guided || !steps.some(step=>step.phase===next&&step.day===hint.day)) && <p>{hint.instruction}</p>}
    {!guided && !!plan.wbs?.hints.length && <details><summary>残工程のWBS根拠</summary><ul>
      {plan.wbs.hints.filter(entry=>state.phases.includes(entry.phase)).map(entry=>
        <li key={entry.day+entry.phase}>{entry.day} {tutorPhaseNames[entry.phase]} 約{entry.minutes}分。{entry.instruction}</li>)}
    </ul></details>}
    {guided && timerPending && <p>先にタイマーを止めて、学習時間を保存しよう。</p>}
    {task.pendingSync && <p role="status">学習記録の同期が完了すると工程を記録できます。</p>}
    {guided && deferred && <p>残ったところは次の学習プランに入ります。</p>}
    {guided && splitPhase && !splitExercise && <p>範囲がまだ残っていたら、時間を保存して今日はここまでにしよう。</p>}
    {showNumbers && <p>解き直す問題 {state.questions.join('、')}</p>}
    {next === 'correction' && missingNumbers && <p>番号が未登録の誤答は、採点した答案で確認しよう。</p>}
    {next === 'exercise' && <>{onOpen && <button onClick={onOpen}>学習を開く</button>}
      {splitExercise ? <>
        <p>この演習は分かれています。今日の分で終わるときは、学習時間を保存して「今日はここまで」を押そう。</p>
        {!deferred && <>
          <button type="button" disabled={blocked} onClick={() => void save({ phase: 'defer' })}>今日はここまで（今日の分だけ終了）</button>
          {!confirmExercise && <button type="button" disabled={blocked} onClick={() => setConfirmExercise(true)}>課題全体の演習を終えた</button>}
          {confirmExercise && <fieldset>
            <legend>別の日に予定されていた分も含め、すべての演習が終わりましたか？</legend>
            <button type="button" disabled={blocked} onClick={() => void save({ phase: 'exercise' })}>全範囲を終えたので採点へ</button>
            <button type="button" onClick={() => setConfirmExercise(false)}>戻る</button>
          </fieldset>}
        </>}
      </> : <button disabled={blocked} onClick={() => void save({ phase: 'exercise' })}>{guided ? '範囲の演習を終えた' : '演習を終えた'}</button>}
    </>}
    {showAssessment && <form key={next} onSubmit={event => {
      event.preventDefault();
      if (blocked) return;
      const form = new FormData(event.currentTarget);
      const questions = String(form.get('questions') ?? '').split(/[、,，\n]+/).map(q => q.trim()).filter(Boolean);
      void save({ phase: 'grading', count: next === 'correction' ? state.count! : Number(form.get('count')), questions });
    }}>
      {next === 'grading' && <label>{guided ? 'まちがえた数（誤答数）' : '誤答数'} <input type="number" name="count" min={0} max={100000} required defaultValue={state.count ?? ''}/></label>}
      <label>誤答の問題番号 <input name="questions" defaultValue={state.questions.join('、')} placeholder="答案に番号がある場合に入力"/></label>
      <button disabled={blocked}>{next === 'grading' ? '採点結果を記録' : '問題番号を記録'}</button>
    </form>}
    {next === 'correction' && <button disabled={blocked} onClick={() => void save({ phase: 'correction' })}>解き直しを終えた</button>}
    {next === 'check' && <><button disabled={blocked} onClick={() => void save({ phase: 'check', passed: true })}>自力で解けた</button>
      <button disabled={blocked} onClick={() => void save({ phase: 'check', passed: false })}>まだ解けない</button></>}
    {next === 'review' && <button disabled={blocked || !canReview} onClick={() => void save({ phase: 'review' })}>{canReview ? '再復習を終えた' : '翌日以降に再復習'}</button>}
    {guided && onContinue && (!next || deferred || next === 'review' && !canReview ?
      <button type="button" onClick={onContinue}>今日のプランに戻る</button> :
      !splitExercise && <button type="button" disabled={blocked} onClick={() => void save({ phase: 'defer' })}>今日はここまで</button>)}
    {error && <p role="alert">{error}</p>}
  </section>;
}
