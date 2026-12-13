import {confirmedStudyTests,DEFAULT_CALENDAR,type EventCalendar} from './events';
import {cycleNotice,holdCyclePlanning,taskStudyCycle} from './study-cycle';
import {tutorWorkflow} from './tutor-workflow';
import {addsRegisteredRanges,workloadEvidence} from './workload';
import {bookedScheduleMinutes} from './gantt-display';
import {prepareScheduleFile} from './import-file';
import {validDay,type PlanningTask} from './model';
import {oldItem} from './official-schedule';
import {AUTO_SCHEDULE_ID,type ScheduleSyncState,type SyncDecision,type SyncSource} from './schedule-sync-state';
import {actualOf,canonical,isArchivableDeletedTutorItem,isWbsOnlyItem,matchesScheduleTask,type LearningSchedule,type ScheduleItem} from './schedule';

export type SyncTask={task:PlanningTask;createdAt:number;updatedAt:number};
export type SyncClassification={
 taskId:string;unit:string;title:string;
 kind:'A'|'B'|'C'|'D';outcome:'applied'|'retained'|'unplaced'|'waiting'|'held';reason:string;
};
type SyncInput={
 candidate:LearningSchedule;source:SyncSource;observedAt:number;
 calendar?:EventCalendar;current:LearningSchedule|null;previous:ScheduleSyncState|null;autoRevision:number;
 tasks:SyncTask[];targetRounds:string[];confirmedCapacities:Record<string,number>;binding:string;today:string;now:number;
 deletedTasks?:ReadonlyMap<string,PlanningTask>;
};

const versionId=(plan:LearningSchedule|null)=>plan?plan.planId+'--r'+plan.revision:null;
const hasDate=(item:ScheduleItem|undefined)=>!!item&&(!!item.endDay||Object.keys(item.dailyWork).length>0||!!item.stages?.length||!!item.tutor?.steps.length);
const tutorDays=(item:ScheduleItem)=>item.tutor?.steps.map(step=>step.day)??[];
const dates=(item:ScheduleItem)=>item.stages?.length?item.stages:item.ranges;
const historicalSlots=(item:ScheduleItem)=>dates(item).filter(r=>r.day).map(r=>[r.day,r.minutes].join(':')).sort();

export function tutorDeadlines(task:PlanningTask,current:LearningSchedule|null,item?:ScheduleItem,calendar=DEFAULT_CALENDAR,wbs=item?.tutor?.wbs){
 const {cycle}=taskStudyCycle(task,item,calendar,wbs);
 const scope=cycle&&item?current?.scope.filter(s=>s.unit===task.unit&&s.subjects.includes(item.subject)&&
  s.deadline&&s.deadline<=cycle.end&&(!cycle.start||s.deadline>=cycle.start)).map(s=>s.deadline)??[]:[];
 return [...new Set([task.planning?.deadline,item?.deadline,cycle?.end,...scope]
  .filter((day):day is string=>!!day&&validDay(day)))].sort();
}

export function tutorDeadlineReview(task:PlanningTask,current:LearningSchedule|null,item:ScheduleItem|undefined,calendar:EventCalendar){
 const membership=taskStudyCycle(task,item,calendar),limit=membership.cycle?.end;
 const later=limit?tutorDeadlines(task,current,item,calendar).filter(day=>day>limit):[];
 return [cycleNotice(membership),...(later.length?['保存済み期限 '+later.join('・')+' と回の完了期限 '+limit+' の相違を要確認']:[])].filter(Boolean).join('／');
}

// The saved capacities are ordinary study time with no recovery-specific designation.
export const RECOVERY_WAITING = '回復学習の時間未確保・再計画待ち';
export function pendingRecoveryDeadline(deadline:string|null|undefined,today:string){
 return deadline&&deadline<today?deadline:null;
}

export function tutorStudyWindow(task:PlanningTask,current:LearningSchedule|null,item:ScheduleItem|undefined,today:string,calendar=DEFAULT_CALENDAR,wbs=item?.tutor?.wbs){
 const membership=taskStudyCycle(task,item,calendar,wbs);
 const fixed=tutorDeadlines(task,current,item,calendar,wbs);
 const recoveryDeadline=task.status==='completed'||!membership.verified?null:pendingRecoveryDeadline(fixed[0],today);
 const deadline=recoveryDeadline?null:fixed[0]??null;
 return {fixed,deadline,recoveryDeadline,membership,startDay:membership.cycle?.start??null,testDays:confirmedStudyTests(calendar).map(test=>test.day)};
}

