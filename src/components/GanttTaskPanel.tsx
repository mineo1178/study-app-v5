import {TutorInstructions,type TutorSave} from './TutorInstructions';
import type {DraftStep} from '../planning/tutor-dates';
import {MaterialBindingEditor} from './MaterialBindingEditor';
import {catalogCandidateInfo,catalogMaterialDisplay,registeredNameParts} from '../planning/catalog-display';
import {deadlineLabel} from '../planning/deadline-label';
import {taskDisplayName} from '../planning/material-display';
import {printMaterialDisplay} from '../planning/material-display';
import {previewScheduleRanges,type adoptedAudit} from '../planning/schedule-layers';
import type {RecoverySchedule} from '../planning/recovery-schedule';
import {taskLearningAlert} from '../planning/learning-alerts';
import {DEFAULT_CALENDAR} from '../planning/events';
import {progressFacts} from '../planning/progress-summary';
import {QuestionEditor,type QuestionSave} from './QuestionEditor';
import {WbsCell,type WbsSave} from './WbsCell';
import {TargetCell,type TargetSave} from './TargetCell';
import {lagIndicators} from '../planning/wbs-lag';
import {wbsDates,wbsProgress} from '../planning/wbs';
import {taskSuggestion,phaseName} from '../planning/schedule-proposals';
import { useEffect,useRef,useState,type ComponentProps } from 'react';
import { LegacyStudyGantt } from './LegacyStudyGantt';
import { ProgressComparison } from './ProgressComparison';
import { SUBJECTS } from '../review/model';
import { actualOf,type LearningSchedule,type ScheduleActual } from '../planning/schedule';
import { displayItem,endDisplay,targetDisplay,dayDisplay } from '../planning/gantt-display';
import type { PlanningTask } from '../planning/model';
import { tutorPhaseNames, tutorWorkflow } from '../planning/tutor-workflow';
import { downloadJson } from '../planning/download-json';
export function GanttTaskPanel({materialBinding,audit,recovery,draftSteps,task,plan,today,focusDay,rangeId,onRange,onRecord,busy,onClose,onOpen,legacyProps,onEdit,onTargetEdit,onQuestionSave,onTutorSave,proposal,alert=taskLearningAlert(task,plan,DEFAULT_CALENDAR,today)}:{materialBinding?:Omit<ComponentProps<typeof MaterialBindingEditor>,'task'>;audit:ReturnType<typeof adoptedAudit>;recovery:RecoverySchedule;draftSteps?:DraftStep[];task:PlanningTask;plan:LearningSchedule|null;today:string;focusDay?:string;rangeId:string;onRange:(id:string)=>void;onRecord:(rangeId:string,patch:Partial<Pick<ScheduleActual,'done'|'graded'|'corrected'>>)=>void;busy:boolean;onClose:()=>void;onOpen:()=>void;legacyProps:ComponentProps<typeof LegacyStudyGantt>;onEdit:WbsSave;onTargetEdit:TargetSave;onQuestionSave:QuestionSave;onTutorSave:TutorSave;proposal?:LearningSchedule|null;alert?:ReturnType<typeof taskLearningAlert>}){
 const [editing,setEditing]=useState(false);
 const panel=useRef<HTMLElement>(null),[proposedDay,setProposedDay]=useState(focusDay??today),item=displayItem(task,plan),range=item.ranges.find(r=>r.id===rangeId)??item.ranges[0],actual=range?actualOf(task,range.id):null,end=endDisplay(task,plan),target=targetDisplay(task,plan,legacyProps.tasks,today),facts=focusDay?dayDisplay(task,item,plan,focusDay):null;
 const wbs=wbsDates(task,plan),managed=wbsProgress(task,plan),progress=progressFacts(task,plan,today);
 const progressLabel=managed.value===null?managed.source:Math.round(managed.value*10)/10+'%（実績）';
 const displayedProgress=<p>現在の進捗 {progressLabel}{progress.manual!==null&&<> ／ 手動設定 {progress.manual}%</>}</p>;
 const indicators=lagIndicators([task],plan,today),title=taskDisplayName(task),candidate=catalogCandidateInfo(task),parts=registeredNameParts(task),warning=deadlineLabel(alert);
 const suggestion=item.stages?.length?null:taskSuggestion(task,plan);
 const proposalAllocations=previewScheduleRanges([task],plan,proposal)??recovery.allocations.filter(a=>a.taskId===task.id);
 const native=range&&plan?.items.find(i=>i.taskId===task.id)?.ranges.some(r=>r.id===range.id&&r.label===range.label&&r.units===range.units);
 const undated=plan?.sync&&!item.tutor&&task.status!=='completed'&&!item.stages?.length&&!item.ranges.some(r=>r.day)
  ?tutorWorkflow(task).phases:[];
 useEffect(()=>{panel.current?.focus({preventScroll:true});},[task.id]);
 if(draftSteps?.length)return <aside className="sheet-detail" aria-label="仮日程の課題詳細" tabIndex={-1} ref={panel} onKeyDown={event=>{if(event.key==='Escape')onClose();}}>
  <div className="sheet-detail-header"><div><small>{task.unit}・{focusDay}</small><h3>{title}</h3></div>
   <button type="button" aria-label="課題詳細を閉じる" onClick={onClose}>閉じる</button></div>
  {displayedProgress}
  <p>{draftSteps.some(step=>step.source==='calculation')?'毎日計算の反復予定':draftSteps.some(step=>step.source==='wbs')?'家庭教師WBSの工程案':'家庭教師の仮日程'}{alert.deadline.day&&' ／ 完了期限 '+alert.deadline.day}</p>
  <ul>{draftSteps.map((step,index)=><li key={index}>{step.source==='calculation'&&step.phase==='exercise'?'毎日計算・初回':tutorPhaseNames[step.phase]} 約{step.minutes}分
   {step.conditional?(step.phase==='review'?'・理解確認の結果次第':'・採点結果次第'):''}
   {step.kind==='recovery'?'・回復の別枠未承認':step.kind==='additional'?'・追加時間が必要':''}
   {step.wbsDay&&step.wbsDay!==step.day&&<small> ／ WBS {step.wbsDay}から調整</small>}
   {step.instruction&&<p>{step.instruction}</p>}</li>)}</ul>
  <p>工程は実績に合わせて進めます。追加時間や回復の別枠は保護者に確認しましょう。</p>
  <button type="button" className="sheet-start" onClick={onOpen}>学習を開く</button>
 </aside>;
 if(focusDay&&facts?.tutorSteps.length&&item.tutor&&plan?.sync)return <aside className="sheet-detail" aria-label="選択課題の詳細" tabIndex={-1} ref={panel} onKeyDown={event=>{if(event.key==='Escape')onClose();}}>
  <div className="sheet-detail-header"><div><small>{task.unit}／{SUBJECTS[task.subject as keyof typeof SUBJECTS]??task.subject}</small><h3>{title}</h3></div><button onClick={onClose} aria-label="課題詳細を閉じる">閉じる</button></div>
  {displayedProgress}
  <TutorInstructions task={task} plan={item.tutor} day={focusDay} today={today} onOpen={onOpen} onSave={onTutorSave}/>
 </aside>;
 return <aside className="sheet-detail" aria-label="選択課題の詳細" tabIndex={-1} ref={panel} onKeyDown={e=>{if(e.key==='Escape')onClose();}}><div className="sheet-detail-header"><div><small>{task.unit}／{SUBJECTS[task.subject as keyof typeof SUBJECTS]??task.subject}</small><h3>{title}</h3>{warning&&<p className={"sheet-deadline-badge sheet-deadline-"+warning.tone} role="note" title={warning.description} aria-label={warning.description}>{warning.tone==='overdue'?'⚠':'◷'} {warning.text}</p>}{candidate&&<p className="sheet-catalog-detail">{candidate.label}。台帳にある{candidate.count}資料の情報で、実taskIdとの同一性は未確定です。</p>}{parts&&<p className="sheet-name-parts">登録名の構成：教材カテゴリ「{parts.material}」＋課題「{parts.assignment}」。教材PDFの正式表題への照合とは別です。</p>}{(printMaterialDisplay(task)||catalogMaterialDisplay(task))&&<p className="sheet-original-name">元の登録：{task.materialName} ／ {task.title}。表示名のみ整理しています。</p>}</div><button onClick={onClose} aria-label="課題詳細を閉じる">閉じる</button></div>
 {item.tutor&&plan?.sync&&<TutorInstructions task={task} plan={item.tutor} day={focusDay} today={today} onOpen={onOpen} onSave={onTutorSave}/>}
 {undated.length>0&&<details><summary>未配置の残工程</summary><p>{undated.map(phase=>tutorPhaseNames[phase]).join(' → ')}（日程・分数未確定）</p></details>}
 <details><summary>{audit.conflict?'期限後予定・計画不整合':'採用済み予定の出典'}</summary>{audit.conflict&&<p>完了期限{audit.deadline?.slice(5).replace('-','/')}を超える予定が登録されています</p>}<p>{audit.detail}</p><p>正式期限・採用済み予定・手動日付を保持。未完了の期限超過とは別の判定です。</p><p>推奨予定（未採用）：{proposalAllocations.map(a=>a.day+' '+a.phase+' '+a.minutes+'分'+(a.recovery?'（期限後の回復案）':'')).join('／')||'配置なし'}</p><p>{recovery.jobs.find(j=>j.taskId===task.id)?.basis}。未確認：{recovery.jobs.find(j=>j.taskId===task.id)?.unknown.join('・')||'なし'}。仮見積、未保存。</p></details><dl className="sheet-detail-primary"><div className={alert.overdueDays?'sheet-overdue':''}><dt>判定に使う期限</dt><dd>{alert.deadline.day??'未設定'}{alert.deadline.day&&!alert.deadline.confirmed?'（仮案）':''}<small>{alert.deadline.source}</small></dd></div><div><dt>課題の状態</dt><dd>{task.status==='completed'?'完了':task.status==='in_progress'?'取り組み中':'未着手'}</dd></div><div><dt>期限超過日数</dt><dd>{alert.overdueDays?alert.overdueDays+'日':task.status==='completed'?'完了済み':alert.days===null?'期限未設定':'期限内'}</dd></div><div><dt>残作業</dt><dd>{progress.remainingUnits===null?'未測定':progress.remainingUnits+' / '+(progress.totalUnits??'未測定')}</dd></div><div><dt>開始予定日</dt><dd><WbsCell task={task} plan={plan} field="startDay" onSave={onEdit}>{wbs.start??'—'} {wbs.startSource==='提案'?'提案':wbs.start?'予定':''}</WbsCell></dd></div><div><dt>終了予定日</dt><dd><WbsCell task={task} plan={plan} field="endDay" onSave={onEdit}>{wbs.end??'—'} {wbs.endSource==='提案'?'提案':wbs.end?'予定':''}</WbsCell></dd></div><div><dt>目標終了日</dt><dd><TargetCell task={task} tasks={legacyProps.tasks} plan={plan} today={today} onSave={onTargetEdit}/></dd></div><div><dt>現在の進捗</dt><dd><WbsCell task={task} plan={plan} field="progress" onSave={onEdit}>{progressLabel}{progress.manual!==null&&<small className="wbs-source">手動設定 {progress.manual}%</small>}</WbsCell></dd></div><div><dt>完了・残件数</dt><dd>完了{task.status==='completed'?1:0}/1件・残り{task.status==='completed'?0:1}件</dd></div><div className="sheet-detail-delay"><dt>予定との差</dt><dd>{indicators.map((r,i)=><span key={i} className={'sheet-lag-'+r.tone} title={r.description}>{r.text} </span>)}</dd></div></dl>{materialBinding&&<MaterialBindingEditor key={task.id+'-'+(materialBinding.record?.revision??0)} task={task} {...materialBinding}/>}<QuestionEditor proposal={proposal} task={task} plan={plan} today={today} onSave={onQuestionSave}/><button className="sheet-start" onClick={onOpen}>学習を開く</button>
 <details><summary>進捗の根拠・赤紫分析</summary>{displayedProgress}<p>手動値はWBS管理用です。学習時間・採点・直し・タスク完了を変更しません。</p><ProgressComparison task={task} plan={plan} today={today}/></details>
 <details><summary>工程・範囲・学習実績</summary>{!!item.stages?.length&&<section aria-label="採用済みの工程"><h4>採用済み優先計画（仮見積）</h4>{item.stages.map((s,i)=><p key={i}>{s.day}：{phaseName(s.phase)} {s.minutes}分{s.conditional?'（必要な場合のみ）':''}</p>)}<p>範囲・作業量は未測定です。工程時間から実績進捗を計算しません。</p></section>}{item.ranges.length?<><label>範囲 <select aria-label="詳細の対象範囲" value={range?.id??''} onChange={e=>onRange(e.target.value)}>{item.ranges.map(r=><option key={r.id} value={r.id}>{r.label}（予定 {r.day??'未配置'}／{r.minutes}分）</option>)}</select></label>{range&&<><p>{range.label}／作業量 {range.units}／予定 {range.day??'未配置'}・{range.minutes}分／実績日 {actual?.actualDay??'未記録'}</p>{native?<>{(['done','graded','corrected'] as const).map((key,i)=><label key={key}><input type="checkbox" disabled={busy} checked={actual?.[key]??false} onChange={e=>onRecord(range.id,{[key]:e.target.checked})}/>{['範囲終了','採点済み','直し済み'][i]}</label>)}<p>範囲の記録は学習時間や課題全体の完了を変更しません。</p><details><summary>日付の変更提案</summary><p>ローカルの正式予定は上書きしません。提案を元ファイルへ反映し、新revisionを取り込んでください。</p><input aria-label="詳細の変更提案日" type="date" value={proposedDay} onChange={e=>setProposedDay(e.target.value)}/><button disabled={!proposedDay} onClick={()=>downloadJson('schedule-proposal.json',{planId:plan?.planId,revision:plan?.revision,taskId:task.id,rangeId:range.id,proposedDay})}>変更提案を保存</button></details></>:<p>旧タスクの範囲は下の既存計画フォームで編集できます。</p>}</>}</>:<p>日別の範囲・作業量は未登録です。予定を推測で配置しません。</p>}</details>

 <details><summary>固定目標・手動変更履歴</summary>{task.planning?.questionGoal&&<p>現在の数量固定目標 r{task.planning.questionGoal.revision}：{task.planning.questionGoal.reason}</p>}{task.planning?.questionGoalHistory?.map(g=><p key={g.id}>旧数量固定目標 r{g.revision}：{g.plan.targetDay??Object.keys(g.plan.daily).sort().at(-1)??'未算出'}／{g.plan.label}／{g.reason}</p>)}<p>元の採用済み終了予定日：{end.day??'未設定'}（{end.source}）{end.conflict&&<>／既存手動 {end.conflict}（保持）</>}</p><p>固定・履歴目標：{target.day??'未設定'}（{target.label}）</p>{task.planning?.baselineHistory.map(b=><p key={b.id}>旧基準 {b.targetDay??'未設定'}／{b.createdDay}</p>)}{task.planning?.targetRevisions?.map(change=><div key={change.id}><p>目標revision {change.revision}：{change.oldTargetDay??'未算出'} → {change.newTargetDay}</p><p>{change.reason}{change.memo?' ／ '+change.memo:''}</p></div>)}{task.planning?.wbs&&<p>WBS更新：{task.planning.wbs.updatedBy} ／ {new Date(task.planning.wbs.updatedAt).toLocaleString('ja-JP')}</p>}<p>保存済み学習履歴 {task.history.length}件。既存の学習画面で確認できます。</p></details>
 <details><summary>ローカル提案の根拠</summary>{end.reference.map((d,i)=><p key={i}>参考：{d}（未採用）</p>)}{suggestion?<><p>推奨終了 {suggestion.recommendedEndDate}（未採用・仮見積）</p>{suggestion.phases.map((p,i)=><p key={i}>{p.day}：{phaseName(p.phase)} {p.minutes}分</p>)}</>:<p>未採用の工程提案はありません。</p>}{facts&&<p>{focusDay}：日別予定 {facts.planned?(facts.minutes===null?'時間・数量未確認':facts.minutes+'分'):'なし'} ／ 実績 {facts.actual?facts.seconds+'秒・'+facts.actualRanges+'範囲記録':'なし'}</p>}</details>
<details onToggle={e=>setEditing(e.currentTarget.open)}><summary>旧計画・範囲を編集</summary><p>既存の保存・競合検証を使用します。取り込んだローカル計画はこのフォームでは書き換えず、元ファイルの改訂が必要です。</p>{editing&&<LegacyStudyGantt key={task.id} {...legacyProps} editorOnly initialTaskId={task.id}/>}</details></aside>;
}
