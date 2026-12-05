import {isCalculationTask} from '../daily-calculation-view';
import {confirmedStudyTests,DEFAULT_CALENDAR,type EventCalendar} from './events';
import {CYCLE_UNCONFIRMED,holdCyclePlanning,cycleNotice} from './study-cycle';
import {bookedScheduleMinutes,displayItem,historyDay,visibleTutorSteps} from './gantt-display';
import {addDays,type PlanningTask} from './model';
import type {LearningSchedule,ScheduleItem} from './schedule';
import {tutorStudyWindow} from './schedule-sync';
import {tutorCorrectionMinutes,tutorWorkflow,type TutorEstimate,type TutorStep} from './tutor-workflow';
import {remainingWbsParts,wbsEarliestDay} from './tutor-wbs-days';
import {workloadEvidence} from './workload';

const sum=(steps:readonly {minutes:number}[])=>steps.reduce((n,step)=>n+step.minutes,0);
const byDay=(a:string,b:string)=>a.localeCompare(b);
const split=(phase:TutorEstimate['phase'])=>phase==='exercise'||phase==='correction';
const comparePriority=(priority:string|undefined)=>priority==='P1'?0:priority==='P2'?1:priority==='P3'?4:2;
const horizon=42;
const additionalExample=30;
const latest=(...days:(string|null|undefined)[])=>days.filter((day):day is string=>!!day).sort(byDay).at(-1)!;
type WorkPart=TutorEstimate&{from:string;until:string;newDay:boolean;beforeFixed?:string;wbsDay?:string;instruction?:string};
type DraftKind='available'|'additional'|'recovery'|'wbs';
export type DraftStep=TutorStep&{taskId:string;kind:DraftKind;additionalMinutes:number;wbsDay?:string;
 instruction?:string;source?:'wbs'|'calculation'};
type QueueItem={parts:WorkPart[];day:string};
type DraftTask={
 task:PlanningTask; deadline:string|null; recovery:boolean; priority?:'P1'|'P2'|'P3'; targetDay?:string; fixed:TutorStep[];
 dated:boolean; reason:string|null; parts:WorkPart[]; earliest:string;
};
const fallbackReason='残工程の時間を確認';
const noCapacity='期限内の枠不足';
const recoveryReason='回復学習の別枠未承認';

function taskDraftParts(task:PlanningTask,item:ScheduleItem,all:PlanningTask[],plan:LearningSchedule|null,
 earliest:string,last:string,fixed:TutorStep[]){
 const {phases,count,retryDay,exerciseProgress}=tutorWorkflow(task);
 const tutor=item.tutor;
 const hints=tutor?.wbs?.hints??[];
 const saved=[...tutor?.steps??[],...tutor?.remaining??[]];
 const evidence=workloadEvidence(task,item.ranges,all,plan);
 const time=evidence.time;
 const session=task.history.findLast(entry=>!entry.operationCheck&&entry.reviewStatus!=='pending'&&
   entry.attemptType!=='redo'&&entry.duration>0);
 const exerciseReference=time?.kind==='registered'?time.minutes:time?.firstSeconds?time.firstSeconds/60:
  session?session.duration/60:evidence.scope?.units?evidence.scope.units*2:null;
 const parts:WorkPart[]=[];
 for(const phase of phases){
  const conditional=phase==='correction'&&count===null;
  const stageHints=hints.filter(hint=>hint.phase===phase);
  const savedMinutes=sum(saved.filter(step=>step.phase===phase&&step.conditional===conditional));
  const knownMinutes=phase==='correction'&&count!==null?0:savedMinutes||sum(stageHints);
  const fallback=phase==='exercise'?exerciseReference:phase==='grading'?
   Math.min(15,Math.max(3,Math.ceil((evidence.scope?.units??10)/3))):phase==='correction'?
   conditional?6:tutorCorrectionMinutes(count??0):phase==='review'?5:4;
  const same=fixed.filter(step=>step.phase===phase);
  const booked=sum(same);
  if(!knownMinutes&&!fallback&&!booked)return {parts,reason:fallbackReason};
  const estimate=knownMinutes||Math.ceil(fallback??0);
  const total=Math.max(booked,phase==='exercise'&&exerciseProgress?
   Math.ceil(estimate*(exerciseProgress.total-exerciseProgress.done)/exerciseProgress.total):estimate);
  const prev=fixed.filter(step=>phases.indexOf(step.phase)<phases.indexOf(phase)).at(-1)?.day;
  const next=fixed.find(step=>phases.indexOf(step.phase)>phases.indexOf(phase))?.day;
  const from=latest(earliest,prev,same.at(-1)?.day,retryDay&&(phase==='review'||phase==='check')?addDays(retryDay,1):null);
  const until=next&&next<last?next:last;
  for(const {minutes,hint,previousDay} of remainingWbsParts(phase,total,booked,tutor?.wbs)){
   const distinct=!!(previousDay&&hint&&previousDay<hint.day&&hint.day<=until);
   const followsPart=distinct&&parts.at(-1)?.phase===phase;
   const afterBooked=distinct&&!followsPart&&same.length?addDays(same.at(-1)!.day,1):from;
   const start=wbsEarliestDay(latest(from,afterBooked),hint?.day,until);
   parts.push({phase,minutes,conditional,estimated:true,from:start,until,newDay:followsPart,beforeFixed:next,
    wbsDay:hint?.day,instruction:hint?.instruction});
  }
 }
 return {parts,reason:null};
}

