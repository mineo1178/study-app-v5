import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readdir,readFile,rm,rmdir,unlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {activeStudyCycles,DEFAULT_CALENDAR,studyCycles} from '../../src/planning/events';
import {bookedScheduleMinutes,visibleTutorSteps} from '../../src/planning/gantt-display';
import {addDays,type PlanningTask} from '../../src/planning/model';
import {replanCapacities} from '../../src/planning/schedule-capacity';
export {replanCapacities} from '../../src/planning/schedule-capacity';
import {oldItem} from '../../src/planning/official-schedule';
import {isCalculationTask} from '../../src/daily-calculation-view';
import {canonical,isWbsOnlyItem,materialKey,parseSchedule,registeredWbs,type LearningSchedule,type ScheduleItem} from '../../src/planning/schedule';
import {holdCyclePlanning} from '../../src/planning/study-cycle';
import {mergeTutorSchedule,RECOVERY_WAITING,tutorDeadlineReview,tutorDeadlines,tutorStudyWindow} from '../../src/planning/schedule-sync';
import {remainingWbsParts,wbsEarliestDay} from '../../src/planning/tutor-wbs-days';
import {addsRegisteredRanges,usableEstimateHistory,workloadEvidence} from '../../src/planning/workload';
import {tutorWorkflow,type TutorEstimate,type TutorPhase,type TutorPlan,type TutorStep,type TutorWbs} from '../../src/planning/tutor-workflow';
import {SUBJECTS} from '../../src/review/model';
import {publishReady,writeJsonAtomic} from './manifest';
import {quotaPause} from './task-reads';

type Snapshot={taskId:string;unit:string;status:PlanningTask['status'];createdAt:number;updatedAt:number;progressDigest?:string;workloadDigest?:string;overdueDay?:string|null};
export type PriorReport={snapshot?:Snapshot[];newlyRegistered?:Snapshot[];changedTasks?:Snapshot[];newRounds?:string[];replanEvents?:ReplanEvent[];replanRounds?:string[]};
export type ReplanEvent={kind:'round_added'|'task_added'|'task_deleted'|'completed'|'progress_changed'|'workload_changed'|'overdue';unit:string;taskId:string;at:number;deadline?:string};
type RequestStatus='requested'|'running'|'no_safe_plan'|'cli_failed'|'failed'|'published';
type Request={id:string;observedAt:string;events:ReplanEvent[];baseVersion:string|null;status:RequestStatus;reason?:string;revision?:number;
 rounds:string[];eligibleTasks:number;capacityDays:number;placeable:number;cliStarted:boolean;phaseCounts?:Partial<Record<TutorPhase,number>>};
type MergeInput=Parameters<typeof mergeTutorSchedule>[0];
type ReplanInput=Pick<MergeInput,'current'|'previous'|'autoRevision'|'tasks'|'deletedTasks'|'binding'|'today'|'confirmedCapacities'|'observedAt'|'calendar'> & {wbs?:Map<string,TutorWbs>};
type Placement={task:number;days:string[]};
type CapacityReason='capacity'|'deadline-capacity'|'fragmentation';
type UnplacedReason=CapacityReason|'overdue'|'protected'|'other'|'placeable'|'retained'|'partial';
const digest=(value:unknown)=>createHash('sha256').update(canonical(value)).digest('hex');

export function replanSnapshot(task:PlanningTask,current:LearningSchedule|null,item:ScheduleItem|undefined,today:string,calendar=DEFAULT_CALENDAR){
 const planning=task.planning;
 const deadline=tutorDeadlines(task,current,item,calendar)[0];
 return {progressDigest:digest({status:task.status,history:task.history.filter(h=>!h.operationCheck),actuals:task.scheduleActuals,
  tutor:planning?.tutorProgress,measurement:planning?.questionMeasurement,progress:planning?.wbs?.progress,
  ranges:planning?.ranges?.filter(r=>r.done||r.graded||r.corrected||r.actualDay||r.actualSeconds)
   .map(({id,done,graded,corrected,actualDay,actualSeconds})=>({id,done,graded,corrected,actualDay,actualSeconds})),
 }),workloadDigest:digest(planning?.ranges?.map(({id,label,units,minutes})=>({id,label,units,minutes}))??[]),
 overdueDay:task.status!=='completed'&&deadline&&deadline<today?deadline:null};
}

