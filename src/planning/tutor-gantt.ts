import type {CalculationAttempt} from '../daily-calculation';
import {isCalculationTask} from '../daily-calculation-view';
import {getJstDay} from '../review/model';
import {activeStudyCycles,confirmedStudyTests,type EventCalendar} from './events';
import {boundProposals,dayDisplay,displayItem} from './gantt-display';
import {addDays,validDay,type PlanningTask} from './model';
import type {LearningSchedule} from './schedule';
import {tutorAgenda} from './study-pacemaker';
import {cycleNotice,holdCyclePlanning,taskStudyCycle} from './study-cycle';
import {tutorCorrectionMinutes,tutorPhaseNames,tutorWorkflow} from './tutor-workflow';
import type {DraftStep,TutorDateProjection} from './tutor-dates';
import type {TutorPhase,TutorStep,TutorWbs} from './tutor-workflow';

type Period={start:string;end:string};
type CalculationActual={date:string;phase:'exercise'|'correction';seconds:number;score:number};
type GanttPlanRow={task:PlanningTask;window:Period|null;tutorPeriod:Period|null;fixedPeriod:Period|null;days:string[];
 adopted:TutorStep[];steps:DraftStep[];deadline:string|null;reason:string|null;
 recovery:boolean;wbs?:TutorWbs;calculation:boolean;unplacedMinutes:number;unverifiedPlacement:boolean};
const phaseOrder:Record<TutorPhase,number>={exercise:0,grading:1,correction:2,check:3,review:4};
const sortDays=(days:(string|null|undefined)[])=>[...new Set(days.filter((day):day is string=>!!day&&validDay(day)))].sort();
const period=(days:(string|null|undefined)[]):Period|null=>{
 const sorted=sortDays(days);
 return sorted.length?{start:sorted[0],end:sorted.at(-1)!}:null;
};

