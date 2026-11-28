import { useState } from 'react';
import type { PlanningTask } from '../planning/model';
import { tutorPhaseNames, tutorWorkflow, type TutorAction, type TutorPlan } from '../planning/tutor-workflow';

export type TutorSave = (task: PlanningTask, action: TutorAction) => Promise<void>;

export function TutorInstructions({ task, plan, day, today, onOpen, onSave }: {
  task: PlanningTask;
  plan: TutorPlan;
  day?: string;
  today: string;
  onOpen: () => void;
  onSave: TutorSave;
}) {
  const state = tutorWorkflow(task);
  const next = state.phases[0];
  const date = day ?? plan.steps.find(step => step.phase === next)?.day;
  const steps = plan.steps.filter(step => step.day === date && state.phases.includes(step.phase));
  const scheduled = plan.steps.filter(step => step.day >= today && state.phases.includes(step.phase));
  const remaining = plan.remaining?.filter(step => state.phases.includes(step.phase)) ?? [];
  const unlisted = state.phases.filter(phase=>!scheduled.some(step=>step.phase===phase)&&!remaining.some(step=>step.phase===phase));
  const canReview = !state.retryDay || today > state.retryDay;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  if (task.status === 'completed') return null;

  async function save(action: TutorAction) {
    setError('');
    setSaving(true);
    try { await onSave(task, action); }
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
  const blocked = saving || task.isRunning || (task.currentDuration ?? 0) > 0;
  const showAssessment = next === 'grading' || next === 'correction' && missingNumbers;

  return <section className="sheet-tutor-instructions" aria-label="家庭教師からの指示">
    <h4>家庭教師からの指示{date ? '　' + date : ''}</h4>
    <p>{task.materialName} ／ {task.title}</p>
    <p>範囲 {plan.scope ?? '未確認'}</p>
    <p>家庭教師CLIが学習記録と空き枠から配置。分数は工程ごとの仮見積です。</p>
    {plan.recoveryDeadline && <p className="sheet-deadline-badge sheet-deadline-overdue">期限後の回復予定（確定期限 {plan.recoveryDeadline}）</p>}
    {steps.length > 0 && <ul>{steps.map((step, index) => <li key={index}>
      <strong>{tutorPhaseNames[step.phase]}{step.conditional && state.count === null && '（予備枠）'}</strong>
      {' '}{step.minutes}分{step.estimated && '（仮見積）'}。{instructions[step.phase]}
    </li>)}</ul>}
    {(scheduled.length > 0 || remaining.length > 0 || unlisted.length > 0) && <details>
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
    {next ? <p><strong>次にやること {tutorPhaseNames[next]}</strong>。{instructions[next]}</p> :
      <p>理解確認までできました。課題の状態を確認しよう。</p>}
    {showNumbers && <p>解き直す問題 {state.questions.join('、')}</p>}
    {next === 'correction' && missingNumbers && <p>番号が未登録の誤答は、採点した答案で確認しよう。</p>}
    {next === 'exercise' && <><button onClick={onOpen}>学習を開く</button>
      <button disabled={blocked} onClick={() => void save({ phase: 'exercise' })}>演習を終えた</button></>}
    {showAssessment && <form key={next} onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const questions = String(form.get('questions') ?? '').split(/[、,，\n]+/).map(q => q.trim()).filter(Boolean);
      void save({ phase: 'grading', count: next === 'correction' ? state.count! : Number(form.get('count')), questions });
    }}>
      {next === 'grading' && <label>誤答数 <input type="number" name="count" min={0} max={100000} required defaultValue={state.count ?? ''}/></label>}
      <label>誤答の問題番号 <input name="questions" defaultValue={state.questions.join('、')} placeholder="答案に番号がある場合に入力"/></label>
      <button disabled={blocked}>{next === 'grading' ? '採点結果を記録' : '問題番号を記録'}</button>
    </form>}
    {next === 'correction' && <button disabled={blocked} onClick={() => void save({ phase: 'correction' })}>解き直しを終えた</button>}
    {next === 'check' && <><button disabled={blocked} onClick={() => void save({ phase: 'check', passed: true })}>自力で解けた</button>
      <button disabled={blocked} onClick={() => void save({ phase: 'check', passed: false })}>まだ解けない</button></>}
    {next === 'review' && <button disabled={blocked || !canReview} onClick={() => void save({ phase: 'review' })}>{canReview ? '再復習を終えた' : '翌日以降に再復習'}</button>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