function addWork(queue:Map<string,QueueItem>,days:readonly string[],room:Record<string,number>,
 kind:DraftKind,ignoreDeadline=false){
 const steps:DraftStep[]=[];
 for(const [taskId,job] of queue){
  while(job.parts.length){
   const part=job.parts[0];
   const next=latest(part.from,part.newDay?addDays(job.day,1):job.day);
   const day=days.find(day=>day>=next&&(ignoreDeadline||day<=part.until)&&(!part.beforeFixed||day<=part.beforeFixed)&&
    room[day]>=Math.min(part.minutes,split(part.phase)?5:part.minutes));
   if(!day)break;
   const minutes=Math.min(room[day],part.minutes);
   room[day]-=minutes;
   steps.push({taskId,day,phase:part.phase,minutes,conditional:part.conditional,estimated:true,kind,
    additionalMinutes:kind==='additional'?minutes:0,wbsDay:part.wbsDay,instruction:part.instruction});
   job.day=day;
   if(minutes===part.minutes)job.parts.shift();
   else job.parts[0]={...part,minutes:part.minutes-minutes,newDay:false};
  }
 }
 return steps;
}

function makeQueue(rows:DraftTask[],today:string,requiredOnly=false){
 return new Map(rows.map(row=>[row.task.id,{
  parts:row.parts.filter(part=>!requiredOnly||!part.conditional),day:today,
 }]));
}