export function detectReplan(snapshot:Snapshot[],prior:PriorReport|null,newlyRegistered:Snapshot[],newRounds:string[],observedAt=0){
 const old=new Map(prior?.snapshot?.map(r=>[r.taskId,r]));
 const added=new Set([...newlyRegistered,...(!prior?.replanEvents?prior?.newlyRegistered??[]:[])].map(r=>r.taskId));
 const changed=new Set(!prior?.replanEvents?prior?.changedTasks?.map(r=>r.taskId):[]);
 const rounds=new Set([...newRounds,...(!prior?.replanEvents?prior?.newRounds??[]:[])]);
 const events:ReplanEvent[]=[];
 const active=new Set(snapshot.map(row=>row.taskId));
 if(observedAt)for(const row of old.values())if(!active.has(row.taskId)){
  events.push({kind:'task_deleted',taskId:row.taskId,unit:row.unit,at:observedAt});
 }
 for(const row of [...snapshot].sort((a,b)=>a.createdAt-b.createdAt||a.taskId.localeCompare(b.taskId))){
  const before=old.get(row.taskId);
  const {taskId,unit}=row;
  if(added.has(taskId)){
   events.push({kind:'task_added',taskId,unit,at:row.createdAt});
   if(rounds.delete(unit))events.push({kind:'round_added',taskId,unit,at:row.createdAt});
  }else if((before&&before.status!==row.status||changed.has(taskId))&&row.status==='completed'){
   events.push({kind:'completed',taskId,unit,at:row.updatedAt});
  }else if(changed.has(taskId)||before&&(before.status!==row.status||
   (before.progressDigest===undefined?before.updatedAt!==row.updatedAt:before.progressDigest!==row.progressDigest))){
   events.push({kind:'progress_changed',taskId,unit,at:row.updatedAt});
  }
  if(!added.has(taskId)&&before?.workloadDigest!==undefined&&before.workloadDigest!==row.workloadDigest){
   events.push({kind:'workload_changed',taskId,unit,at:row.updatedAt});
  }
  if(row.overdueDay&&row.overdueDay!==before?.overdueDay){
   events.push({kind:'overdue',taskId,unit,at:Date.parse(row.overdueDay+'T15:00:00Z'),deadline:row.overdueDay});
  }
 }
 return events;
}

export async function trackedReplanRounds(stateDir:string,prior:PriorReport|null,events:ReplanEvent[]){
 const rounds=new Set(prior?.replanRounds??[]);
 if(!prior?.replanRounds){
  const folder=resolve(stateDir,'requests');
  const files=await readdir(folder).catch((error:NodeJS.ErrnoException)=>{
   if(error.code==='ENOENT')return [];
   throw error;
  });
  for(const file of files.filter(name=>/^[a-f0-9]{64}\.json$/.test(name))){
   const request=JSON.parse(await readFile(resolve(folder,file),'utf8')) as Partial<Request>;
   for(const event of request.events??[])rounds.add(event.unit);
  }
 }
 for(const event of events)rounds.add(event.unit);
 return [...rounds].sort();
}

async function requestTutor(executable:string,data:unknown,onStart:()=>void){
 const prompt='Plan the learner’s dated steps from the provided verified workflow and capacity. Use only the input JSON and do not use tools. '
  +'Priority: earliest current deadlines, then started tasks. Preserve step order and earliestDay. Do not use testDays. A retryDay requires review and check after that day. '
  +'available is minutes after protected bookings. seed respects WBS dates and split phases. For WBS tasks, do not move a step earlier than its corresponding seed day. '
  +'Assign all listed steps exactly once, in order, within each task deadline and daily capacity. A row with no ranges has no dates to assign. '
  +'Return an object with a placements array. Each entry is {"task":0,"days":["YYYY-MM-DD"]}, one day per range in given order. Include days:[] for a row without ranges.\n';
 const folder=await mkdtemp(resolve(tmpdir(),'tutor-response-'));
 const schema=resolve(folder,'schema.json'),reply=resolve(folder,'reply.json');
 try{
  await writeFile(schema,JSON.stringify({
   type:'object',additionalProperties:false,required:['placements'],
   properties:{placements:{type:'array',items:{
    type:'object',additionalProperties:false,required:['task','days'],
    properties:{task:{type:'integer'},days:{type:'array',items:{type:'string'}}},
   }}},
  }));
  await new Promise<void>((done,reject)=>{
   const child=execFile(executable,['--ask-for-approval','never','exec','--ephemeral','--ignore-user-config',
    '--sandbox','read-only','--skip-git-repo-check','--disable','shell_tool','--disable','plugins',
    '-c','web_search="disabled"','-c','mcp_servers={}','--output-schema',schema,'--output-last-message',reply,
    '--color','never','--json','-'],
    {cwd:folder,windowsHide:true,timeout:180000,maxBuffer:1024*1024},error=>{
     if(error)reject(Error('家庭教師CLIが終了またはタイムアウトしました。'));else done();
    });
   child.once('spawn',onStart);
   child.stdin?.on('error',()=>{});
   child.stdin?.end(prompt+JSON.stringify(data),'utf8');
  });
  try{return (JSON.parse(await readFile(reply,'utf8')) as {placements:unknown}).placements;}
  catch{throw Error('家庭教師の返答をJSONとして検証できません。');}
 }finally{
  await Promise.allSettled([rm(schema,{force:true}),rm(reply,{force:true})]);
  await rmdir(folder).catch(()=>{});
 }
}