function sameHistoricalSlots(old:ScheduleItem,proposed:ScheduleItem,today:string){
 return old.endDay===proposed.endDay&&old.deadline===proposed.deadline&&dates(old).every(r=>!r.day||r.day<today)
  &&canonical(old.tutor)===canonical(proposed.tutor)&&canonical(historicalSlots(old))===canonical(historicalSlots(proposed))&&canonical(old.baseline)===canonical(proposed.baseline);
}

export function tutorScheduleProtection(task:PlanningTask,item:ScheduleItem,old?:ScheduleItem){
 const planning=task.planning;
 if(task.status==='completed')return '完了済み課題';
 if(task.isRunning||(task.currentDuration??0)>0)return '学習タイマーが進行中';
 if(planning?.wbs?.startDay||planning?.wbs?.endDay||planning?.endDay||planning?.ranges?.some(r=>r.day)
   ||planning?.questionPlan?.confirmed)return '手動予定・採用済み日別数量を保持';
 if(old?.stages?.length)return '採用済みの工程を保持';
 if([...(old?.ranges??[]),...item.ranges].some(r=>{const a=actualOf(task,r.id);return a&&(a.done||a.graded||a.corrected||a.actualDay);})){
  return '既存の範囲実績・採点・直しを保持';
 }
 return '';
}

function heldReason(entry:SyncTask,item:ScheduleItem,old:ScheduleItem|undefined,input:SyncInput){
 const {task,createdAt,updatedAt}=entry;
 if(task.isRunning||(task.currentDuration??0)>0)return tutorScheduleProtection(task,item,old);
 if(task.status==='completed'&&!(item.tutor&&old?.tutor&&!item.tutor.steps.length))return '完了済み課題';
 const freshRegistration=createdAt>input.observedAt&&createdAt===updatedAt&&task.status==='not_started'&&!task.history.length&&!Object.keys(task.scheduleActuals??{}).length;
 if(updatedAt>input.observedAt&&!freshRegistration)return '計画作成後に課題・実績が更新された';
 if(item.tutor){
  const base=old??oldItem(task);
  if(canonical({...item,tutor:undefined})!==canonical({...base,tutor:undefined}))return '確定予定・範囲・期限・目標の元設定を保持';
  const state=tutorWorkflow(task);
  const phases=[...new Set([...item.tutor.steps,...item.tutor.remaining??[]].map(step=>step.phase))];
  const calculation=item.tutor.wbs?.calculation===true;
  if(calculation&&(!isCalculationTask(task)||phases.length))return '毎日計算は既存の計算記録を使用';
  if(phases.some((phase,index)=>phase!==state.phases[index])||!phases.length&&!old?.tutor&&!calculation||
     item.tutor.remaining&&phases.length!==state.phases.length||
     item.tutor.remaining?.some(step=>step.conditional!==(step.phase==='correction'&&state.count===null))||
     item.tutor.steps.some(step=>step.day===state.deferredDay||step.conditional!==(step.phase==='correction'&&state.count===null)||
       state.retryDay&&(step.phase==='review'||step.phase==='check')&&step.day<=state.retryDay)){
   return '演習・採点・直し・理解確認の最新状態と一致しない';
  }
  const registered=oldItem(task).ranges;
  const ranges=!base.ranges.length||state.phases[0]==='exercise'&&addsRegisteredRanges(base.ranges,registered)?registered:base.ranges;
  const expectedScope=workloadEvidence(task,ranges,input.tasks.map(entry=>entry.task),input.current).scope?.label.slice(0,200)??null;
  if(item.tutor.scope!==expectedScope)return '確認済みの学習範囲と一致しない';
 }
 if(!item.tutor&&old?.tutor)return '家庭教師の工程予定を保持';
 const protectedReason=item.tutor?'':tutorScheduleProtection(task,item,old);
 if(protectedReason)return protectedReason;
 const {fixed,deadline,recoveryDeadline,startDay,testDays,membership}=tutorStudyWindow(task,input.current,old,input.today,input.calendar,item.tutor?.wbs);
 if(holdCyclePlanning(membership,item.tutor?.wbs))return cycleNotice(membership)??'';
 if(!item.tutor&&item.deadline&&fixed.some(d=>d!==item.deadline))return '確定期限と候補の期限が競合';
 const days=item.tutor?tutorDays(item):Object.keys(item.dailyWork);
 if(days.some(day=>day<input.today))return '候補に過去の予定日が含まれる';
 if(startDay&&days.some(day=>day<startDay))return '次回開始日より前の候補予定';
 if(testDays.some(day=>days.includes(day)))return '確認済みテスト当日の候補予定';
 const recovery=item.tutor?.recoveryDeadline;
 if(recovery&&recovery!==recoveryDeadline)return '回復予定の確定期限が一致しない';
 if(recoveryDeadline&&days.length)return RECOVERY_WAITING;
 const limits=recovery?[deadline]:[fixed[0],item.deadline];
 if([...days,...(!item.tutor&&item.endDay?[item.endDay]:[])].some(day=>limits.some(deadline=>deadline&&day>deadline)))return '候補の予定が確定期限を超える';
 if(!days.length&&!item.tutor)return '日付のない候補は未配置として保持';
 return '';
}

