import {catalogCandidateInfo} from '../planning/catalog-display';
import {deadlineLabel} from '../planning/deadline-label';
import {taskDisplayTitle} from '../planning/material-display';
import {previewScheduleRanges} from '../planning/schedule-layers';
import type {RecoverySchedule} from '../planning/recovery-schedule';
import {learningAlerts} from '../planning/learning-alerts';
import {tutorMinutesOn,tutorPhaseNames,tutorWorkflow} from '../planning/tutor-workflow';
import type {DraftStep,TutorDateProjection} from '../planning/tutor-dates';
import {ganttDayWork,ganttPlanSummary,tutorGantt,type TutorGantt} from '../planning/tutor-gantt';
import type {CalculationAttempt} from '../daily-calculation';
import {EventRow} from './EventRow';
import {DEFAULT_CALENDAR,type EventCalendar,type DeadlineChange} from '../planning/events';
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
import { ganttRows,contiguousRuns,gridDay,taskCounts,type GanttRow } from '../planning/gantt-grid';
import './ScheduleGrid.css';
const weekday=(day:string)=>new Date(day+'T00:00:00Z').getUTCDay();
const phaseLabel={exercise:'演習',grading:'採点',correction:'直し',check:'確認',review:'再復習'} as const;
const yearOf=(day:string)=>day.slice(0,4);
const phaseText=(phases:readonly string[])=>phases.map(phase=>phases.length>2?phase[0]:phase).join('・');
export function ScheduleGrid({recovery,tutorDates,tasks,plan,today,start,span,onStart,onSpan,onSelect,selectedId,children,onManage,onDetails,onEdit,importDisabled,proposal,calendar=DEFAULT_CALENDAR,deadlineHistory=[],confirmed,calculationAttempts,calculationReadError,livePlan,unconfirmed}:{recovery:RecoverySchedule;tutorDates:TutorDateProjection;tasks:PlanningTask[];plan:LearningSchedule|null;today:string;start:string;span:number;onStart:(d:string)=>void;onSpan:(n:number)=>void;onSelect:(id:string,day?:string,draft?:DraftStep[])=>void;selectedId:string;children?:React.ReactNode;onManage:()=>void;onDetails:()=>void;onEdit:WbsSave;importDisabled:boolean;proposal?:LearningSchedule|null;calendar?:EventCalendar;deadlineHistory?:DeadlineChange[];confirmed?:Record<string,number>|null;calculationAttempts?:CalculationAttempt[];calculationReadError?:boolean;livePlan?:TutorGantt;unconfirmed?:boolean}){
 const short=(day:string,withYear=yearOf(day)!==yearOf(today))=>`${withYear?yearOf(day)+'/':''}${Number(day.slice(5,7))}/${Number(day.slice(8))}`;
 const displayCycle=(cycle:TutorGantt['cycles']['current'])=>{
  if(!cycle)return null;
  const year=yearOf(cycle.end)!==yearOf(today)||!!cycle.start&&yearOf(cycle.start)!==yearOf(cycle.end);
  return cycle.unit+'（'+(cycle.start?short(cycle.start,year)+'〜':'')+short(cycle.end,year)+'）';
 };
 const [analyzing,setAnalyzing]=useState(false),[centerKey,setCenterKey]=useState(0);
 const [expanded,setExpanded]=useState<Map<string,boolean>>(()=>new Map()),scroll=useRef<HTMLDivElement>(null),days=useMemo(()=>Array.from({length:span},(_,i)=>addDays(start,i)),[start,span]);
 const [incompleteOnly,setIncompleteOnly]=useState(true);
 const [scenario,setScenario]=useState<'overlay'|'plus15'|'plus30'|'allRequired'>('overlay');
 const draft=scenario==='overlay'?tutorDates.plus30:tutorDates[scenario];
 const showRecovery=scenario==='overlay';
 const taskInfo=[...draft.byTask.values()];
 const draftRows=taskInfo.filter(row=>row.parts.length||row.reason&&!row.dated);
 const dailySlots=[...draft.byDate].slice(0,7);
 const visibleTasks=useMemo(()=>incompleteOnly?tasks.filter(task=>task.status!=='completed'):tasks,[tasks,incompleteOnly]);
 const gantt=useMemo(
  ()=>livePlan??tutorGantt(tasks,plan,today,tutorDates,calendar,confirmed,calculationAttempts),
  [livePlan,tasks,plan,today,tutorDates,calendar,confirmed,calculationAttempts]);
 const {byTask:timeline,agenda:agendaByTask,calculationActuals,membership,cycles}=gantt;
 const workByTask=useMemo(()=>ganttDayWork(gantt,plan),[gantt,plan]);
 const planCounts=ganttPlanSummary(gantt,workByTask);
 const tutorStepsByTask=useMemo(()=>new Map([...agendaByTask].map(([id,entry])=>[id,entry.steps])),[agendaByTask]);
 const nextTutor=[...agendaByTask.values()].filter(entry=>entry.membership.verified).flatMap(({task,state,steps,deadline})=>steps.filter(step=>
  step.phase===state.phases[0]&&!step.conditional&&step.day>=today&&(!deadline||step.day<=deadline)).map(step=>({task,step,minutes:tutorMinutesOn(steps,step.day,step.phase)})))
  .sort((a,b)=>a.step.day.localeCompare(b.step.day))[0];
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
 const proposalAllocations=previewScheduleRanges(tasks,plan,proposal)??[];
 const currentUnit=cycles.current?.unit,nextUnit=cycles.next?.unit;
 const priorityUnits=useMemo(()=>[currentUnit,nextUnit].filter((unit):unit is string=>!!unit),[currentUnit,nextUnit]);
 const allRows=useMemo(()=>ganttRows(tasks,plan,undefined,false,priorityUnits),[tasks,plan,priorityUnits]);
 const groups=useMemo(()=>allRows.filter(row=>row.kind!=='task'),[allRows]);
 const collapsed=useMemo(()=>new Set(groups.filter(row=>!(expanded.get(row.key)??
  (row.kind==='unit'&&row.label===currentUnit))).map(row=>row.key)),[groups,expanded,currentUnit]);
 const rows=useMemo(()=>ganttRows(tasks,plan,collapsed,incompleteOnly,priorityUnits),[tasks,plan,collapsed,incompleteOnly,priorityUnits]);
 const [jump,setJump]=useState<{id:string;day:string}|null>(null);
 const changeStart=(day:string)=>{setJump(null);onStart(day);};
 function reveal(id:string,day:string){
  setExpanded(current=>{
   const next=new Map(current);
   for(const row of groups)if(row.tasks.some(task=>task.id===id))next.set(row.key,true);
   return next;
  });
  if(!days.includes(day))onStart(day);
  setJump({id,day});
 }
 useEffect(()=>{
  const el=scroll.current;
  if(!jump||!el||!days.includes(jump.day))return;
  const row=el.querySelector<HTMLElement>(`[data-grid-task="${CSS.escape(jump.id)}"]`);
  const cell=row?.querySelector<HTMLElement>(`[data-grid-day="${jump.day}"]`);
  const header=el.querySelector('.sheet-header');
  if(!row||!cell||!header)return;
  el.scrollIntoView({block:'nearest'});
  const bounds=el.getBoundingClientRect();
  const topInset=header.getBoundingClientRect().height+(el.querySelector('.sheet-event-row')?.getBoundingClientRect().height??0);
  const pinned=(header.querySelector('.sheet-name')?.getBoundingClientRect().width??0)+
   (header.querySelector('.wbs-progress')?.getBoundingClientRect().width??0);
  el.scrollTo({top:el.scrollTop+row.getBoundingClientRect().top-bounds.top-topInset,
   left:el.scrollLeft+cell.getBoundingClientRect().left-bounds.left-pinned});
  row.querySelector<HTMLButtonElement>('.sheet-task-name')?.focus({preventScroll:true});
 },[jump,days]);
 const dayHeaders=days.map(day=><strong role="columnheader" key={day} className={(day===today?'sheet-today ':'')+([0,6].includes(weekday(day))?'sheet-weekend':'')}>
   {short(day)} {'日月火水木金土'[weekday(day)]}{day===today&&<small>今日</small>}
  </strong>);
 useEffect(()=>{const el=scroll.current;if(!el||jump)return;const axis=el.querySelector('.sheet-axis'),cell=el.querySelector('.sheet-axis .sheet-today');if(!axis||!cell)return;const left=axis.getBoundingClientRect().left-el.getBoundingClientRect().left+el.scrollLeft,offset=cell.getBoundingClientRect().left-axis.getBoundingClientRect().left,fixed=(el.querySelector('.sheet-name')?.getBoundingClientRect().width??0)+(el.querySelector('.wbs-progress')?.getBoundingClientRect().width??0);el.scrollLeft=span===29?Math.max(0,left+offset-fixed-(Math.max(74,el.clientWidth-fixed)-74)/2):0;},[start,span,centerKey,jump]);
 const dayDialog=useRef<HTMLDialogElement>(null);
 const [selectedDay,setSelectedDay]=useState<{row:GanttRow;day:string}|null>(null);
 const dayEntries=(row:GanttRow,day:string)=>row.tasks.flatMap(task=>{
  const work=workByTask.get(task.id)?.get(day);
  return work?[{task,...work}]:[];
 });
 const draftStatus=(step:DraftStep)=>{
  const projection=timeline.get(step.taskId);
  if(!membership.get(step.taskId)?.verified)return '時期要確認';
  if(step.kind==='recovery')return '回復・別枠未承認';
  if(projection?.deadline&&step.day>projection.deadline)return '期限後・実施日を確認';
  if(step.kind==='additional')return '追加時間が必要';
  return projection?.unplacedMinutes?'学習枠を確認':'概算';
 };
 const draftPhase=(step:DraftStep)=>timeline.get(step.taskId)?.calculation&&step.phase==='exercise'?'計算':phaseLabel[step.phase];
 const toggle=(key:string)=>setExpanded(old=>new Map(old).set(key,collapsed.has(key)));
 const setAllExpanded=(open:boolean)=>setExpanded(old=>{
  const next=new Map(old);
  for(const row of groups)next.set(row.key,open);
  return next;
 });
 function renderRow(row:GanttRow){
 const counts=taskCounts(row.tasks),indicators=lagIndicators(row.tasks,plan,today,row.kind!=='task'),task=row.task,progress=task?wbsProgress(task,plan):null;
 const suggestions=proposalAllocations.filter(a=>row.tasks.some(t=>t.id===a.taskId)&&!workByTask.get(a.taskId)?.has(a.day));
 const taskPlan=task?timeline.get(task.id):undefined;
 const cycleUnconfirmed=!!task&&!membership.get(task.id)?.cycle;
 const allCompleted=(row.kind==='subject'||row.kind==='material')&&counts.completed>0&&counts.completed===counts.total;
 const remainingLabel=allCompleted?'全件完了':'未完了'+(counts.total-counts.completed)+'件';
 const facts=days.map(day=>{
  const actual=row.tasks.flatMap(t=>calculationActuals.get(t.id)?.filter(log=>log.date===day)??[]);
  const recorded=gridDay(row.tasks.filter(t=>!calculationActuals.get(t.id)?.some(log=>log.date===day)),plan,day);
  return {...recorded,actual:recorded.actual||actual.length>0,
   seconds:recorded.seconds+actual.reduce((n,log)=>n+log.seconds,0),calculation:actual};
 });
 const rowName=task?taskDisplayTitle(task):row.kind==='subject'?(SUBJECTS[row.label as keyof typeof SUBJECTS]??row.label):row.label;
 const workDays=[...new Set(row.tasks.flatMap(t=>[...workByTask.get(t.id)?.keys()??[]]))].sort();
 const outsideWork=!workDays.some(day=>days.includes(day))?(workDays.find(day=>day>=today)??workDays.at(-1)):undefined;
 const tutorButtons=days.flatMap((day,index)=>{
  const entries=dayEntries(row,day);
  const formal=entries.flatMap(entry=>entry.formal),drafts=entries.flatMap(entry=>entry.draft);
  const phases=[...new Set(drafts.map(draftPhase))];
  const formalPhases=[...new Set(formal.map(step=>step.phase?phaseLabel[step.phase]:step.label))];
  const open=(suggested:boolean)=>{
   if(task)onSelect(task.id,day,suggested?drafts:undefined);
   else{
    setSelectedDay({row,day});
    dayDialog.current?.showModal();
   }
  };
  const position={left:'calc('+index+' * var(--day-width) + 2px)',width:'calc(var(--day-width) - 4px)'};
  const conflict=entries.some(entry=>{
   const deadline=timeline.get(entry.task.id)?.deadline;
   return !!deadline&&day>deadline&&entry.formal.length>0;
  });
  const formalName=rowName+' '+day+' 正式 '+formal.length+'工程 '+formalPhases.join('・')+(conflict?'（期限後の採用済み工程あり）':'');
  const draftName=rowName+' '+day+' 概算 '+drafts.length+'工程 '+phases.join('・')+' '+[...new Set(drafts.map(draftStatus))].join('・');
  return [
   formal.length>0&&<button type="button" key={'formal'+day} className={'sheet-run sheet-plan sheet-tutor'+(conflict?' sheet-plan-conflict':'')}
    data-tutor-day={day} data-work-count={formal.length} style={position} title={formalName} aria-label={formalName}
    onClick={event=>{event.stopPropagation();open(false);}}>{task?phaseText(formalPhases):formal.length+'工程'}</button>,
   drafts.length>0&&<button type="button" key={'draft'+day} className={'sheet-run sheet-tutor-draft'+(drafts.some(step=>step.kind==='recovery')?' is-recovery':'')}
    data-draft-day={day} data-work-count={drafts.length} style={position} title={draftName} aria-label={draftName}
    onClick={event=>{event.stopPropagation();open(true);}}>{task?phaseText(phases):drafts.length+'工程'}</button>,
  ];
 });
 const window=taskPlan?.window;
 const rail=taskPlan?.tutorPeriod;
 const primaryPeriod=rail??window;
 const forecastBar=rail&&taskPlan&&[false,true].flatMap(recovery=>
  contiguousRuns(days.map(day=>day>=rail.start&&day<=rail.end&&
   (taskPlan.recovery&&!!taskPlan.deadline&&day>taskPlan.deadline)===recovery)).map(run=><span key={String(recovery)}
   className={'sheet-run sheet-tutor-window'+(recovery?' is-recovery':'')} data-wbs-window={`${rail.start}/${rail.end}`}
   style={{left:`calc(${run.start} * var(--day-width) + 2px)`,width:`calc(${run.end-run.start+1} * var(--day-width) - 4px)`}}
   title={taskDisplayTitle(taskPlan.task)+' '+rail.start+'〜'+rail.end+(recovery?'（回復・別枠未承認）':'（概算期間）')}/>));
 const outside=outsideWork??(window&&window.start>days.at(-1)!?window.start:window&&window.end<days[0]?window.end:null);
 const nextPhase=taskPlan&&!workDays.length?tutorWorkflow(taskPlan.task).phases[0]:null;
 const alerts=learningAlerts(row.tasks,plan,calendar,today),warning=task&&alerts.rows[0]?deadlineLabel(alerts.rows[0]):null,candidate=task?catalogCandidateInfo(task):null;
 const cycle=row.kind==='unit'?[cycles.current,cycles.next].find(entry=>entry?.unit===row.label):null;
 const taskDue=task?alerts.rows[0]?.deadline:null;
 const roundStart=cycle?.start;
 const deadline=cycle?{day:cycle.end,confirmed:true,basis:cycle.basis,taskSpecific:false}:
  taskDue?.confirmed?{day:taskDue.day,confirmed:true,basis:taskDue.source,taskSpecific:taskDue.scope==='task'}:null;
 const lag=ganttLag(row.tasks,plan,today,row.kind!=='task'),points=lag.manual??lag.goal,pointTitle=indicators.map(i=>i.text+'：'+i.description).join('／'),lines=task?lightningPoints(task,plan,today,start,span):[];
 return <div key={row.key} className={'sheet-row kind-'+row.kind+(task?.id===selectedId?' is-selected':'')} role="row" data-overdue={task&&alerts.overdue.length?true:undefined} data-grid-task={task?.id} data-jump-target={task&&task.id===jump?.id||undefined} data-grid-group={!task?row.key:undefined} onClick={task?()=>onSelect(task.id):undefined}>
 <div className={'sheet-name'+(!task&&outsideWork?' has-outside-work':'')} role="rowheader" style={{'--depth':row.depth} as CSSProperties} data-has-deadline={warning?true:undefined}>{warning&&<span className={"sheet-deadline-badge sheet-deadline-"+warning.tone} role="note" title={warning.description} aria-label={warning.description}><span aria-hidden="true">{warning.tone==='overdue'?'⚠':'◷'}</span> {warning.text}</span>}{task?<button className="sheet-task-name" onClick={e=>{e.stopPropagation();onSelect(task.id);}} title={taskDisplayTitle(task)}>{row.label}</button>:row.tasks.length?<button className="sheet-group-name" title={row.label} aria-expanded={!collapsed.has(row.key)} onClick={()=>toggle(row.key)}><span aria-hidden="true">{collapsed.has(row.key)?'▶':'▼'}</span><span className="sheet-group-label"><span>{row.kind==='subject'?(SUBJECTS[row.label as keyof typeof SUBJECTS]??row.label):row.label}</span>{roundStart&&<small className="sheet-round-deadline">開始 {short(roundStart)}</small>}{deadline&&<small className={"sheet-round-deadline "+(alerts.overdue.length?"sheet-overdue":"")} title={[deadline.basis,'演習・採点・必要な直し・最終確認まで'].filter(Boolean).join('。')}>{alerts.overdue.length?'期限超過・残'+alerts.overdue.length+'件':deadline.day?(deadline.taskSpecific?'課題期限 ':deadline.confirmed?'完了期限 ':'仮案 ')+short(deadline.day):'期限未設定'}</small>}</span><small title={'全課題'+counts.total+'件・完了'+counts.completed+'件・取り組み中'+counts.inProgress+'件・未着手'+counts.notStarted+'件'} aria-label={'全課題'+counts.total+'件・完了'+counts.completed+'件・取り組み中'+counts.inProgress+'件・未着手'+counts.notStarted+'件'+(allCompleted?'・全件完了':'')}>全{counts.total}件・{remainingLabel}</small></button>:<span>{row.label}（課題未登録・0件）</span>}{cycleUnconfirmed&&<small className="sheet-material-candidate" title="学習時期を確認してください">時期要確認</small>}{candidate&&<small className="sheet-material-candidate" title={candidate.label}>対応未確認</small>}
 {!task&&outsideWork&&<button type="button" className="sheet-group-outside" title={outsideWork+'の工程へ移動'}
  onClick={()=>{changeStart(outsideWork);scroll.current?.scrollTo({left:0});}}>{short(outsideWork)}に工程</button>}
 {taskPlan&&<div className="sheet-row-plan" data-wbs-status={!window?'missing':outside?'outside':'visible'}>
  {primaryPeriod&&<span title={primaryPeriod.start+'〜'+primaryPeriod.end}>{taskPlan.calculation?'反復 ':taskPlan.wbs?'WBS ':rail?'概算 ':'予定 '}
   {short(primaryPeriod.start,yearOf(primaryPeriod.start)!==yearOf(primaryPeriod.end)||yearOf(primaryPeriod.start)!==yearOf(today))}〜{short(primaryPeriod.end)}</span>}
  {taskPlan.recovery&&<small className="sheet-wbs-recovery">回復・別枠</small>}
  {taskPlan.reason==='日程不整合'&&<small>{taskPlan.reason}</small>}
  {outside&&<button type="button" className="sheet-range-jump" title={outside+'へ移動'}
   aria-label={taskPlan.task.title+' '+outside+'へ移動'}
   onClick={event=>{event.stopPropagation();reveal(taskPlan.task.id,outside);}}>{short(outside)}へ</button>}
  {!workDays.length&&window&&<small>工程日未登録{nextPhase?'・次は'+tutorPhaseNames[nextPhase]:''}</small>}
  {taskPlan.reason&&taskPlan.reason!=='所属時期未確認'&&taskPlan.reason!=='日程不整合'&&(!window||!taskPlan.calculation)&&<small>{taskPlan.reason}</small>}
 </div>}</div>
 <div className="sheet-number wbs-progress" role="cell" title={pointTitle}>{task&&progress?<WbsCell task={task} plan={plan} field="progress" onSave={onEdit}><span title={progress.source}>{progress.value===null?'—':Math.round(progress.value*10)/10+'%'} </span><small className="wbs-source">{progress.source}</small>{task.planning?.wbs?.progress!=null&&<small className="wbs-source">手動 {task.planning.wbs.progress}%</small>}</WbsCell>:<span title="件数ベースの課題完了率">{counts.total?completionPercent(counts.completed,counts.total)+'%':'—'}<small className="wbs-source">{counts.completed}/{counts.total}件</small></span>}{points!==null&&<small className={'sheet-points '+(lag.manual!==null?'sheet-lag-manual':'sheet-lag-goal')}>{shortPoints(points)}</small>}</div>
 <div className="sheet-timeline" role="cell" data-has-date-deadline={deadline?.day&&days.includes(deadline.day)||undefined}>{deadline?.day&&days.includes(deadline.day)&&<span className="sheet-deadline-marker" style={{left:`calc(${days.indexOf(deadline.day)} * var(--day-width) + 2px)`}} title={deadline.basis}>{deadline.taskSpecific?'課題期限':deadline.confirmed?'完了期限':'期限仮案'}</span>}{days.map((day,i)=><span key={day} className={'sheet-slot '+(day===today?'sheet-today':'')+([0,6].includes(weekday(day))?' sheet-weekend':'')} style={{gridColumn:i+1}} data-grid-day={day}/>)}{contiguousRuns(days.map(day=>suggestions.some(a=>a.day===day))).map(run=><button key={'proposal'+run.start} className="sheet-run sheet-proposal" style={{left:'calc('+run.start+' * var(--day-width) + 2px)',width:'calc('+(run.end-run.start+1)+' * var(--day-width) - 4px)'}} aria-label={(task?.title??row.label)+'の推奨予定（未採用）'} title={suggestions.filter(a=>a.day>=days[run.start]&&a.day<=days[run.end]).map(a=>a.day+' '+a.title+' '+a.phase+' '+a.minutes+'分'+(a.recovery?'（期限後の回復案）':'')+'／仮見積').join('／')} onClick={e=>{e.stopPropagation();if(task)onSelect(task.id,days[run.start]);else toggle(row.key);}}/>)}{forecastBar}{tutorButtons}{contiguousRuns(facts.map(f=>f.actual)).map(run=><button key={'actual'+run.start} className="sheet-run sheet-actual" style={{left:`calc(${run.start} * var(--day-width) + 2px)`,width:`calc(${run.end-run.start+1} * var(--day-width) - 4px)`}} aria-label={(task?.title??row.label)+'の実績 '+days[run.start]+'〜'+days[run.end]} title={days.slice(run.start,run.end+1).map((day,i)=>{const f=facts[run.start+i];return day+'：学習履歴 '+f.seconds+'秒／範囲実績 '+f.actualRanges+'件'+(f.actualTutorPhases.length?'／保存済み工程 '+f.actualTutorPhases.map(phase=>tutorPhaseNames[phase]).join('・'):'')+(f.calculation.length?'／毎日計算 '+f.calculation.map(log=>(log.phase==='exercise'?'初回':'直し')+' '+log.score+'/7点').join('・'):'');}).join('\n')} onClick={e=>{e.stopPropagation();if(task)onSelect(task.id,days[run.start]);else toggle(row.key);}}/>)}{task&&lines.length>0&&<svg className="sheet-lightning" viewBox={"0 0 "+span*74+" 40"} preserveAspectRatio="none" aria-label={task.title+"の進捗比較（左は遅れ・右は先行）"}>{lines.map(line=><polyline key={line.kind} points={line.points} fill="none" stroke={line.kind==='goal'?'#7e22ce':'#dc2626'} strokeWidth="2.5" strokeDasharray={line.kind==='goal'?'6 4':undefined}><title>{line.kind==='goal'?'固定目標':'採用済み手動計画'}との差 {line.difference}pt</title></polyline>)}</svg>}</div></div>;
 }
 return <section className="sheet-gantt" aria-label="学習スケジュール"><header className="sheet-title"><div><h2>学習スケジュール</h2><p>{cycles.current?'現在 '+displayCycle(cycles.current):'確認済みの現在回なし'}{cycles.current&&!tasks.some(task=>membership.get(task.id)?.cycle?.id===cycles.current?.id)&&'・この時期の確認済み課題なし'}{cycles.next&&' ／ 次回 '+displayCycle(cycles.next)}{cycles.next&&!tasks.some(task=>membership.get(task.id)?.cycle?.id===cycles.next?.id)&&'・この時期の確認済み課題なし'}</p></div><button className="sheet-update" disabled={importDisabled} onClick={onManage}>保護者用ファイル取込</button></header><PaceDashboard recovery={recovery} calendar={calendar} deadlineHistory={deadlineHistory} proposal={proposal} tasks={tasks} plan={plan} today={today} onSelect={onSelect}/><details className="sheet-analysis" onToggle={e=>setAnalyzing(e.currentTarget.open)}><summary>進捗分析（赤・紫）</summary>{analyzing&&<>{tasks.filter(t=>{const lag=ganttLag([t],plan,today);return lag.manual!==null||lag.goal!==null;}).map(t=><ProgressComparison key={t.id} task={t} plan={plan} today={today}/>)}{totals.comparable===0&&<p>比較できる実績・日別予定・固定基準がまだありません。</p>}</>}</details><div className="sheet-toolbar"><div className="sheet-legend" aria-label="予定・実績と進捗比較の凡例"><span><i className="sheet-plan"/>青い実線：採用・手動予定</span><span><i className="sheet-actual"/>緑：学習実績</span><span><i className="sheet-wbs-key"/>薄青：WBSの概算工程 ／ 細線：着手〜完了見込み</span><span><i className="legend-red"/>赤実線：手動予定との差</span><span><i className="legend-purple"/>紫破線：固定目標との差</span><small>比較線：今日を中心に左＝遅れ／右＝先行／中央＝0pt</small></div><div className="sheet-warning-legend" aria-label="期限警告の凡例"><span><b className="sheet-deadline-badge sheet-deadline-overdue">⚠ 期限超過</b> 赤い警告ラベル：期限超過（未完了かつ確定期限を経過）</span><span><b className="sheet-deadline-badge sheet-deadline-near">◷ 期限接近</b> 確定期限まで0〜3日の未完了課題（当日は期限当日）</span><span>赤実線は手動予定に対する進み具合を表します。</span></div><div className="sheet-actions"><button onClick={()=>changeStart(addDays(start,-span))}>前へ</button><button onClick={()=>{changeStart(addDays(today,-Math.floor(span/2)));setCenterKey(n=>n+1);}}>今日</button><button onClick={()=>changeStart(addDays(start,span))}>次へ</button><label>表示 <select aria-label="ガント表示期間" value={span} onChange={e=>{const n=Number(e.target.value);onSpan(n);changeStart(addDays(today,-Math.floor(n/2)));}}><option value={29}>29日間</option><option value={7}>7日間</option><option value={14}>14日間</option></select></label><button onClick={onDetails}>詳細管理</button><button onClick={()=>setAllExpanded(true)}>全展開</button><button onClick={()=>setAllExpanded(false)}>全折りたたみ</button></div></div>
 {unconfirmed&&<p className="sheet-preview-summary" role="status">同期を確認中です。ここには確認済みの学習記録を反映しています。</p>}
 <section className="sheet-preview-summary" aria-label="次の学習">
  <div className="sheet-preview-controls" role="group" aria-label="表示する課題">
   <button type="button" aria-pressed={incompleteOnly} onClick={()=>setIncompleteOnly(true)}>未完了のみ</button>
   <button type="button" aria-pressed={!incompleteOnly} onClick={()=>setIncompleteOnly(false)}>全課題</button>
  </div>
  {nextTutor&&<p>次の学習 <button className="sheet-next-preview" type="button"
   onClick={()=>reveal(nextTutor.task.id,nextTutor.step.day)}>{short(nextTutor.step.day)} {nextTutor.task.unit}・{taskDisplayTitle(nextTutor.task)}・{tutorPhaseNames[nextTutor.step.phase]}（{nextTutor.step.estimated?'約':''}{nextTutor.minutes}分）</button></p>}
 </section>
 <details className="sheet-draft-summary" aria-label="保護者向け 学習時間と家庭教師の仮日程">
  <summary>保護者向け 学習時間・追加枠の試算</summary>
 <section className="sheet-pace-forecast" aria-label="家庭教師の学習ペース">
  {forecast.map(({label,start,firstDay,minutes,proposed,recovery,shortfall})=><button key={label} type="button" onClick={()=>{
   onSpan(7);changeStart(monday(firstDay??start));scroll.current?.scrollTo({left:0});
  }}><strong>{label}</strong><span>確定 {minutes}分 ／ 仮案 {proposed}分</span>{showRecovery&&<span>回復・別枠 {recovery}分</span>}<span>期限内未配置 {shortfall}分</span></button>)}
 </section>

  <label>比較 <select aria-label="追加学習時間の試算" value={scenario} onChange={event=>setScenario(event.target.value as typeof scenario)}>
   <option value="overlay">現状枠＋未配置の仮日程</option>
   <option value="plus15">1日最大15分追加</option>
   <option value="plus30">1日最大30分追加</option>
   <option value="allRequired">全必須工程の追加時間試算</option>
  </select></label>
  <p>WBS期間あり {planCounts.wbs}課題 ／ 実施日付き {planCounts.datedSteps}工程 ／ 採用・手動配置済み {planCounts.booked}課題 ／ 現状枠で未配置 {planCounts.unplaced}課題 ／ 根拠不足で期間なし {planCounts.missing}課題</p>
  {calculationReadError&&<p>毎日計算の履歴を取得できませんでした。予定は表示しています。</p>}
  <p>ガントのWBS期間は家庭教師の見込みです。下の分数は学習枠に置ける工程の試算です。追加時間と回復の別枠は未承認です。</p>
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
 </details>
 <details className="sheet-future-candidates">
  <summary>保護者向け 課題別の仮日程・時間不足（{draftRows.length}件）</summary>
  {!draftRows.length?<p>仮日程や確認が必要な残工程はありません。</p>:<ul>
   {draftRows.map(({task,deadline,targetDay,steps,remaining,reason,parts,missesDeadline,requiredShortfall,conditionalShortfall})=>{
    const wbsPlan=timeline.get(task.id);
    const phases=[...new Set(parts.map(step=>step.phase))];
    const dates=steps.filter(step=>showRecovery||step.kind!=='recovery').map(step=>step.day);
    const first=dates[0],last=dates.at(-1);
    const sameDay=steps.filter(step=>step.day===first);
    return <li key={task.id}><button type="button" onClick={()=>onSelect(task.id,first,sameDay)}>{task.unit}・{taskDisplayTitle(task)}</button>
     {deadline&&<span>期限 {short(deadline)}{wbsPlan?.recovery&&wbsPlan.steps.some(step=>step.day>deadline&&!step.conditional)?
      '・WBSの残工程は期限後の回復案':missesDeadline?'・期限内に全工程は収まりません':reason?'・実行可否未確認':'・学習枠の試算では期限内'}</span>}
     {targetDay&&<span>WBS目標 {short(targetDay)}</span>}
     {wbsPlan?.tutorPeriod&&<span>ガントの概算期間 {short(wbsPlan.tutorPeriod.start)}〜{short(wbsPlan.tutorPeriod.end)}</span>}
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
 <dialog className="sheet-day-dialog" aria-labelledby="sheet-day-title" ref={dayDialog} onClose={()=>setSelectedDay(null)}>
  {selectedDay&&<>
   <header><h3 id="sheet-day-title">{short(selectedDay.day)}の学習工程</h3>
    <form method="dialog"><button type="submit">閉じる</button></form></header>
   <ul>{dayEntries(selectedDay.row,selectedDay.day).map(({task,formal,draft})=><li key={task.id}>
    <strong>{task.unit}・{taskDisplayTitle(task)}</strong>
    {formal.length>0&&<button type="button" className="sheet-day-formal" onClick={()=>{
     dayDialog.current?.close();onSelect(task.id,selectedDay.day);
    }}>正式 {formal.map(step=>step.label+(step.minutes===null?'':' '+step.minutes+'分')+(step.conditional?'（採点結果次第）':'')).join(' ／ ')}</button>}
    {draft.length>0&&<button type="button" className="sheet-day-draft" onClick={()=>{
     dayDialog.current?.close();onSelect(task.id,selectedDay.day,draft);
    }}>概算 {draft.map(step=>draftPhase(step)+' 約'+step.minutes+'分（'+draftStatus(step)+(step.conditional?'・採点結果次第':'')+'）').join(' ／ ')}</button>}
    {draft.map((step,i)=>step.instruction&&<small key={i}>{step.instruction}</small>)}
   </li>)}</ul>
  </>}
 </dialog>
 {reference.firstDay&&reference.visible===0&&<p className="sheet-outside">提案は表示期間外 <button onClick={()=>changeStart(reference.firstDay!)}>提案期間へ</button></p>}<div className={'sheet-layout '+(children?'has-panel':'')}><div className="sheet-scroll" role="region" aria-label="ガント一覧" tabIndex={0} ref={scroll}><div className="sheet-table" role="table" aria-label="学習スケジュール一覧" style={{'--days':span} as CSSProperties}><div className="sheet-header" role="row"><strong className="sheet-name" role="columnheader">回・教科・教材・課題</strong><strong className="wbs-progress" role="columnheader">進捗率</strong><div className="sheet-axis" role="presentation">{dayHeaders}</div></div><EventRow calendar={calendar} days={days} today={today}/>{rows.map(renderRow)}</div>{visibleTasks.length===0&&<p className="sheet-empty">{tasks.length?'未完了の課題はありません。':'課題はまだ登録されていません。'}</p>}</div>{children}</div></section>;
}