type TutorDiagnostic={
 taskId:string;unit:string;reason:UnplacedReason;workload:ReturnType<typeof workloadEvidence>;
 deadline:string|null;recoveryDeadline:string|null;neededMinutes:number;availableMinutes:number;
 startDay?:string|null;deadlineReview?:string;neededRequiredMinutes?:number;neededConditionalMinutes?:number;
 remainingRequiredMinutes?:number;remainingConditionalMinutes?:number;
 remaining:TutorEstimate[];pendingReason?:CapacityReason;recoveryWaiting?:string;
 bookingConflict?:{days:{day:string;shortfall:number}[];reason:string};
};
type TutorOption={
 item:ScheduleItem;old?:ScheduleItem;deadline:string|null;retryDay:string|null;earliestDay:string;started:boolean;
 testDays:string[];
 phaseEstimates:TutorEstimate[];scope:string|null;steps:TutorEstimate[];kept:TutorStep[];
 wbs?:TutorWbs;
 row:TutorDiagnostic;
};

const minutesOf=(steps:readonly {minutes:number}[])=>steps.reduce((sum,step)=>sum+step.minutes,0);
const conditionalOf=(steps:readonly TutorEstimate[])=>minutesOf(steps.filter(step=>step.conditional));
function retainedPrefix(option:TutorOption,slots:TutorStep[]){
 const kept:TutorStep[]=[];
 let phaseIndex=-1;
 for(const slot of slots){
  if(option.phaseEstimates[phaseIndex]?.phase!==slot.phase){
   if(option.phaseEstimates[phaseIndex+1]?.phase!==slot.phase)break;
   phaseIndex++;
  }
  kept.push(slot);
 }
 return kept;
}
const scopeKey=(scope:string)=>scope.normalize('NFKC').toLowerCase().replace(/\s+/gu,'').replace(/[〜～~–—−]/gu,'-');

function durations(task:PlanningTask,phase:TutorPhase,count:number|null,workload:ReturnType<typeof workloadEvidence>){
 const {scope,time}=workload;
 const difficult=/(?:ADVANCE|発展|応用|アドバンス)/i.test([task.materialName,task.title].join(' '));
 const history=task.history.filter(h=>usableEstimateHistory(h)&&h.attemptType==='redo');
 const sampled=history.findLast(h=>h.units&&h.units>0);
 switch(phase){
  case 'exercise':return Math.min(1440,Math.max(1,Math.ceil(
   time?.kind==='registered'&&time.minutes?time.minutes:time?.firstSeconds?time.firstSeconds/60:scope?.units?scope.units*(difficult?3:2):difficult?20:15)));
  case 'grading':return Math.min(15,Math.max(3,Math.ceil((scope?.units??10)/3)));
  case 'correction':{
   if(count===null)return time?.redoSeconds?Math.min(30,Math.max(3,Math.ceil(time.redoSeconds/60))):difficult?10:6;
   const perQuestion=sampled?sampled.duration/60/sampled.units!:difficult?4:2;
   const reference=time?.redoSeconds&&scope?.units?time.redoSeconds/60*count/scope.units:0;
   return Math.min(90,Math.max(3,Math.ceil(reference?Math.max(reference,count*perQuestion):count*perQuestion)));
  }
  case 'review':return Math.min(15,Math.max(5,(count??1)*2));
  case 'check':return 4;
 }
}

function enrollWbs(input:ReplanInput,rounds:Set<string>){
 if(!input.current?.wbsItems)return [];
 const calendar=input.calendar??DEFAULT_CALENDAR,cycles=activeStudyCycles(calendar,input.today);
 const already=new Set(input.current.wbsItems.map(item=>item.taskId));
 const live=input.tasks.map(entry=>entry.task);
 return input.tasks.flatMap(({task,updatedAt}):ScheduleItem[]=>{
  if(task.status==='completed'||!rounds.has(task.unit)||already.has(task.id)||updatedAt>input.observedAt||!Object.hasOwn(SUBJECTS,task.subject))return [];
  const cycle=[cycles.current,cycles.next].find(row=>row?.unit===task.unit);
  // Opening the WBS registry must not backfill unrelated historical rounds.
  if(!cycle)return [];
  const base=oldItem(task),state=tutorWorkflow(task),calculation=isCalculationTask(task);
  const startDay=cycle.start&&cycle.start>input.today?cycle.start:input.today;
  const targetDay=cycle.end;
  const workload=workloadEvidence(task,base.ranges,live,input.current);
  const remaining=(calculation?[]:state.phases).map(phase=>({
   phase,minutes:durations(task,phase,state.count,workload),estimated:true,conditional:phase==='correction'&&state.count===null,
  }));
  return [{...oldItem({...task,planning:undefined}),materialId:base.materialId,tutor:{
   scope:workload.scope?.label.slice(0,200)??null,steps:[],...(remaining.length?{remaining}:{}),
   wbs:{priority:'P2',startDay,targetDay,hints:[],...(calculation?{calculation:true}:{})},
  }}];
 });
}