export function mergeTutorSchedule(input:SyncInput){
 const {candidate,current,source,previous,tasks,binding,today,now}=input;
 if(candidate.calendar&&canonical(candidate.calendar)!==canonical(input.calendar))throw Error('家庭教師のイベント参照が変更されています。');
 const currentVersion=versionId(current);
 const replay=previous?.source?.revision===source.revision;
 const capacityOnly=!candidate.items.length&&!candidate.wbsItems?.length;
 if(candidate.accountBinding!==binding||source.planId!==candidate.planId||source.revision!==candidate.revision||
    source.baseVersion!==(candidate.baseVersion??null)||candidate.sync||candidate.proposalImport||
    candidate.confirmedCapacityDays!==undefined||candidate.items.some(i=>i.stages?.length&&!i.tutor)){
  throw Error('公開元・認証アカウント・日別範囲の計画形式を確認してください。');
 }
 if(previous?.source&&(previous.source.planId!==source.planId||previous.source.revision>source.revision||
   replay&&canonical(previous.source)!==canonical(source))){
  throw Error('旧revision・異なる計画系列・同じrevisionの内容変更を拒否しました。');
 }
 if(replay?previous.versionId!==currentVersion:source.baseVersion!==currentVersion){
  throw Error('採用元revisionが現在の本番と一致しません。最新計画から再作成してください。');
 }
 if(capacityOnly&&!current)throw Error('学習可能時間の訂正には採用済み計画が必要です。');
 const currentItems=new Map(current?.items.map(i=>[i.taskId,i]));
 const proposed=new Map(candidate.items.map(i=>[i.taskId,i]));
 const live=new Map(tasks.map(e=>[e.task.id,e]));
 const nextItems=new Map(currentItems);
 const registry=new Map(current?.wbsItems?.map(item=>[item.taskId,item]));
 const appliedAlready=new Set(replay?previous.appliedTaskIds:[]);
 const waitingAlready=new Set(replay?previous.waitingTaskIds:[]);
 const classifications:SyncClassification[]=[];
 const decisions:SyncDecision[]=[];
 const changed:ScheduleItem[]=[];
 const wbsChanged:ScheduleItem[]=[];
 const detached:ScheduleItem[]=[];
 const archived=new Map<string,PlanningTask>();
 let removedWbs=false;
 for(const [id,item] of registry){
  const deleted=input.deletedTasks?.get(id);
  if(!deleted||live.has(id)||!matchesScheduleTask(item,deleted))continue;
  archived.set(id,deleted);
  registry.delete(id);
  removedWbs=true;
 }
 // Retain an adopted booking in the revision history. Deletion releases its
 // active capacity without making the previous booking an executable task.
 for(const [id,item] of currentItems){
  const deleted=input.deletedTasks?.get(id);
  if(deleted&&!live.has(id)&&matchesScheduleTask(item,deleted))archived.set(id,deleted);
 }
 if(!replay&&candidate.archiveDeletedWbs){
  const incoming=new Set(candidate.wbsItems?.map(item=>item.taskId));
  if(current?.wbsItems?.length||candidate.items.length||Object.keys(candidate.capacities).length||candidate.calendar||
     tasks.some(({task})=>input.targetRounds.includes(task.unit)&&!incoming.has(task.id))){
   throw Error('削除済みWBSの整理には対象回の全有効課題を含む初回移行候補が必要です。');
  }
  for(const id of candidate.archiveDeletedWbs){
   const old=currentItems.get(id),deleted=input.deletedTasks?.get(id);
   if(!old||!deleted||live.has(id)||incoming.has(id)||!input.targetRounds.includes(old.unit)||
      !isArchivableDeletedTutorItem(old,today)||!matchesScheduleTask(old,deleted)){
    throw Error(id+'：削除を確認できる対象回のWBSまたは過去のみの家庭教師工程が必要です。');
   }
   archived.set(id,deleted);
   nextItems.delete(id);
   removedWbs=true;
  }
 }
 const classify=(i:Pick<ScheduleItem,'taskId'|'unit'|'title'>,kind:SyncClassification['kind'],outcome:SyncClassification['outcome'],reason:string)=>{
  classifications.push({taskId:i.taskId,unit:i.unit,title:i.title,kind,outcome,reason});
  if(outcome==='applied'||outcome==='waiting'||outcome==='held')decisions.push({taskId:i.taskId,kind:outcome,reason});
 };
 for(const item of candidate.items){
  const entry=live.get(item.taskId),old=currentItems.get(item.taskId);
  if(!entry){classify(item,'C','waiting','本番に一致するtaskIdの登録待ち');continue;}
  const {task}=entry;
  if(!matchesScheduleTask(item,task)){
   classify(item,'D','held','回・教科・教材または課題名が一致しない');continue;
  }
  if(appliedAlready.has(item.taskId)||old&&(canonical(item)===canonical(old)||sameHistoricalSlots(old,item,today))){
   classify(item,'A','retained','同じ予定を保持');continue;
  }
  if(!input.targetRounds.includes(item.unit)){classify(item,'D','held','公開対象回に含まれない');continue;}
  const reason=heldReason(entry,item,old,input)||
   (replay&&!waitingAlready.has(item.taskId)?'保留解除には新しい家庭教師revisionが必要':'');
  if(reason){classify(item,'D','held',reason);continue;}
  const next:ScheduleItem={...item,deadline:old?old.deadline:item.deadline,baseline:old?.baseline??oldItem(task).baseline};
  delete next.questionGoalCandidate;
  if(old?.questionPlan)next.questionPlan=old.questionPlan;
  else delete next.questionPlan;
  nextItems.set(item.taskId,next);
  changed.push(next);
  classify(item,'A','applied','一致した最新課題の日別範囲を統合');
 }
 // A WBS can be retained even when the task is running or has no available day.
 // All its changes are validated before any part of the input is written.
 if(!replay)for(const row of candidate.wbsItems??[]){
  const entry=live.get(row.taskId);
  if(!entry||!input.targetRounds.includes(row.unit)||!isWbsOnlyItem(row)||
    !matchesScheduleTask(row,entry.task)||entry.updatedAt>input.observedAt)
   throw Error(row.title+'：WBSと本番の課題または取得時点が一致しません。');
  if(canonical(registry.get(row.taskId))!==canonical(row)){
   registry.set(row.taskId,row);
   wbsChanged.push(row);
  }
  const old=currentItems.get(row.taskId);
  if(old&&!proposed.has(row.taskId)&&canonical(old)===canonical(row)){
   nextItems.delete(row.taskId);
   detached.push(row);
  }
 }
 for(const {task} of tasks){
  if(proposed.has(task.id))continue;
  const hasPlan=hasDate(currentItems.get(task.id))||hasDate(oldItem(task))||!!task.planning?.wbs?.startDay||!!task.planning?.wbs?.endDay;
  classify({taskId:task.id,unit:task.unit,title:task.title},'B',hasPlan||task.status==='completed'?'retained':'unplaced',hasPlan?'既存予定を保持':task.status==='completed'?'完了済み課題を保持':'今回の候補に予定なし');
 }
 const touchedDays=new Set(changed.flatMap(i=>i.tutor?tutorDays(i):Object.keys(i.dailyWork)));
 const oldCapacities=current?.capacities??{};
 const capacities={...oldCapacities};
 const oldConfirmedDays=current?.confirmedCapacityDays??[];
 const confirmedDays=new Set(oldConfirmedDays);
 const capacityDays=new Set([...touchedDays,...Object.keys(candidate.capacities).filter(day=>day>=today)]);
 for(const day of capacityDays){
  const confirmed=input.confirmedCapacities[day];
  const limit=confirmed??candidate.capacities[day]??oldCapacities[day];
  if(limit!==undefined)capacities[day]=limit;
  if(confirmed!==undefined)confirmedDays.add(day);
  else confirmedDays.delete(day);
 }
 const confirmedCapacityDays=[...confirmedDays].sort();
 const capacityChanged=canonical(capacities)!==canonical(oldCapacities)||
  canonical(confirmedCapacityDays)!==canonical(oldConfirmedDays);
 const calendarChanged=!!candidate.calendar&&canonical(current?.calendar)!==canonical(candidate.calendar);
 const savePlan=changed.length>0||wbsChanged.length>0||detached.length>0||removedWbs||!replay&&(calendarChanged||capacityOnly&&capacityChanged);
 if(savePlan){
  const booked=bookedScheduleMinutes(tasks.map(entry=>entry.task),[...nextItems.values()].filter(item=>!archived.has(item.taskId)));
  for(const day of capacityDays){
   if(!touchedDays.has(day)&&capacities[day]===oldCapacities[day])continue;
   const limit=capacities[day];
   if(limit===undefined||(booked[day]??0)>limit)throw Error(day+'：既存予定と統合すると認められた学習枠を超えます。');
  }
 }
 const scope=structuredClone(current?.scope??[]);
 for(const item of [...changed,...wbsChanged]){
  if(scope.some(s=>s.unit===item.unit&&s.subjects.includes(item.subject)))continue;
  const incoming=candidate.scope.find(s=>s.unit===item.unit&&s.subjects.includes(item.subject));
  const deadline=scope.find(s=>s.unit===item.unit)?.deadline??incoming?.deadline??null;
  const group=scope.find(s=>s.unit===item.unit&&s.deadline===deadline);
  if(group)group.subjects.push(item.subject);
  else scope.push({unit:item.unit,subjects:[item.subject],deadline});
 }
 const merged:LearningSchedule|null=savePlan?{
  schemaVersion:'learning-schedule/1',planId:AUTO_SCHEDULE_ID,revision:Math.max(current?.revision??0,input.autoRevision)+1,
  baseVersion:currentVersion,generatedAt:new Date(now).toISOString(),accountBinding:binding,
  provisional:candidate.provisional||!!current?.provisional,notes:candidate.notes,gaps:candidate.gaps,
  scope,capacities,...(confirmedCapacityDays.length?{confirmedCapacityDays}:{}),items:[...nextItems.values()],
  ...(registry.size||current?.wbsItems?{wbsItems:[...registry.values()]}:{}),sync:{source,decisions},
  ...(candidate.calendar||current?.calendar?{calendar:candidate.calendar??current?.calendar}:{}),
  ...(current?.proposalImport?{proposalImport:current.proposalImport}:{}),
 }:null;
 const plan=merged?prepareScheduleFile(JSON.stringify(merged),tasks.map(e=>e.task),current,binding,true,archived).plan:null;
 const waiting=decisions.filter(d=>d.kind==='waiting'),held=decisions.filter(d=>d.kind==='held');
 const unplaced=classifications.filter(row=>{
  const task=live.get(row.taskId)?.task;
  return task&&task.status!=='completed'&&!hasDate(nextItems.get(row.taskId))&&!hasDate(oldItem(task))&&!task.planning?.wbs?.startDay&&!task.planning?.wbs?.endDay;
 });
 const appliedTaskIds=[...new Set([...appliedAlready,...changed.map(i=>i.taskId)])].sort();
 const state:ScheduleSyncState={
  schemaVersion:1,status:waiting.length||held.length?(appliedTaskIds.length?'partial':'pending'):'synced',
  syncedAt:plan?now:previous?.syncedAt??null,versionId:versionId(plan??current),unplaced:unplaced.length,
  waiting:waiting.length,conflicts:held.length,reasons:[...new Set([...waiting,...held].map(d=>d.reason))].slice(0,12),
  source,appliedTaskIds,waitingTaskIds:waiting.map(d=>d.taskId).sort(),
 };
 const appliedMinutes:Record<string,number>={};
 for(const item of changed){
  const slots=item.tutor?.steps??Object.entries(item.dailyWork).map(([day,work])=>({day,minutes:work.minutes}));
  for(const {day,minutes} of slots)appliedMinutes[day]=(appliedMinutes[day]??0)+minutes;
 }
 return {plan,state,classifications,unplaced,changed,wbsChanged,detached,archived:[...archived.keys()],minutes:appliedMinutes};
}
import {isCalculationTask} from '../daily-calculation-view';