export function tutorGantt(tasks:PlanningTask[],plan:LearningSchedule|null,today:string,
 projection:TutorDateProjection,calendar:EventCalendar,confirmed:Record<string,number>|null|undefined,
 attempts:CalculationAttempt[]=[]){
 const testDays=new Set(confirmedStudyTests(calendar).map(event=>event.day));
 const ordinaryDay=(start:string)=>{
  let day=start;
  while(testDays.has(day)||(confirmed?.[day]??(plan?.confirmedCapacityDays?.includes(day)?plan.capacities[day]:null))===0)day=addDays(day,1);
  return day;
 };
 const cycles=activeStudyCycles(calendar,today);
 const adoptedItems=new Map(plan?.items.map(item=>[item.taskId,item]));
 const membership=new Map(tasks.map(task=>[task.id,
  taskStudyCycle(task,adoptedItems.get(task.id),calendar,displayItem(task,plan).tutor?.wbs)]));
 const agenda=new Map(tutorAgenda(tasks,plan,today,calendar).map(entry=>[entry.task.id,entry]));
 const calculationActuals=new Map<string,CalculationActual[]>();
 for(const row of attempts){
  if(!row.taskId||row.operationCheck)continue;
  const list=calculationActuals.get(row.taskId)??[];
  list.push({date:getJstDay(row.startedAt),phase:row.attemptType==='redo'||row.attemptNo>1?'correction':'exercise',
   seconds:row.elapsedSeconds,score:row.score});
  calculationActuals.set(row.taskId,list);
 }
 const byTask=new Map<string,GanttPlanRow>(tasks.filter(task=>task.status!=='completed').map(task=>{
  const item=displayItem(task,plan),wbs=item.tutor?.wbs,draft=projection.plus30.byTask.get(task.id);
  const adopted=agenda.get(task.id)?.steps??[];
  const fixed=sortDays([...adopted.map(step=>step.day),...item.ranges.map(range=>range.day),
   ...item.stages?.map(step=>step.day)??[],task.planning?.wbs?.startDay,task.planning?.wbs?.endDay,
   ...boundProposals(task,plan).filter(({record})=>record.selected).map(({record})=>record.adoptedDay)]);
  const calculation=!!wbs?.calculation||isCalculationTask(task);
  const steps:DraftStep[]=[],deadline=draft?.deadline??null;
  const periodStatus=membership.get(task.id)!;
  const notice=cycleNotice(periodStatus);
  const recovery=!holdCyclePlanning(periodStatus,wbs)&&!!deadline&&deadline<today;
  const kind=recovery?'recovery' as const:'wbs' as const;
  let hasConflict=false;
  if(holdCyclePlanning(periodStatus,wbs)&&wbs){
   const state=tutorWorkflow(task);
   for(const hint of wbs.hints){
    if(calculation&&hint.phase!=='exercise'&&hint.phase!=='correction')continue;
    const optionalReview=hint.phase==='review'&&state.phases.includes('check')&&!task.planning?.tutorProgress?.reviewedAt;
    if(!calculation&&!state.phases.includes(hint.phase)&&!optionalReview||adopted.some(step=>step.day===hint.day&&step.phase===hint.phase))continue;
    if(!calculation&&(hint.phase==='grading'||hint.phase==='check'||hint.phase==='review')&&adopted.some(step=>step.phase===hint.phase))continue;
    if(!calculation&&hint.phase==='correction'&&state.count!==null&&
       adopted.filter(step=>step.phase==='correction').reduce((sum,step)=>sum+step.minutes,0)>=tutorCorrectionMinutes(state.count))continue;
    if(calculation&&calculationActuals.get(task.id)?.some(entry=>entry.date===hint.day&&(entry.phase===hint.phase||entry.score===7)))continue;
    steps.push({taskId:task.id,day:hint.day,phase:hint.phase,minutes:hint.minutes,estimated:true,
     conditional:optionalReview||hint.phase==='correction'&&(calculation||state.count===null),kind:'wbs',additionalMinutes:0,
     wbsDay:hint.day,instruction:hint.instruction,source:calculation?'calculation':'wbs'});
   }
  }else if(wbs&&calculation){
   const actual=calculationActuals.get(task.id)??[];
   let previousGroup='',lastDay='';
   for(const hint of [...wbs.hints].sort((a,b)=>a.day.localeCompare(b.day)||phaseOrder[a.phase]-phaseOrder[b.phase])){
    if(hint.phase!=='exercise'&&hint.phase!=='correction')continue;
    if(actual.some(entry=>entry.date===hint.day&&(entry.phase===hint.phase||entry.score===7)))continue;
    const laterGroup=lastDay&&previousGroup!==hint.day?addDays(lastDay,1):lastDay;
    const day=ordinaryDay(sortDays([today,hint.day,laterGroup]).at(-1)!);
    previousGroup=hint.day;
    lastDay=day;
    if(actual.some(entry=>entry.date===day&&(entry.phase===hint.phase||entry.score===7)))continue;
    steps.push({taskId:task.id,day,phase:hint.phase,minutes:hint.minutes,estimated:true,
     conditional:hint.phase==='correction'&&!actual.some(entry=>entry.date===day&&entry.phase==='exercise'),
     kind,additionalMinutes:0,wbsDay:hint.day,instruction:hint.instruction,source:'calculation'});
   }
  }else if(wbs){
   let lastDay=today;
   const parts=draft?.parts??[];
   for(const part of parts){
    const first=sortDays([today,part.from,part.newDay?addDays(lastDay,1):lastDay]).at(-1)!;
    const preferred=part.wbsDay&&(!part.beforeFixed||part.wbsDay<=part.beforeFixed)?part.wbsDay:first;
    const day=ordinaryDay(preferred>first?preferred:first);
    if(part.beforeFixed&&day>part.beforeFixed){
     hasConflict=true;
     break;
    }
    steps.push({taskId:task.id,day,phase:part.phase,minutes:part.minutes,estimated:true,conditional:part.conditional,
     kind,additionalMinutes:0,wbsDay:part.wbsDay,instruction:part.instruction,source:'wbs'});
    lastDay=day;
   }
   const checkDay=sortDays([...adopted,...steps].filter(step=>step.phase==='check').map(step=>step.day)).at(-1);
   const reviewHint=wbs.hints.findLast(hint=>hint.phase==='review');
   if(checkDay&&checkDay>=today&&reviewHint&&!task.planning?.tutorProgress?.reviewedAt&&
      !parts.some(part=>part.phase==='review')&&!adopted.some(step=>step.phase==='review')){
    const day=ordinaryDay(reviewHint.day>checkDay?reviewHint.day:checkDay);
    steps.push({taskId:task.id,day,phase:'review',minutes:reviewHint.minutes,estimated:true,conditional:true,
     kind,additionalMinutes:0,wbsDay:reviewHint.day,instruction:reviewHint.instruction,source:'wbs'});
   }
  }else{
   steps.push(...draft?.steps??[]);
  }
  const days=steps.map(step=>step.day);
  const ordinaryStages=steps.filter(step=>step.phase!=='review'||!step.conditional).map(step=>step.day);
  const tutorPeriod=period(wbs?[wbs.startDay,wbs.targetDay,...ordinaryStages,...adopted.map(step=>step.day)]:days);
  const fixedPeriod=period(fixed);
  const window=period([tutorPeriod?.start,tutorPeriod?.end,fixedPeriod?.start,fixedPeriod?.end,...days]);
  const reason=notice??(!recovery&&deadline&&steps.some(step=>step.day>deadline&&!step.conditional)?'日程不整合':null)??(hasConflict?'採用済み工程の前に残工程を実施できる日を確認':calculation?
   (wbs?'毎日計算の反復予定と履歴を表示':'毎日計算の反復日が未登録'):
   !window?(draft?.reason==='残工程の時間を確認'?'演習の範囲または目安時間を確認':draft?.reason??'WBSの工程日・残工程を確認'):
   draft?.reason==='残工程の時間を確認'?'残工程を見積もるため演習範囲・時間を確認':null);
  return [task.id,{task,window,tutorPeriod,fixedPeriod,days:sortDays([...fixed,...days]),adopted,steps,deadline,reason,recovery,
   wbs,calculation,unplacedMinutes:projection.remainingAfterBase.get(task.id)??0,
   unverifiedPlacement:!periodStatus.verified&&!fixedPeriod&&!calculation}] as const;
 }));
 return {byTask,agenda,calculationActuals,membership,cycles};
}