function placePhases(option:TutorOption,free:Record<string,number>){
 const wbs=option.wbs;
 const earliest=wbsEarliestDay(option.kept.at(-1)?.day??option.earliestDay,wbs?.startDay,option.deadline);
 const days=Object.keys(free).filter(day=>(!option.deadline||day<=option.deadline)&&day>=earliest&&!option.testDays.includes(day));
 const availableMinutes=days.reduce((sum,day)=>sum+Math.max(0,Math.floor(free[day])),0);
 const remaining=option.phaseEstimates.map(phase=>({...phase,minutes:phase.minutes-minutesOf(option.kept.filter(step=>step.phase===phase.phase))}));
 const neededMinutes=minutesOf(remaining);
 const steps:TutorEstimate[]=[],placement:string[]=[];
 let index=0;
 for(const phase of remaining){
  const booked=minutesOf(option.kept.filter(step=>step.phase===phase.phase));
  const parts=remainingWbsParts(phase.phase,phase.minutes+booked,booked,wbs);
  for(const {minutes:pending,hint,previousDay} of parts){
   let partMinutes=pending;
   const lastStep=steps.at(-1)?.phase===phase.phase?placement.at(-1):
    option.kept.findLast(step=>step.phase===phase.phase)?.day;
   const separate=lastStep&&previousDay&&hint&&previousDay<hint.day&&(!option.deadline||hint.day<=option.deadline);
   const earliestPart=wbsEarliestDay(separate?addDays(lastStep,1):earliest,hint?.day,option.deadline);
   while(partMinutes>0&&index<days.length&&steps.length+option.kept.length<30){
   const day=days[index];
   const allowed=day>=earliestPart&&!(option.retryDay&&(phase.phase==='review'||phase.phase==='check')&&day<=option.retryDay);
   const open=Math.floor(free[day]);
   // Keep short indivisible steps together; longer exercise and corrections can span sessions.
   if(!allowed||open<Math.min(partMinutes,phase.phase==='exercise'||phase.phase==='correction'?5:partMinutes)){
    index++;
    continue;
   }
   const minutes=Math.min(partMinutes,open);
   steps.push({...phase,minutes});
   placement.push(day);
   free[day]-=minutes;
   phase.minutes-=minutes;
   partMinutes-=minutes;
   }
   if(partMinutes>0)break;
  }
  if(phase.minutes>0)break;
 }
 return {steps,placement,remaining:remaining.filter(phase=>phase.minutes>0),availableMinutes,neededMinutes};
}

function planFor(option:TutorOption,days:string[]):TutorPlan{
 const {scope,kept,steps,row,wbs}=option;
 return {scope,steps:[...kept,...steps.map((step,index)=>({...step,day:days[index]}))],
  ...(row.remaining.length?{remaining:row.remaining}:{}),...(wbs?{wbs}:{})};
}

