import {catalogCandidateInfo} from '../planning/catalog-display';
import {deadlineLabel} from '../planning/deadline-label';
import {taskDisplayTitle} from '../planning/material-display';
import {adoptedDay,adoptedAudit,previewScheduleRanges} from '../planning/schedule-layers';
import type {RecoverySchedule} from '../planning/recovery-schedule';
import {learningAlerts} from '../planning/learning-alerts';
import {tutorPhaseNames} from '../planning/tutor-workflow';
import {tutorAgenda} from '../planning/study-pacemaker';
import type {DraftStep,TutorDateProjection} from '../planning/tutor-dates';
import {EventRow} from './EventRow';
import {automaticDeadline,DEFAULT_CALENDAR,roundStudyStart,type EventCalendar,type DeadlineChange} from '../planning/events';
import {PaceDashboard} from './PaceDashboard';
import {ProgressComparison} from './ProgressComparison';
import {ganttLag} from '../planning/gantt-lag';
import {lagIndicators,shortPoints} from '../planning/wbs-lag';
import {progressSummary} from '../planning/progress-summary';
import {completionPercent} from '../planning/dashboard';
import {lightningPoints} from '../planning/lightning';
import {WbsCell,type WbsSave} from './WbsCell';
import {wbsProgress} from '../planning/wbs';
import {referenceSummary} from '../planning/schedule-reference';
import { useEffect,useMemo,useRef,useState,type CSSProperties } from 'react';
import type { PlanningTask } from '../planning/model';
import type { LearningSchedule } from '../planning/schedule';
import { addDays,monday } from '../planning/model';
import { SUBJECTS } from '../review/model';
import { ganttRows,contiguousRuns,gridDay,taskCounts,compareRounds,type GanttRow } from '../planning/gantt-grid';
import './ScheduleGrid.css';
const short=(day:string)=>`${Number(day.slice(5,7))}/${Number(day.slice(8))}`;
const weekday=(day:string)=>new Date(day+'T00:00:00Z').getUTCDay();
const phaseLabel={exercise:'演習',grading:'採点',correction:'直し',check:'確認',review:'再復習'} as const;
export function ScheduleGrid({recovery,tutorDates,tasks,plan,today,start,span,onStart,onSpan,onSelect,selectedId,children,onManage,onDetails,onEdit,importDisabled,proposal,calendar=DEFAULT_CALENDAR,deadlineHistory=[]}:{recovery:RecoverySchedule;tutorDates:TutorDateProjection;tasks:PlanningTask[];plan:LearningSchedule|null;today:string;start:string;span:number;onStart:(d:string)=>void;onSpan:(n:number)=>void;onSelect:(id:string,day?:string,draft?:DraftStep[])=>void;selectedId:string;children?:React.ReactNode;onManage:()=>void;onDetails:()=>void;onEdit:WbsSave;importDisabled:boolean;proposal?:LearningSchedule|null;calendar?:EventCalendar;deadlineHistory?:DeadlineChange[]}){
 const [analyzing,setAnalyzing]=useState(false),[centerKey,setCenterKey]=useState(0);
 const [expanded,setExpanded]=useState<Set<string>>(()=>new Set()),scroll=useRef<HTMLDivElement>(null),days=useMemo(()=>Array.from({length:span},(_,i)=>addDays(start,i)),[start,span]);
 const [incompleteOnly,setIncompleteOnly]=useState(true);
 const [scenario,setScenario]=useState<'overlay'|'plus15'|'plus30'|'allRequired'>('overlay');
 const draft=scenario==='overlay'?tutorDates.plus30:tutorDates[scenario];
 const showRecovery=scenario==='overlay';
 const taskInfo=[...draft.byTask.values()];
 const draftRows=taskInfo.filter(row=>row.parts.length||row.reason&&!row.dated);
 const draftSteps=showRecovery?draft.steps:draft.steps.filter(step=>step.kind!=='recovery');
 const datedDraftIds=new Set(draftSteps.map(step=>step.taskId));
 const dailySlots=[...draft.byDate].slice(0,7);
 const visibleTasks=useMemo(()=>incompleteOnly?tasks.filter(task=>task.status!=='completed'):tasks,[tasks,incompleteOnly]);
 const agendaByTask=useMemo(()=>new Map(tutorAgenda(tasks,plan,today,calendar).map(entry=>[entry.task.id,entry])),[tasks,plan,today,calendar]);
 const tutorStepsByTask=useMemo(()=>new Map([...agendaByTask].map(([id,entry])=>[id,entry.steps])),[agendaByTask]);
 const nextTutor=tasks.flatMap(task=>(tutorStepsByTask.get(task.id)??[]).map(step=>({task,step})))
  .filter(({step})=>step.day>=today).sort((a,b)=>a.step.day.localeCompare(b.step.day))[0];
 const week=monday(today),nextWeek=addDays(week,7),followingWeek=addDays(week,14);
 const forecast=[
  {label:'今週',start:week,end:nextWeek},
  {label:'来週',start:nextWeek,end:followingWeek},
  {label:'今後の見込み',start:followingWeek,end:'9999'},
 ].map(period=>{
  const matching=[...tutorStepsByTask.values()].flatMap(steps=>steps.filter(step=>step.day>=today&&step.day>=period.start&&step.day<period.end));
  const firstDay=matching.map(step=>step.day).sort()[0];
  const within=(day:string)=>day>=today&&day>=period.start&&day<period.end;
  const forecastDays=[...draft.byDate].filter(([day])=>within(day)).map(([,info])=>info);
  return {...period,firstDay,minutes:forecastDays.reduce((n,info)=>n+info.booked,0),
   proposed:forecastDays.reduce((n,info)=>n+info.proposal,0),
   recovery:forecastDays.reduce((n,info)=>n+info.recovery,0),
   shortfall:taskInfo.filter(row=>row.deadline&&within(row.deadline))
    .reduce((n,row)=>n+row.requiredShortfall+row.conditionalShortfall,0)};
 });
 const totals=progressSummary(tasks,plan,today);
 const reference=referenceSummary(tasks,plan,start,days.at(-1)!);
 const proposalAllocations=previewScheduleRanges(tasks,plan,proposal)??recovery.allocations;
 const groupKeys=useMemo(()=>ganttRows(visibleTasks,plan).filter(r=>r.kind!=='task').map(r=>r.key),[visibleTasks,plan]);
 const collapsed=useMemo(()=>new Set(groupKeys.filter(key=>!expanded.has(key))),[groupKeys,expanded]);
 const rows=useMemo(()=>ganttRows(visibleTasks,plan,collapsed),[visibleTasks,plan,collapsed]);
 const dayHeaders=days.map(day=><strong role="columnheader" key={day} className={(day===today?'sheet-today ':'')+([0,6].includes(weekday(day))?'sheet-weekend':'')}>
   {short(day)} {'日月火水木金土'[weekday(day)]}{day===today&&<small>今日</small>}
   {draft.byDate.has(day)&&<small className="sheet-day-budget">
    確{draft.byDate.get(day)!.booked} 仮{draft.byDate.get(day)!.proposal}
    <br/>不足{draft.byDate.get(day)!.additional}{showRecovery&&draft.byDate.get(day)!.recovery>0?' 別'+draft.byDate.get(day)!.recovery:''}
   </small>}
  </strong>);
 useEffect(()=>{const el=scroll.current;if(!el)return;const axis=el.querySelector('.sheet-axis'),cell=el.querySelector('.sheet-axis .sheet-today');if(!axis||!cell)return;const left=axis.getBoundingClientRect().left-el.getBoundingClientRect().left+el.scrollLeft,offset=cell.getBoundingClientRect().left-axis.getBoundingClientRect().left,fixed=(el.querySelector('.sheet-name')?.getBoundingClientRect().width??0)+(el.querySelector('.wbs-progress')?.getBoundingClientRect().width??0);el.scrollLeft=span===29?Math.max(0,left+offset-fixed-(Math.max(74,el.clientWidth-fixed)-74)/2):0;},[start,span,centerKey]);
 const toggle=(key:string)=>setExpanded(old=>{const next=new Set(old);if(next.has(key))next.delete(key);else next.add(key);return next;});
 function renderRow(row:GanttRow){const counts=taskCounts(row.tasks),indicators=lagIndicators(row.tasks,plan,today,row.kind!=='task'),task=row.task,audits=row.tasks.map(t=>adoptedAudit(t,plan,calendar)),facts=days.map(day=>({...gridDay(row.tasks,plan,day),planned:row.tasks.some(t=>adoptedDay(t,plan,day))})),suggestions=proposalAllocations.filter(a=>row.tasks.some(t=>t.id===a.taskId)),progress=task?wbsProgress(task,plan):null;
 const tutorButtons=days.flatMap((day,index)=>{
  const steps=row.tasks.flatMap(t=>(tutorStepsByTask.get(t.id)??[]).filter(step=>step.day===day));
  if(!steps.length)return [];
  const names=[...new Set(steps.map(step=>tutorPhaseNames[step.phase]))].join('・');
  const label=task?[...new Set(steps.map(step=>phaseLabel[step.phase]))].join('・'):steps.length+'工程';
  const recovery=row.tasks.some(t=>{
   const entry=agendaByTask.get(t.id);
   return entry?.deadline&&day>entry.deadline&&entry.steps.some(step=>step.day===day);
  });
  const detail=(task?taskDisplayTitle(task):row.label)+' '+day+' 家庭教師の予定 '+names+(recovery?'（期限後の回復）':'');
  return [<button type="button" key={day} className={'sheet-run sheet-plan sheet-tutor'+(recovery?' sheet-tutor-recovery':'')} data-tutor-day={day}
   style={{left:`calc(${index} * var(--day-width) + 2px)`,width:'calc(var(--day-width) - 4px)'}}
   title={detail} aria-label={detail} onClick={event=>{event.stopPropagation();if(task)onSelect(task.id,day);else toggle(row.key);}}>{recovery?'回復 ':''}{label}</button>];
 });
 const draftButtons=days.flatMap((day,index)=>{
  const matching=row.tasks.flatMap(t=>draft.byTask.get(t.id)?.steps.filter(step=>step.day===day&&(showRecovery||step.kind!=='recovery'))??[]);
  if(!matching.length)return [];
  const recovery=matching.every(step=>step.kind==='recovery');
  const needsTime=matching.some(step=>step.kind==='additional');
  const minutes=matching.reduce((n,step)=>n+step.minutes,0);
  const phases=[...new Set(matching.map(step=>phaseLabel[step.phase]))];
  const scope=recovery?'回復の仮日程（別枠未承認）':needsTime?'仮日程（追加時間が必要）':'仮日程';
  const name=(task?.title??row.label)+' '+day+' '+scope+' '+phases.join('・')+' 約'+minutes+'分';
  return [<button type="button" key={'draft'+day} className={'sheet-run sheet-tutor-draft'+(recovery?' is-recovery':needsTime?' needs-time':'')}
   aria-label={name} title={name} data-draft-day={day}
   style={{left:`calc(${index} * var(--day-width) + 2px)`,width:'calc(var(--day-width) - 4px)'}}
   onClick={event=>{event.stopPropagation();if(task)onSelect(task.id,day,matching);else toggle(row.key);}}>
   {task?phases[0]+(phases.length>1?'＋':''):'仮'} {minutes}分{recovery?' 別':''}</button>];
 });
 const taskSteps=task?tutorStepsByTask.get(task.id)??[]:[];
 const forecastStart=taskSteps[0]?.day;
 const forecastEnd=taskSteps.at(-1)?.day;
 const rail=forecastStart&&forecastEnd&&task?.status!=='completed'
  ?contiguousRuns(days.map(day=>day>=forecastStart&&day<=forecastEnd))[0]:null;
 const forecastBar=rail&&task&&<button type="button" className="sheet-run sheet-tutor-window"
  style={{left:`calc(${rail.start} * var(--day-width) + 2px)`,width:`calc(${rail.end-rail.start+1} * var(--day-width) - 4px)`}}
  aria-label={task.title+'の配置済み期間 '+forecastStart+'〜'+forecastEnd} title="配置済みの学習期間"
  onClick={event=>{event.stopPropagation();onSelect(task.id);}}/>;
 const taskDraft=task?draft.byTask.get(task.id):undefined;
 const alerts=learningAlerts(row.tasks,plan,calendar,today),warning=task&&alerts.rows[0]?deadlineLabel(alerts.rows[0]):null,candidate=task?catalogCandidateInfo(task):null;
 const roundDeadline=row.kind==='unit'?automaticDeadline(row.label,calendar):null,taskDue=alerts.rows.filter(r=>r.deadline.confirmed&&r.deadline.day).sort((a,b)=>a.deadline.day!.localeCompare(b.deadline.day!))[0];
 const roundStart=row.kind==='unit'?roundStudyStart(row.label,calendar):null;
 const deadline=roundDeadline?(!roundDeadline.day||!roundDeadline.confirmed)&&taskDue?{...roundDeadline,day:taskDue.deadline.day,confirmed:true,basis:taskDue.deadline.source,taskSpecific:true}:{...roundDeadline,taskSpecific:false}:null;
 const lag=ganttLag(row.tasks,plan,today,row.kind!=='task'),points=lag.manual??lag.goal,pointTitle=indicators.map(i=>i.text+'：'+i.description).join('／'),lines=task?lightningPoints(task,plan,today,start,span):[];
 return <div key={row.key} className={'sheet-row kind-'+row.kind+(task?.id===selectedId?' is-selected':'')} role="row" data-overdue={task&&alerts.overdue.length?true:undefined} data-grid-task={task?.id} data-grid-group={!task?row.key:undefined} onClick={task?()=>onSelect(task.id):undefined}>
 <div className="sheet-name" role="rowheader" style={{'--depth':row.depth} as CSSProperties} data-has-deadline={warning?true:undefined}>{warning&&<span className={"sheet-deadline-badge sheet-deadline-"+warning.tone} role="note" title={warning.description} aria-label={warning.description}><span aria-hidden="true">{warning.tone==='overdue'?'⚠':'◷'}</span> {warning.text}</span>}{task?<button className="sheet-task-name" onClick={e=>{e.stopPropagation();onSelect(task.id);}} title={taskDisplayTitle(task)}>{row.label}</button>:row.tasks.length?<button className="sheet-group-name" title={row.label} aria-expanded={!collapsed.has(row.key)} onClick={()=>toggle(row.key)}><span aria-hidden="true">{collapsed.has(row.key)?'▶':'▼'}</span><span className="sheet-group-label"><span>{row.kind==='subject'?(SUBJECTS[row.label as keyof typeof SUBJECTS]??row.label):row.label}</span>{roundStart&&<small className="sheet-round-deadline">開始 {short(roundStart)}</small>}{deadline&&<small className={"sheet-round-deadline "+(alerts.overdue.length?"sheet-overdue":"")} title={[deadline.basis,deadline.review,'演習・採点・必要な直し・最終確認まで'].filter(Boolean).join('。')}>{alerts.overdue.length?'期限超過・残'+alerts.overdue.length+'件':deadline.day?(deadline.taskSpecific?'課題期限 ':deadline.confirmed?'完了期限 ':'仮案 ')+short(deadline.day):'期限未設定'}</small>}</span><small title={'全課題'+counts.total+'件・完了'+counts.completed+'件・取り組み中'+counts.inProgress+'件・未着手'+counts.notStarted+'件'} aria-label={'全課題'+counts.total+'件・完了'+counts.completed+'件・取り組み中'+counts.inProgress+'件・未着手'+counts.notStarted+'件'}>{counts.completed}/{counts.total}件完了・残{counts.total-counts.completed}件</small></button>:<span>{row.label}（課題未登録）</span>}{candidate&&<small className="sheet-material-candidate" title={candidate.label}>対応未確認</small>}
 {taskDraft&&!taskDraft.dated&&!datedDraftIds.has(taskDraft.task.id)&&<small className="sheet-draft-status">{taskDraft.reason??'工程を確認'}</small>}</div>
 <div className="sheet-number wbs-progress" role="cell" title={pointTitle}>{task&&progress?<WbsCell task={task} plan={plan} field="progress" onSave={onEdit}><span title={progress.value===null?'未測定':progress.source}>{progress.value===null?'—':Math.round(progress.value*10)/10+'%'} </span><small className="wbs-source">{progress.value===null?'未測定':progress.source==='初期'?'管理初期':progress.source}</small></WbsCell>:<span title="件数ベースの課題完了率">{completionPercent(counts.completed,counts.total)}%<small className="wbs-source">件数</small></span>}{points!==null&&<small className={'sheet-points '+(lag.manual!==null?'sheet-lag-manual':'sheet-lag-goal')}>{shortPoints(points)}</small>}</div>
 <div className="sheet-timeline" role="cell">{deadline?.day&&days.includes(deadline.day)&&<span className="sheet-deadline-marker" style={{left:`calc(${days.indexOf(deadline.day)} * var(--day-width) + 2px)`}} title={deadline.basis}>{deadline.taskSpecific?'課題期限':deadline.confirmed?'完了期限':'期限仮案'}</span>}{days.map((day,i)=><span key={day} className={'sheet-slot '+(day===today?'sheet-today':'')+([0,6].includes(weekday(day))?' sheet-weekend':'')} style={{gridColumn:i+1}} data-grid-day={day}/>)}{contiguousRuns(days.map(day=>suggestions.some(a=>a.day===day))).map(run=><button key={'proposal'+run.start} className="sheet-run sheet-proposal" style={{left:'calc('+run.start+' * var(--day-width) + 2px)',width:'calc('+(run.end-run.start+1)+' * var(--day-width) - 4px)'}} aria-label={(task?.title??row.label)+'の推奨予定（未採用）'} title={suggestions.filter(a=>a.day>=days[run.start]&&a.day<=days[run.end]).map(a=>a.day+' '+a.title+' '+a.phase+' '+a.minutes+'分'+(a.recovery?'（期限後の回復案）':'')+'／仮見積').join('／')} onClick={e=>{e.stopPropagation();if(task)onSelect(task.id,days[run.start]);else toggle(row.key);}}/>)}{contiguousRuns(facts.map((fact,index)=>fact.planned&&!row.tasks.some(t=>tutorStepsByTask.get(t.id)?.some(step=>step.day===days[index])))).map(run=><button key={'plan'+run.start} className={"sheet-run sheet-plan"+(audits.some(a=>a.conflict)?" sheet-plan-conflict":"")} style={{left:`calc(${run.start} * var(--day-width) + 2px)`,width:`calc(${run.end-run.start+1} * var(--day-width) - 4px)`}} aria-label={(task?.title??row.label)+'の予定 '+days[run.start]+'〜'+days[run.end]} title={(audits.some(a=>a.conflict)?'期限後予定・計画不整合（保存予定を保持）／':'')+audits.map(a=>a.detail).join('／')+'／予定期間は進捗率ではありません'} onClick={e=>{e.stopPropagation();if(task)onSelect(task.id,days[run.start]);else toggle(row.key);}}/>)}{forecastBar}{tutorButtons}{draftButtons}{contiguousRuns(facts.map(f=>f.actual)).map(run=><button key={'actual'+run.start} className="sheet-run sheet-actual" style={{left:`calc(${run.start} * var(--day-width) + 2px)`,width:`calc(${run.end-run.start+1} * var(--day-width) - 4px)`}} aria-label={(task?.title??row.label)+'の実績 '+days[run.start]+'〜'+days[run.end]} title={days.slice(run.start,run.end+1).map((day,i)=>{const f=facts[run.start+i];return day+'：学習履歴 '+f.seconds+'秒／範囲実績 '+f.actualRanges+'件（進捗率とは別）';}).join('\n')} onClick={e=>{e.stopPropagation();if(task)onSelect(task.id,days[run.start]);else toggle(row.key);}}/>)}{task&&lines.length>0&&<svg className="sheet-lightning" viewBox={"0 0 "+span*74+" 40"} preserveAspectRatio="none" aria-label={task.title+"の進捗比較（左は遅れ・右は先行）"}>{lines.map(line=><polyline key={line.kind} points={line.points} fill="none" stroke={line.kind==='goal'?'#7e22ce':'#dc2626'} strokeWidth="2.5" strokeDasharray={line.kind==='goal'?'6 4':undefined}><title>{line.kind==='goal'?'固定目標':'採用済み手動計画'}との差 {line.difference}pt</title></polyline>)}</svg>}</div></div>;
 }
 return <section className="sheet-gantt" aria-label="学習スケジュール"><header className="sheet-title"><div><h2>学習スケジュール</h2><p>{[...new Set(tasks.map(t=>t.unit))].sort(compareRounds).join('・')}</p></div><button className="sheet-update" disabled={importDisabled} onClick={onManage}>保護者用ファイル取込</button></header><PaceDashboard recovery={recovery} calendar={calendar} deadlineHistory={deadlineHistory} proposal={proposal} tasks={tasks} plan={plan} today={today} onSelect={onSelect}/><details className="sheet-analysis" onToggle={e=>setAnalyzing(e.currentTarget.open)}><summary>進捗分析（赤・紫）</summary>{analyzing&&<>{tasks.filter(t=>{const lag=ganttLag([t],plan,today);return lag.manual!==null||lag.goal!==null;}).map(t=><ProgressComparison key={t.id} task={t} plan={plan} today={today}/>)}{totals.comparable===0&&<p>比較できる実績・日別予定・固定基準がまだありません。</p>}</>}</details><div className="sheet-toolbar"><div className="sheet-legend" aria-label="予定・実績と進捗比較の凡例"><span><i className="sheet-plan"/>青い帯：着手〜完了の目安 ／ 文字付き：その日の工程</span><span><i className="sheet-actual"/>緑：学習実績</span><span><i className="sheet-proposal"/>灰色破線：家庭教師の仮日程</span><span><i className="legend-red"/>赤実線：手動予定との差</span><span><i className="legend-purple"/>紫破線：固定目標との差</span><small>比較線：今日を中心に左＝遅れ／右＝先行／中央＝0pt</small></div><div className="sheet-warning-legend" aria-label="期限警告の凡例"><span><b className="sheet-deadline-badge sheet-deadline-overdue">⚠ 期限超過</b> 赤い警告ラベル：期限超過（未完了かつ確定期限を経過）</span><span><b className="sheet-deadline-badge sheet-deadline-near">◷ 期限接近</b> 確定期限まで0〜3日の未完了課題（当日は期限当日）</span><span>赤実線は手動予定に対する進み具合を表します。</span></div><div className="sheet-actions"><button onClick={()=>onStart(addDays(start,-span))}>前へ</button><button onClick={()=>{onStart(addDays(today,-Math.floor(span/2)));setCenterKey(n=>n+1);}}>今日</button><button onClick={()=>onStart(addDays(start,span))}>次へ</button><label>表示 <select aria-label="ガント表示期間" value={span} onChange={e=>{const n=Number(e.target.value);onSpan(n);onStart(addDays(today,-Math.floor(n/2)));}}><option value={29}>29日間</option><option value={7}>7日間</option><option value={14}>14日間</option></select></label><button onClick={onDetails}>詳細管理</button><button onClick={()=>setExpanded(new Set(groupKeys))}>全展開</button><button onClick={()=>setExpanded(new Set())}>全折りたたみ</button></div></div>
 <section className="sheet-preview-summary" aria-label="次の学習">
  <button type="button" aria-pressed={incompleteOnly} onClick={()=>setIncompleteOnly(value=>!value)}>未完了のみ</button>
  {nextTutor&&<p>次の学習 <button className="sheet-next-preview" type="button" onClick={()=>{
    if(!days.includes(nextTutor.step.day))onStart(nextTutor.step.day);
    onSelect(nextTutor.task.id,nextTutor.step.day);
  }}>{short(nextTutor.step.day)} {nextTutor.task.unit}・{taskDisplayTitle(nextTutor.task)}・{tutorPhaseNames[nextTutor.step.phase]}（{nextTutor.step.estimated?'約':''}{nextTutor.step.minutes}分）</button></p>}
 </section>
 <section className="sheet-pace-forecast" aria-label="家庭教師の学習ペース">
  {forecast.map(({label,start,firstDay,minutes,proposed,recovery,shortfall})=><button key={label} type="button" onClick={()=>{
   onSpan(7);onStart(monday(firstDay??start));scroll.current?.scrollTo({left:0});
  }}><strong>{label}</strong><span>確定 {minutes}分 ／ 仮案 {proposed}分</span>{showRecovery&&<span>回復・別枠 {recovery}分</span>}<span>期限内未配置 {shortfall}分</span></button>)}
 </section>
 <section className="sheet-draft-summary" aria-label="家庭教師の仮日程">
  <h3>家庭教師の仮日程</h3>
  <label>比較 <select aria-label="追加学習時間の試算" value={scenario} onChange={event=>setScenario(event.target.value as typeof scenario)}>
   <option value="overlay">現状枠＋未配置の仮日程</option>
   <option value="plus15">1日最大15分追加</option>
   <option value="plus30">1日最大30分追加</option>
   <option value="allRequired">全必須工程の追加時間試算</option>
  </select></label>
  <p>確定日程 {tutorDates.summary.dated}件 ／ 仮日程 {datedDraftIds.size}件 ／ 日付なし {taskInfo.filter(row=>!row.dated&&!datedDraftIds.has(row.task.id)).length}件</p>
  <p>仮日程は目安です。追加時間と回復の別枠は未承認です。{scenario==='overlay'&&'通常枠に入らない工程は1日最大30分追加する仮案と、期限後の別枠で表示します。'}</p>
  <p>現状枠では未配置の見積が約{[...tutorDates.remainingAfterBase.values()].reduce((sum,minutes)=>sum+minutes,0)}分。
   {' '}選択中の案では追加 約{draft.additional}分、期限・表示期間内に収まらない必須 約{draft.requiredShortfall}分・条件付き 約{draft.conditionalShortfall}分。</p>
  {scenario==='allRequired'&&<p>必須工程のみの試算です。誤答時の直しと期限後の回復には別途時間が必要です。{tutorDates.summary.unestimated>0&&'未見積の課題があり、全課題の完了は未確認です。'}</p>}
  <div className="sheet-draft-days">{dailySlots.map(([day,info])=>{
   const fixed=[...agendaByTask.values()].flatMap(entry=>entry.steps.filter(step=>step.day===day).map(step=>({task:entry.task,step})));
   return <details key={day}><summary><b>{short(day)}</b> 確定 {info.booked}分・仮案 {info.proposal}分・不足 {info.additional}分{showRecovery&&info.recovery>0&&'・別枠 '+info.recovery+'分'}</summary>
    <p>学習枠 {info.saved===null?'未確認':info.saved+'分（'+(info.confirmed?'保護者確定':'暫定')+'）'}</p>
    <ul>{fixed.map(({task,step},index)=><li key={task.id+index}><button type="button" onClick={()=>onSelect(task.id,day)}>
     {task.unit} {task.title} {tutorPhaseNames[step.phase]} {step.minutes}分（確定予定{step.conditional?'・採点結果次第':''}）
    </button></li>)}{info.steps.filter(step=>showRecovery||step.kind!=='recovery').map((step,index)=>{
     const task=draft.byTask.get(step.taskId)!.task;
     return <li key={step.taskId+index}><button type="button" onClick={()=>onSelect(task.id,day,info.steps.filter(entry=>entry.taskId===task.id))}>{task.unit} {task.title} {tutorPhaseNames[step.phase]} 約{step.minutes}分
      （{step.kind==='recovery'?'回復・別枠未承認':step.kind==='additional'?'追加時間が必要':'仮日程'}{step.conditional?'・採点結果次第':''}）</button></li>;
    })}</ul>
   </details>;
  })}</div>
 </section>
 <details className="sheet-future-candidates">
  <summary>課題別の仮日程・時間不足（{draftRows.length}件）</summary>
  {!draftRows.length?<p>仮日程や確認が必要な残工程はありません。</p>:<ul>
   {draftRows.map(({task,deadline,steps,remaining,reason,parts,missesDeadline,requiredShortfall,conditionalShortfall})=>{
    const phases=[...new Set(parts.map(step=>step.phase))];
    const dates=steps.filter(step=>showRecovery||step.kind!=='recovery').map(step=>step.day);
    const first=dates[0],last=dates.at(-1);
    const sameDay=steps.filter(step=>step.day===first);
    return <li key={task.id}><button type="button" onClick={()=>onSelect(task.id,first,sameDay)}>{task.unit}・{taskDisplayTitle(task)}</button>
     {deadline&&<span>期限 {short(deadline)}{missesDeadline?'・期限内に全工程は収まりません':reason?'・実行可否未確認':'・試算上は期限内'}</span>}
     <span>{phases.map(phase=>tutorPhaseNames[phase]).join('・')}</span>
     <span>{first?'仮日程 '+short(first)+(last&&last!==first?'〜'+short(last):''):reason??'仮日程なし'}</span>
     {steps.some(step=>step.kind==='additional')&&<span>要追加 約{steps.reduce((n,step)=>n+step.additionalMinutes,0)}分</span>}
     {steps.some(step=>step.kind==='recovery')&&<span>回復・別枠未承認</span>}
     {!!(requiredShortfall||conditionalShortfall)&&<span>期限内不足 必須{requiredShortfall}分・条件付き{conditionalShortfall}分</span>}
     {remaining.length>0&&<span>表示期間に入らない残り 約{remaining.reduce((n,step)=>n+step.minutes,0)}分</span>}
     {reason&&first&&<span>{reason}</span>}
    </li>;
   })}
  </ul>}
 </details>
 {reference.firstDay&&reference.visible===0&&<p className="sheet-outside">提案は表示期間外 <button onClick={()=>onStart(reference.firstDay!)}>提案期間へ</button></p>}<div className={'sheet-layout '+(children?'has-panel':'')}><div className="sheet-scroll" role="region" aria-label="ガント一覧" tabIndex={0} ref={scroll}><div className="sheet-table" role="table" aria-label="学習スケジュール一覧" style={{'--days':span} as CSSProperties}><div className="sheet-header" role="row"><strong className="sheet-name" role="columnheader">回・教科・教材・課題</strong><strong className="wbs-progress" role="columnheader">進捗率</strong><div className="sheet-axis" role="presentation">{dayHeaders}</div></div><EventRow calendar={calendar} days={days} today={today}/>{rows.map(renderRow)}</div>{visibleTasks.length===0&&<p className="sheet-empty">{tasks.length?'未完了の課題はありません。':'課題はまだ登録されていません。'}</p>}</div>{children}</div></section>;
}