export type TutorGantt=ReturnType<typeof tutorGantt>;

type FormalWork={label:string;minutes:number|null;conditional?:boolean;phase?:TutorPhase};
type DayWork={formal:FormalWork[];draft:DraftStep[]};
const legacyPhase={first_and_marking:'演習・採点',correction:'解き直し',final_check:'理解確認'} as const;

// The same task/day index feeds the task markers, every ancestor count and the day details.
export function ganttDayWork(timeline:TutorGantt,plan:LearningSchedule|null){
 return new Map([...timeline.byTask].map(([id,row])=>{
  const item=displayItem(row.task,plan);
  const days=sortDays([...row.adopted.map(step=>step.day),...row.steps.map(step=>step.day),
   ...item.ranges.map(range=>range.day),...item.stages?.map(stage=>stage.day)??[],
   ...boundProposals(row.task,plan).filter(({record})=>record.selected).map(({record})=>record.adoptedDay)]);
  const byDay=new Map<string,DayWork>();
  for(const day of days){
   const adopted=row.adopted.filter(step=>step.day===day);
   const {ranges,stages,adopted:recommendations}=dayDisplay(row.task,item,plan,day);
   const formal:FormalWork[]=adopted.map(step=>({
    label:tutorPhaseNames[step.phase],minutes:step.minutes,conditional:step.conditional,phase:step.phase,
   }));
   formal.push(...(stages.length?stages.filter(stage=>!adopted.some(({phase})=>
    stage.phase==='first_and_marking'?phase==='exercise'||phase==='grading':
    phase===(stage.phase==='final_check'?'check':stage.phase)))
    .map(stage=>({label:legacyPhase[stage.phase],minutes:stage.minutes,conditional:stage.conditional})):
    ranges.map(range=>({label:range.label,minutes:range.minutes}))));
   if(!formal.length)formal.push(...recommendations.map(({proposal})=>({
    label:'採用した家庭推奨',minutes:proposal.estimatedWorkSeconds===null?null:proposal.estimatedWorkSeconds/60,
   })));
   const draft=row.steps.filter(step=>step.day===day);
   if(formal.length||draft.length)byDay.set(day,{formal,draft});
  }
  return [id,byDay] as const;
 }));
}

export function ganttPlanSummary(timeline:TutorGantt,work:ReturnType<typeof ganttDayWork>){
 return [...timeline.byTask.values()].reduce((total,row)=>{
  const days=[...work.get(row.task.id)?.values()??[]];
  return {
   wbs:total.wbs+Number(!!row.wbs&&!!row.tutorPeriod),
   datedSteps:total.datedSteps+days.reduce((sum,day)=>sum+day.formal.length+day.draft.length,0),
   booked:total.booked+Number(days.some(day=>day.formal.length>0)),
   unplaced:total.unplaced+Number(row.unplacedMinutes>0||row.unverifiedPlacement),
   missing:total.missing+Number(!row.window),
  };
 },{wbs:0,datedSteps:0,booked:0,unplaced:0,missing:0});
}