export function tutorInput(input:ReplanInput,rounds:string[]){
 const {current,tasks,today,confirmedCapacities}=input;
 const adopted=new Map(current?.items.map(i=>[i.taskId,i]));
 const target=new Set(rounds),live=tasks.map(entry=>entry.task);
 const enrollments=enrollWbs(input,target);
 const calendar=input.calendar??DEFAULT_CALENDAR;
 const {current:activeCycle,next:nextCycle}=activeStudyCycles(calendar,today);
 const occurrences=studyCycles(calendar);
 const calendarChanged=!!input.wbs&&!!current&&!!input.calendar&&canonical(current.calendar)!==canonical(input.calendar);
 const diagnostics:TutorDiagnostic[]=[];
 const candidates:TutorOption[]=[];
 const liveIds=new Set(live.map(task=>task.id));
 const booked=bookedScheduleMinutes(live,[...adopted.values()].filter(item=>liveIds.has(item.taskId)));
 // One year is the schedule format's capacity-key limit. The published plan still records only used dates.
 const limits=replanCapacities(today,current?.capacities??{},confirmedCapacities,input.wbs?14:366);
 for(const {task,updatedAt} of tasks){
  if(!target.has(task.unit))continue;
  const old=adopted.get(task.id);
  if(task.status==='completed'&&!old?.tutor?.steps.length&&!old?.tutor?.remaining?.length)continue;
  const item=old??oldItem(task),state=tutorWorkflow(task);
  const liveRanges=oldItem(task).ranges,oldRanges=old?.ranges??[];
  const registeredExtension=state.phases[0]==='exercise'&&addsRegisteredRanges(oldRanges,liveRanges);
  const workload=workloadEvidence(task,item.ranges.length&&!registeredExtension?item.ranges:liveRanges,live,current);
  const row:TutorDiagnostic={taskId:task.id,unit:task.unit,reason:'capacity',workload,deadline:null,recoveryDeadline:null,neededMinutes:0,availableMinutes:0,remaining:[]};
  diagnostics.push(row);
  if(task.isRunning||(task.currentDuration??0)>0){row.reason='protected';continue;}
  if(updatedAt>input.observedAt||!Object.hasOwn(SUBJECTS,task.subject)||item.materialId!==materialKey(task)){
   row.reason='other';continue;
  }
  const freshWbs=task.status==='completed'?undefined:input.wbs?.get(task.id);
  const priorWbs=task.status==='completed'?undefined:registeredWbs(task,current)?.tutor?.wbs??old?.tutor?.wbs;
  // A newer result invalidates old time estimates, but confirmed WBS dates can still guide the live phases.
  const wbs=freshWbs&&!freshWbs.hints.length&&priorWbs?.hints.length?
   {...freshWbs,hints:priorWbs.hints}:freshWbs??priorWbs;
  const phases=task.status==='completed'||wbs?.calculation?[]:state.phases;
  const legacy=task.planning?.wbs?.startDay||task.planning?.wbs?.endDay||task.planning?.endDay||item.endDay||item.stages?.length||
   item.ranges.some(range=>range.day)||task.planning?.ranges.some(range=>range.day)||task.planning?.questionPlan?.confirmed;
  if(phases[0]==='exercise'&&legacy&&!old?.tutor){row.reason='protected';continue;}
  const window=tutorStudyWindow(task,current,item,today,calendar,wbs);
  const cycle=window.membership.cycle;
  if(holdCyclePlanning(window.membership,wbs)||cycle&&activeCycle&&occurrences.filter(entry=>entry.unit===task.unit).length>1&&
     cycle.id!==activeCycle.id&&cycle.id!==nextCycle?.id&&cycle.end>=today){row.reason='protected';continue;}
  const {deadline,startDay,testDays}=window,recoveryDeadline=phases.length?window.recoveryDeadline:null;
  const phaseEstimates=phases.map(phase=>({
   phase,minutes:(phase==='correction'&&state.count!==null?0:minutesOf(freshWbs?.hints.filter(hint=>hint.phase===phase)??[]))||
    durations(task,phase,state.count,workload),estimated:true,
   conditional:phase==='correction'&&state.count===null,
  }));
  const scope=workload.scope?.label.slice(0,200)??null;
  if(!phases.length&&!wbs&&!old?.tutor?.steps.length&&!old?.tutor?.remaining?.length){row.reason='retained';continue;}
  const earliestDay=[today,startDay,state.deferredDay&&addDays(state.deferredDay,1)].filter((day):day is string=>!!day).sort().at(-1)!;
  const option:TutorOption={item,old,deadline,testDays,retryDay:state.retryDay,earliestDay,started:phases[0]!=='exercise',phaseEstimates,scope,steps:[],kept:[],row,wbs};
  const pendingBookings=old?visibleTutorSteps(task,old).filter(step=>step.day>=today):[];
  const valid=pendingBookings.filter(step=>step.day>=earliestDay&&
   (!deadline||step.day<=deadline)&&!testDays.includes(step.day));
  option.kept=retainedPrefix(option,valid);
  const scopeExtended=registeredExtension&&pendingBookings.every(step=>step.phase==='exercise');
  const scopeChanged=!scopeExtended&&(!!(old?.tutor?.scope&&scope&&scopeKey(old.tutor.scope)!==scopeKey(scope))||
   oldRanges.length>0&&liveRanges.length>0&&
   (oldRanges.length!==liveRanges.length||liveRanges.some(range=>!oldRanges.some(prior=>prior.id===range.id&&prior.units===range.units))));
  const fullDays=[...new Set(valid.map(step=>step.day))].flatMap(day=>{
   const limit=confirmedCapacities[day]??current?.capacities[day]??limits[day]??0;
   return booked[day]>limit?[{day,shortfall:booked[day]-limit}]:[];
  });
  if(pendingBookings.length&&(pendingBookings.length!==valid.length||scopeChanged||fullDays.length||option.kept.length!==valid.length)){
   Object.assign(row,{deadline,startDay,reason:'protected',remaining:phaseEstimates,
    neededMinutes:minutesOf(phaseEstimates),availableMinutes:0,
    bookingConflict:{days:fullDays,reason:pendingBookings.length!==valid.length?'既存の予約を保持。期限・イベント・延期日の競合を確認':
     scopeChanged?'学習範囲が変わったため、既存の予約と追加範囲を確認':
     fullDays.length?'既存の予約を保持。確定・採用済み学習枠が不足':'既存の予約前に必要な工程を実施できる日を確認'}});
   continue;
  }
  // A new estimate must not undo a future booking or split off work before a later phase already booked.
  const latestPinnedPhase=option.kept.at(-1)?.phase;
  const latestPinnedIndex=phaseEstimates.findIndex(phase=>phase.phase===latestPinnedPhase);
  for(const [index,phase] of phaseEstimates.entries()){
   if(index>latestPinnedIndex)break;
   const pinnedMinutes=minutesOf(option.kept.filter(step=>step.phase===phase.phase));
   const canSplit=phase.phase==='exercise'||phase.phase==='correction';
   phase.minutes=index===latestPinnedIndex&&canSplit?Math.max(pinnedMinutes,phase.minutes):pinnedMinutes;
  }
  const neededMinutes=minutesOf(phaseEstimates),neededConditionalMinutes=conditionalOf(phaseEstimates);
  Object.assign(row,{deadline,recoveryDeadline,startDay,deadlineReview:tutorDeadlineReview(task,current,item,calendar),
   neededMinutes,neededRequiredMinutes:neededMinutes-neededConditionalMinutes,neededConditionalMinutes,
   remainingRequiredMinutes:neededMinutes-neededConditionalMinutes,remainingConditionalMinutes:neededConditionalMinutes,remaining:phaseEstimates});
  if(recoveryDeadline){
   const remaining=phaseEstimates.map(phase=>({...phase,minutes:phase.minutes-minutesOf(option.kept.filter(step=>step.phase===phase.phase))}))
    .filter(phase=>phase.minutes>0);
   const remainingConditionalMinutes=conditionalOf(remaining);
   Object.assign(row,{reason:remaining.length?'overdue':'retained',remaining,
    remainingRequiredMinutes:minutesOf(remaining)-remainingConditionalMinutes,remainingConditionalMinutes,
    ...(remaining.length?{pendingReason:'capacity',recoveryWaiting:RECOVERY_WAITING}:{})});
   continue;
  }
  candidates.push(option);
 }
 candidates.sort((a,b)=>(a.deadline??'9999').localeCompare(b.deadline??'9999')||
  (a.wbs?.priority??'P4').localeCompare(b.wbs?.priority??'P4')||(a.wbs?.targetDay??'9999').localeCompare(b.wbs?.targetDay??'9999')||
  Number(b.started)-Number(a.started)||a.item.taskId.localeCompare(b.item.taskId));
 const free=Object.fromEntries(Object.entries(limits).map(([day,limit])=>[day,limit-(booked[day]??0)]));
 // Release only reservations that will be replaced, including an obsolete suffix.
 const liveById=new Map(live.map(task=>[task.id,task]));
 for(const {kept,old} of candidates)if(old){
  const retained=[...kept];
  for(const slot of visibleTutorSteps(liveById.get(old.taskId)!,old)){
   const index=retained.findIndex(step=>canonical(step)===canonical(slot));
   if(index>=0)retained.splice(index,1);
   else if(Object.hasOwn(free,slot.day))free[slot.day]+=slot.minutes;
  }
 }
 const pendingMinutes=candidates.reduce((sum,option)=>sum+Math.max(0,minutesOf(option.phaseEstimates)-minutesOf(option.kept)),0);
 let openMinutes=0;
 const baseCapacities=current?.capacities??{};
 let unusedDateKeys=366-Object.keys(baseCapacities).length;
 for(const day of Object.keys(free)){
  if(!Object.hasOwn(baseCapacities,day)&&unusedDateKeys--<=0){
   delete free[day];
   continue;
  }
  if(day>=addDays(today,14)&&openMinutes>=pendingMinutes)delete free[day];
  else openMinutes+=Math.max(0,free[day]);
 }
 const options:TutorOption[]=[],placements:Placement[]=[],selectedRounds=new Set<string>();
 const scopeRounds=new Set(current?.scope.map(group=>group.unit));
 let newItems=0;
 for(const option of candidates){
  const {item,old,row}=option;
  if((!old&&(current?.items.length??0)+newItems>=100)||scopeRounds.size>=20&&!scopeRounds.has(item.unit)||
     selectedRounds.size>=20&&!selectedRounds.has(item.unit)){
   row.reason='other';continue;
  }
  const {steps,placement,remaining,availableMinutes,neededMinutes}=placePhases(option,free);
  const remainingConditionalMinutes=conditionalOf(remaining);
  Object.assign(row,{remaining,availableMinutes,remainingRequiredMinutes:minutesOf(remaining)-remainingConditionalMinutes,remainingConditionalMinutes});
  if(remaining.length)row.pendingReason=availableMinutes>=neededMinutes?'fragmentation':option.deadline?'deadline-capacity':'capacity';
  row.reason=remaining.length?option.kept.length||steps.length?'partial':row.pendingReason!:'placeable';
  const next={...option,steps};
  if(canonical(old?.tutor)===canonical(planFor(next,placement))){
   if(!remaining.length)row.reason='retained';
   continue;
  }
  selectedRounds.add(item.unit);
  scopeRounds.add(item.unit);
  if(!old)newItems++;
  options.push(next);
  placements.push({task:placements.length,days:placement});
 }
 const lastDay=placements.flatMap(placement=>placement.days).sort().at(-1)??today;
 const capacities=Object.fromEntries(Object.entries(limits).filter(([day])=>day<=lastDay&&Object.hasOwn(free,day)));
 // Remove the replaced slots before validating the CLI's aggregate dates.
 const replacements=new Map(options.map(option=>[option.item.taskId,option.kept]));
 const retained=[...adopted.values()].filter(item=>liveIds.has(item.taskId))
  .map(item=>replacements.has(item.taskId)?{...item,tutor:{scope:null,steps:replacements.get(item.taskId)!}}:item);
 const reserved=bookedScheduleMinutes(live,retained);
 // A new tutor record copies previously saved task ranges, so those are already included above.
 const available=Object.fromEntries(Object.entries(capacities).map(([day,limit])=>[day,limit-(reserved[day]??0)]));
 const fingerprint=digest({version:10,rounds,base:current?[current.planId,current.revision]:null,calendar,
  candidates:candidates.map(({item,deadline,testDays,retryDay,earliestDay,phaseEstimates,scope,kept,wbs})=>({id:item.taskId,identity:[item.title,item.materialId],deadline,testDays,retryDay,earliestDay,phaseEstimates,scope,kept,wbs})),
  available,placements,enrollments});
 return {capacities,options,placements,diagnostics,fingerprint,calendarChanged,enrollments,eligibleTasks:candidates.length,
  capacityDays:Object.values(capacities).filter(minutes=>minutes>0).length,
  data:{today,available,seed:placements,tasks:options.map(({item,deadline,testDays,steps,retryDay,earliestDay,kept},task)=>({
   task,round:rounds.indexOf(item.unit),subject:item.subject,deadline,testDays,retryDay,earliestDay:kept.at(-1)?.day??earliestDay,
   ranges:steps.map(({phase,minutes,conditional})=>({phase,minutes,conditional})),
  }))}};
}

