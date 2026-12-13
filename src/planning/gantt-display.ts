import {tutorStepPending,tutorWorkflow,type TutorStep} from './tutor-workflow';
import {liveQuestionMeasurement,questionActual,questionComparison} from './question-progress';
import { getJstDay } from '../review/model';
import { difference,aggregate,validDay,makeBaseline,planOf,type PlanningTask } from './model';
import { oldItem,taskIdentity } from './official-schedule';
import { actualOf,matchesScheduleTask,registeredWbs,scheduleDaily,scheduleProgress,type LearningSchedule,type ScheduleItem } from './schedule';
export function displayItem(task:PlanningTask,plan:LearningSchedule|null){
 const existing=oldItem(task),native=plan?.items.find(i=>i.taskId===task.id&&matchesScheduleTask(i,task));
 const independent=registeredWbs(task,plan)?.tutor;
 const tutor=independent?{...native?.tutor,steps:native?.tutor?.steps??[],
  scope:independent.scope,remaining:independent.remaining,wbs:independent.wbs}:native?.tutor;
 if(!native)return tutor?{...existing,tutor}:existing;
 return {...native,tutor,ranges:native.ranges.length?native.ranges:existing.ranges,
  dailyWork:native.ranges.length?native.dailyWork:existing.dailyWork,
  baseline:task.planning?.targetRevisions?.some(r=>r.id===task.planning?.baseline?.id)?existing.baseline:native.baseline.targetDay||!existing.baseline.targetDay?native.baseline:existing.baseline};
}
export function bookedScheduleMinutes(tasks:PlanningTask[],items:Iterable<ScheduleItem>){
 const minutes:Record<string,number>={};
 const adopted=new Map<string,ScheduleItem>();
 const live=new Map(tasks.map(task=>[task.id,task]));
 function add(ranges:ScheduleItem['ranges']|NonNullable<ScheduleItem['stages']>|TutorStep[]){
  for(const {day,minutes:duration} of ranges)if(day)minutes[day]=(minutes[day]??0)+duration;
 }
 for(const item of items){
  adopted.set(item.taskId,item);
  add(item.stages?.length?item.stages:item.ranges);
  const task=live.get(item.taskId);
  if(item.tutor)add(task?visibleTutorSteps(task,item):item.tutor.steps);
 }
 for(const task of tasks)if(task.status!=='completed'&&task.planning?.ranges?.length){
  const item=adopted.get(task.id);
  if(!item?.ranges.length&&!item?.stages?.length)add(oldItem(task).ranges);
 }
 return minutes;
}
export function planRegistered(task:PlanningTask,plan:LearningSchedule|null){return !!plan?.items.some(i=>i.taskId===task.id)||!!(task.planning&&(task.planning.ranges.length||task.planning.endDay||task.planning.baseline?.targetDay));}
export function measuredProgress(task:PlanningTask,item:ScheduleItem){
 if(task.status==='completed')return 100;
 const hasRangeActual=item.ranges.some(r=>{const a=task.scheduleActuals?.[r.id],old=task.planning?.ranges.find(o=>o.id===r.id);return !!(a?.done||a?.graded||a?.corrected||old?.done||old?.graded||old?.corrected);});
 const percent=task.planning?.questionMeasurement?questionActual(liveQuestionMeasurement(task))?.percent??null:
  hasRangeActual?scheduleProgress(task,item):null;
 const guided=!!task.planning?.tutorProgress||!!item.tutor&&!item.tutor.wbs?.calculation;
 return percent===100&&guided&&tutorWorkflow(task).phases.length?null:percent;
}
export const measuredAggregate=(tasks:PlanningTask[])=>tasks.every(t=>measuredProgress(t,displayItem(t,null))!==null)?aggregate(tasks):null;
export function displayDifference(task:PlanningTask,item:ScheduleItem,today:string){const q=questionComparison(task,item,today);const progress=measuredProgress(task,item);if(q)return{progress,manual:progress===null?null:q.manual,goal:progress===null?null:q.goal};return{progress,manual:difference(progress,scheduleDaily(item),today),goal:difference(progress,item.baseline.daily,today)};}
export function progressText(task:PlanningTask,item:ScheduleItem){const value=measuredProgress(task,item);return value!==null?Math.round(value)+'%':task.status==='not_started'?'未着手':'進捗未測定';}
export function boundProposals(task:PlanningTask,plan:LearningSchedule|null){return plan?.proposalImport?.records.filter(r=>r.taskId===task.id&&r.verified&&r.identity===taskIdentity(task)).flatMap(record=>{const proposal=plan.proposalImport!.source.taskProposals.find(p=>p.proposalTaskId===record.proposalTaskId);return proposal?[{record,proposal}]:[];})??[];}
export function endDisplay(task:PlanningTask,plan:LearningSchedule|null){const item=plan?.items.find(i=>i.taskId===task.id),manual=task.planning?.endDay||null,adopted=boundProposals(task,plan).find(b=>b.record.selected&&b.record.adoptRecommendation&&item?.endDay===b.proposal.recommendedEndDate);return{day:item?.endDay||manual,source:item?.endDay?(adopted?'採用した家庭推奨':plan?.provisional?'仮計画の採用設定':'採用済み計画'):manual?'既存タスクの手動設定':'終了予定未設定',conflict:item?.endDay&&manual&&item.endDay!==manual?manual:null,reference:boundProposals(task,plan).filter(b=>!b.record.selected||!b.record.adoptRecommendation).map(b=>b.proposal.recommendedEndDate).filter((d):d is string=>!!d)};}
export function targetDisplay(task:PlanningTask,plan:LearningSchedule|null,tasks:PlanningTask[],today:string){const fixed=displayItem(task,plan).baseline.targetDay;if(fixed)return{day:fixed,label:'固定目標'};const quantityGoal=task.planning?.questionGoal;if(quantityGoal){const day=Object.keys(quantityGoal.plan.daily).sort().at(-1);if(day)return{day,label:'数量固定目標 r'+quantityGoal.revision};}if(plan&&!plan.provisional&&Object.keys(plan.capacities).length&&planOf(task).ranges.length){const candidate=makeBaseline(task,[task],plan.capacities,tasks,today,'preview',null);if(candidate.targetDay)return{day:candidate.targetDay,label:'推定候補（未採用）'};}return{day:null,label:'算出条件不足'};}
export function historyDay(h:PlanningTask['history'][number]){return typeof h.endAt==='number'&&Number.isFinite(h.endAt)?getJstDay(h.endAt):h.date&&validDay(h.date)?h.date:null;}
export function visibleTutorSteps(task:PlanningTask,item:ScheduleItem){
 if(!item.tutor?.steps.length||task.status==='completed')return [];
 const state=tutorWorkflow(task);
 return item.tutor.steps.filter(step=>tutorStepPending(state,step)).map(step=>
  step.phase==='correction'&&step.conditional&&state.count!==null?{...step,conditional:false}:step);
}
export function dayDisplay(task:PlanningTask,item:ScheduleItem,plan:LearningSchedule|null,day:string){
 const registered=planRegistered(task,plan),ranges=registered?item.ranges.filter(r=>r.day===day):[],adopted=boundProposals(task,plan).filter(b=>b.record.selected&&b.record.adoptedDay===day);
 const stages=item.stages?.filter(s=>s.day===day)??[];
 const tutorSteps=visibleTutorSteps(task,item).filter(step=>step.day===day);
 const actualRanges=item.ranges.filter(r=>{const a=actualOf(task,r.id),old=task.planning?.ranges.find(o=>o.id===r.id);return a?.actualDay===day&&(a.done||a.graded||a.corrected||(old?.actualSeconds??0)>0);});
 const histories=task.history.filter(h=>historyDay(h)===day&&h.duration>0&&!h.operationCheck&&h.reviewStatus!=='pending');
 const quantity=task.planning?.questionMeasurement,quantityRecorded=!!quantity?.confirmed&&getJstDay(quantity.observedAt)===day&&((quantity.firstDone??0)>0||(quantity.graded??0)>0||(quantity.redoDone??0)>0);
 const progress=task.planning?.tutorProgress;
 const actualTutorPhases=(['exercise','grading','correction','check','review'] as const).filter((_,index)=>{
  const at=[progress?.exerciseAt,progress?.assessment?.at,progress?.correctedAt,progress?.check?.at,progress?.reviewedAt][index];
  return !!at&&getJstDay(at)===day;
 });
 const minutes=stages.length?stages.reduce((n,s)=>n+s.minutes,0):ranges.length?ranges.reduce((n,r)=>n+r.minutes,0):adopted.length&&adopted.every(b=>b.proposal.estimatedWorkSeconds!==null)?adopted.reduce((n,b)=>n+b.proposal.estimatedWorkSeconds!/60,0):null;
 return{ranges,adopted,stages,tutorSteps,planned:ranges.length>0||stages.length>0||adopted.length>0||tutorSteps.length>0,
  minutes:tutorSteps.length?(minutes??0)+tutorSteps.reduce((sum,step)=>sum+step.minutes,0):minutes,
  actual:actualRanges.length>0||histories.length>0||quantityRecorded||actualTutorPhases.length>0,actualRanges:actualRanges.length,
  actualTutorPhases,seconds:histories.reduce((n,h)=>n+h.duration,0),historyCount:histories.length};
}