export function projectTutorDates(tasks:PlanningTask[],plan:LearningSchedule|null,today:string,
 confirmed:Record<string,number>|null|undefined,calendar:EventCalendar=plan?.calendar??DEFAULT_CALENDAR){
 const days=Array.from({length:horizon},(_,i)=>addDays(today,i));
 const end=days.at(-1)!;
 const tests=new Set(confirmedStudyTests(calendar).map(event=>event.day));
 const adopted=new Map(plan?.items.map(item=>[item.taskId,item]));
 const liveItems=new Map(tasks.flatMap(task=>{
  const item=adopted.get(task.id);
  return item?[[task.id,item.tutor?{...item,tutor:{...item.tutor,steps:visibleTutorSteps(task,item)}}:item] as const]:[];
 }));
 const scheduled=bookedScheduleMinutes(tasks,liveItems.values());
 const rows:DraftTask[]=[];
 let usedToday=0;
 for(const task of tasks){
  const item=displayItem(task,plan);
  const timeToday=Math.ceil(task.history.filter(session=>!session.operationCheck&&session.reviewStatus!=='pending'&&
   historyDay(session)===today).reduce((n,session)=>n+session.duration,0)/60);
  const adoptedItem=adopted.get(task.id),liveItem=liveItems.get(task.id);
  const taskBooked=bookedScheduleMinutes([task],liveItem?[liveItem]:[])[today]??0;
  usedToday+=Math.max(0,timeToday-taskBooked);
  if(task.status==='completed')continue;
  const {fixed:deadlines,deadline,recoveryDeadline,startDay,membership}=tutorStudyWindow(task,plan,adoptedItem,today,calendar,item.tutor?.wbs);
  const fixed=visibleTutorSteps(task,item).filter(step=>step.day>=today).sort((a,b)=>byDay(a.day,b.day));
  const manual=item.ranges.some(range=>range.day&&range.day>=today)||!!item.stages?.some(step=>step.day>=today)||
   !!task.planning?.ranges.some(range=>range.day&&range.day>=today);
  const dated=fixed.length>0||manual;
  const deferred=tutorWorkflow(task).deferredDay;
  const earliest=wbsEarliestDay(latest(today,startDay,deferred&&addDays(deferred,1)),item.tutor?.wbs?.startDay,deadline);
  const row={task,deadline:deadlines[0]??null,recovery:!!recoveryDeadline,
   priority:item.tutor?.wbs?.priority,targetDay:item.tutor?.wbs?.targetDay, fixed,dated,earliest};
  const notice=cycleNotice(membership);
  if(holdCyclePlanning(membership,item.tutor?.wbs)){rows.push({...row,parts:[],reason:notice??CYCLE_UNCONFIRMED});continue;}
  if(item.tutor?.wbs?.calculation||isCalculationTask(task)){
   rows.push({...row,parts:[],reason:'毎日計算で実施'});
   continue;
  }
  if(manual){
   rows.push({...row,parts:[],reason:'手動・採用済みの範囲を保持'});
   continue;
  }
  const last=deadline&&deadline<end?deadline:end;
  const work=taskDraftParts(task,item,tasks,plan,earliest,last,fixed);
  rows.push({...row,...work,reason:work.reason??(!work.parts.length&&!dated?'学習工程を確認':null)});
 }
 rows.sort((a,b)=>Number(a.recovery)-Number(b.recovery)||
  comparePriority(a.priority)-comparePriority(b.priority)||
  byDay(a.deadline??'9999',b.deadline??'9999')||byDay(a.targetDay??'9999',b.targetDay??'9999')||
  Number(b.task.status==='in_progress')-Number(a.task.status==='in_progress')||
  Number(a.parts[0]?.phase==='exercise')-Number(b.parts[0]?.phase==='exercise')||a.task.id.localeCompare(b.task.id));
 const capacities=Object.fromEntries(days.map(day=>{
  const saved=confirmed?.[day]??plan?.capacities[day]??null;
  return [day,{saved,confirmed:confirmed?.[day]!==undefined||!!plan?.confirmedCapacityDays?.includes(day),
   booked:scheduled[day]??0,spent:day===today?usedToday:0}];
 }));
 const eligible=days.filter(day=>!tests.has(day)&&capacities[day].saved!==0);
 const baseRoom=()=>Object.fromEntries(eligible.map(day=>[day,
  Math.max(0,(capacities[day].saved??0)-capacities[day].booked-capacities[day].spent)]));
 const normal=rows.filter(row=>!row.recovery);
 const baseQueue=makeQueue(normal,today);
 const baseLeft=baseRoom();
 const base=addWork(baseQueue,eligible,baseLeft,'available');
 const remainingAfterBase=new Map([...baseQueue].map(([id,job])=>[id,sum(job.parts)]));
 function extraRoom(max:number,allowUnknown=false){
  return Object.fromEntries(eligible.map(day=>{
   const {saved,booked,spent}=capacities[day];
   return [day,saved!==null||allowUnknown?Math.max(0,max-(saved===null?0:Math.max(0,booked+spent-saved))):0];
  }));
 }
 function scenario(extra:number,requiredOnly=false){
  const queue=requiredOnly?makeQueue(normal,today,true):structuredClone(baseQueue);
  const left=requiredOnly?baseRoom():{...baseLeft};
  const first=requiredOnly?addWork(queue,eligible,left,'available'):base;
  const added=extraRoom(extra,requiredOnly);
  const combined=Object.fromEntries(eligible.map(day=>[day,left[day]+added[day]]));
  const second=addWork(queue,eligible,combined,'additional').map(step=>{
   const existing=Math.min(step.minutes,left[step.day]);
   left[step.day]-=existing;
   return {...step,kind:existing===step.minutes?'available' as const:step.kind,additionalMinutes:step.minutes-existing};
  });
  const deferred=new Map(rows.map(row=>{
   const job=queue.get(row.task.id);
   const parts=row.recovery?row.parts:job?.parts??[];
   const day=latest(addDays(today,1),job?.day,row.deadline&&addDays(row.deadline,1),row.earliest);
   return [row.task.id,{day,parts:parts.map(part=>({...part,from:row.deadline?latest(day,part.from):addDays(end,1)}))}];
  }));
  const recovery=addWork(deferred,eligible,Object.fromEntries(eligible.map(day=>[day,additionalExample])),'recovery',true);
  const steps=[...first,...second,...recovery].sort((a,b)=>byDay(a.day,b.day));
  const byTask=new Map(rows.map(row=>{
   const id=row.task.id,matching=steps.filter(step=>step.taskId===id);
   const missing=queue.get(id)?.parts??[];
   return [id,{...row,steps:matching,missesDeadline:!!row.deadline&&(row.recovery||missing.length>0||
    row.fixed.some(step=>step.day>row.deadline!)),remaining:deferred.get(id)!.parts,
    requiredShortfall:sum(missing.filter(part=>!part.conditional)),
    conditionalShortfall:sum(missing.filter(part=>part.conditional)),
    reason:row.reason??(row.recovery?recoveryReason:missing.some(part=>part.beforeFixed)?'採用済み工程との順序を確認':missing.length?row.deadline?noCapacity:'学習枠・期限を確認':null)}];
  }));
  const byDate=new Map(days.map(day=>{
   const info=capacities[day],matching=steps.filter(step=>step.day===day);
   return [day,{...info,steps:matching,proposal:sum(matching.filter(step=>step.kind!=='recovery')),
    additional:info.saved===null?sum(matching.filter(step=>step.kind!=='recovery')):matching.reduce((n,step)=>n+step.additionalMinutes,0),recovery:sum(matching.filter(step=>step.kind==='recovery'))}];
  }));
  return {byTask,byDate,steps,additional:second.reduce((n,step)=>n+step.additionalMinutes,0),requiredShortfall:[...byTask.values()].reduce((n,row)=>n+row.requiredShortfall,0),
   conditionalShortfall:[...byTask.values()].reduce((n,row)=>n+row.conditionalShortfall,0)};
 }
 const plus15=scenario(15),plus30=scenario(30);
 const required=normal.reduce((n,row)=>n+sum(row.parts.filter(part=>!part.conditional)),0);
 const requiredTrial=scenario(Math.max(30,Math.ceil(required/Math.max(1,eligible.filter(day=>
  normal.some(row=>row.deadline&&day<=row.deadline&&day>=row.earliest)).length))),true);
 const allRequired=requiredTrial.requiredShortfall>0?scenario(Math.max(30,required),true):requiredTrial;
 const summary={
  open:rows.length,dated:rows.filter(row=>row.dated).length,
  proposed:[...plus30.byTask.values()].filter(row=>row.steps.length).length,
  undated:[...plus30.byTask.values()].filter(row=>!row.dated&&!row.steps.length).length,
  unestimated:rows.filter(row=>row.reason===fallbackReason).length,
 };
 return {base,remainingAfterBase,plus15,plus30,allRequired,summary};
}

export type TutorDateProjection=ReturnType<typeof projectTutorDates>;