export function validateTutorPlan(input:ReplanInput,available:ReturnType<typeof tutorInput>,answer:unknown,planId:string,revision:number,now:number){
 const {options,capacities}=available,items:ScheduleItem[]=[],selected=new Set<number>();
 if(!Array.isArray(answer)||answer.length!==options.length)throw Error('全対象の家庭教師工程を照合できません。');
 const used:Record<string,number>={};
 for(const row of answer){
  if(!row||!Number.isInteger(row.task)||!options[row.task]||selected.has(row.task)||Object.keys(row).length!==2)throw Error('家庭教師の課題番号が不正です。');
  selected.add(row.task);
  const option=options[row.task],{item,deadline,steps,retryDay,kept}=option;
  const wbs=option.wbs;
  const wbsDays=wbs?.hints.length?available.placements[row.task].days:[];
  if(!Array.isArray(row.days)||row.days.length!==steps.length||row.days.some((day:unknown,index:number)=>
   typeof day!=='string'||!Object.hasOwn(capacities,day)||deadline&&day>deadline||option.testDays.includes(day)||day<(kept.at(-1)?.day??option.earliestDay)||index>0&&day<row.days[index-1]||
   wbsDays[index]&&day<wbsDays[index]||retryDay&&(steps[index].phase==='review'||steps[index].phase==='check')&&day<=retryDay)){
   throw Error('家庭教師の工程順・確定期限または学習枠と一致しません。');
  }
  for(const [index,step] of steps.entries())used[row.days[index]]=(used[row.days[index]]??0)+step.minutes;
  items.push({...item,tutor:planFor(option,row.days)});
 }
 if(!items.length&&!available.calendarChanged&&!available.enrollments.length)return null;
 if(Object.entries(used).some(([day,minutes])=>minutes>available.data.available[day]))throw Error('家庭教師の予定が学習枠を超えています。');
 const scope:LearningSchedule['scope']=items.length||available.enrollments.length?[]:structuredClone(input.current!.scope);
 for(const item of [...items,...available.enrollments]){
  const matching=scope.find(s=>s.unit===item.unit);
  if(!matching)scope.push({unit:item.unit,subjects:[item.subject],deadline:null});
  else if(!matching.subjects.includes(item.subject))matching.subjects.push(item.subject);
 }
 const undated=input.current?.wbsItems?items.filter(isWbsOnlyItem):[];
 const formalItems=items.filter(item=>!undated.includes(item));
 const wbsItems=[...new Map([...available.enrollments,...undated].map(item=>[item.taskId,item])).values()];
 const targetRounds=scope.map(s=>s.unit),baseVersion=input.current?input.current.planId+'--r'+input.current.revision:null;
 const candidate=parseSchedule(JSON.stringify({schemaVersion:'learning-schedule/1',planId,revision,baseVersion,
  generatedAt:new Date(now).toISOString(),accountBinding:input.binding,provisional:true,
  ...(input.wbs&&input.calendar?{calendar:input.calendar}:{}),
  notes:['家庭教師CLIが現在の演習・採点・解き直し・理解確認に合わせた予定を作成。時間は仮見積。'],
  gaps:['確定期限または空き枠に収まらない残工程は次回照合。'],
  scope,capacities:Object.fromEntries(Object.keys(used).map(day=>[day,capacities[day]])),
  items:formalItems,...(wbsItems.length?{wbsItems}:{}),
 }));
 const merged=mergeTutorSchedule({...input,candidate,source:{planId,revision,baseVersion,digest:digest(candidate)},now,targetRounds});
 if(!merged.plan&&!formalItems.length&&wbsItems.every(item=>input.current?.wbsItems?.some(saved=>canonical(saved)===canonical(item))))return null;
 if(!merged.plan||merged.changed.length!==formalItems.length||
  wbsItems.some(item=>!merged.plan!.wbsItems?.some(saved=>canonical(saved)===canonical(item))))
  throw Error('最新の記録との照合で家庭教師工程を適用できません。');
 return {candidate,targetRounds};
}

export async function handleReplan(options:{stateDir:string;root:string;executable?:string;events:ReplanEvent[];rounds:string[];input:ReplanInput;
 available:ReturnType<typeof tutorInput>;
 source?:{planId:string;revision:number};stillCurrent:()=>Promise<boolean>}){
 const {stateDir,root,executable,events,rounds,input,source,stillCurrent,available}=options;
 if(!rounds.length)return null;
 const id=digest({input:available.fingerprint,cli:executable??null}),folder=resolve(stateDir,'requests'),path=resolve(folder,id+'.json');
 await mkdir(folder,{recursive:true});
 const request:Request={id,observedAt:new Date(input.observedAt).toISOString(),events,
  baseVersion:input.current?input.current.planId+'--r'+input.current.revision:null,status:'requested',rounds,
  eligibleTasks:available.eligibleTasks,capacityDays:available.capacityDays,placeable:available.placements.length,cliStarted:false};
 try{await writeJsonAtomic(path,request,true);}
 catch(error){
  if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;
  const existing=JSON.parse(await readFile(path,'utf8')) as Request;
  return {id,status:existing.status,duplicate:true,...(existing.cliStarted?{cliStarted:true}:{})};
 }
 if(!request.placeable&&!available.calendarChanged&&!available.enrollments.length){
  request.status='no_safe_plan';
  request.reason=!request.eligibleTasks?'保護条件を満たす更新対象の学習工程がありません。':'空き枠・期限・工程順序を満たす新しい配置はありません。';
  await writeJsonAtomic(path,request);
  return {id,status:request.status};
 }
 let answer:unknown=[];
 if(request.placeable&&!executable&&!available.enrollments.length)return {id,status:request.status};
 if(request.placeable&&executable){
  request.status='running';
  await writeJsonAtomic(path,request);
  try{answer=await requestTutor(executable,available.data,()=>{request.cliStarted=true;});}
  catch(error){
   request.status='cli_failed';
   request.reason=error instanceof Error?error.message:'家庭教師CLIの実行に失敗しました。';
   await writeJsonAtomic(path,request);
   return {id,status:request.status,...(request.cliStarted?{cliStarted:true}:{})};
  }
 }
 try{
  const planId=source?.planId??input.previous?.source?.planId??input.current?.planId??'tutor-replan-v1';
  const revision=Math.max(source?.revision??0,input.previous?.source?.revision??0,input.current?.planId===planId?input.current.revision:0)+1;
  const now=Date.now();
  const candidateInput=request.placeable&&!executable?{...available,options:[]}:available;
  const plan=validateTutorPlan(input,candidateInput,answer,planId,revision,now);
  if(!plan){
   request.status='no_safe_plan';
   request.reason='採用済みの計画と一致するため更新を省略しました。';
   await writeJsonAtomic(path,request);
   return {id,status:request.status};
  }
  if(!await stillCurrent()){
   await unlink(path);
   return null;
  }
  const candidate='02_candidates/auto-replan-r'+revision+'-'+id.slice(0,16)+'.json';
  await mkdir(resolve(root,'02_candidates'),{recursive:true});
  const sha256=createHash('sha256').update(JSON.stringify(plan.candidate,null,2)+'\n').digest('hex');
  await writeJsonAtomic(resolve(root,candidate),plan.candidate,true);
  await publishReady(root,candidate,request.observedAt,plan.targetRounds,sha256);
  request.status='published';request.revision=revision;
  request.phaseCounts={};
  for(const item of plan.candidate.items)for(const step of item.tutor?.steps??[]){
   request.phaseCounts[step.phase]=(request.phaseCounts[step.phase]??0)+1;
  }
 }catch(error){
  if(quotaPause(error,0,Date.now())){
   await unlink(path);
   throw error;
  }
  request.status='failed';
  request.reason=error instanceof Error&&/[ぁ-龯]/.test(error.message)?error.message.slice(0,160):'家庭教師候補の作成または公開に失敗しました。';
 }
 await writeJsonAtomic(path,request);
 return {id,status:request.status,revision:request.revision,cliStarted:request.cliStarted,phaseCounts:request.phaseCounts};
}
