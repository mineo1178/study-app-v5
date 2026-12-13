import {mkdir,mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect,it} from 'vitest';
import {emptyPlan} from '../src/planning/model';
import {DEFAULT_CALENDAR} from '../src/planning/events';
import {detectReplan,handleReplan,replanCapacities,replanSnapshot,trackedReplanRounds,tutorInput,validateTutorPlan} from '../scripts/schedule-sync/replan';
import {publishReady,readReady,writeJsonAtomic} from '../scripts/schedule-sync/manifest';
import {mergeTutorSchedule} from '../src/planning/schedule-sync';
import {oldItem} from '../src/planning/official-schedule';
import type {TutorStep} from '../src/planning/tutor-workflow';
import {scheduleFixture,scheduleTask} from './schedule-fixture';

const today='2026-11-12',now=Date.parse(today+'T04:00:00Z'),binding='a'.repeat(64);
const registered={...scheduleTask,id:'new-round-task',unit:'第14回',planning:{...emptyPlan(),deadline:today,ranges:[{
 id:'new-range',label:'確認済み範囲',minutes:20,units:5,day:'',done:false,graded:false,corrected:false,actualDay:null,actualSeconds:null,
}]}};
const row={taskId:registered.id,unit:registered.unit,status:registered.status,createdAt:now-10,updatedAt:now-10};
const events=detectReplan([row],{snapshot:[]},[row],[row.unit]);
const rounds=[registered.unit];

it('retains the December 8 and 10 bookings across new estimates and scope spelling',()=>{
 const today='2026-12-06',observedAt=Date.parse(today+'T09:00:00+09:00'),deadline='2026-12-10';
 const task={...scheduleTask,id:'round15-japanese',unit:'第15回',subject:'japanese',title:'文章問題 問 1〜4',
  planning:{...emptyPlan(),deadline}};
 const slots:TutorStep[]=[
  {phase:'exercise',day:'2026-12-08',minutes:16,conditional:false,estimated:true},
  {phase:'grading',day:'2026-12-08',minutes:5,conditional:false,estimated:true},
  {phase:'correction',day:deadline,minutes:6,conditional:true,estimated:true},
  {phase:'check',day:deadline,minutes:4,conditional:false,estimated:true},
 ];
 const old={...oldItem(task),tutor:{scope:'文章問題　問１～４',steps:slots}};
 const current={...scheduleFixture(),accountBinding:binding,items:[old],capacities:{'2026-12-08':25,[deadline]:40}};
 const entry={task,createdAt:observedAt-10,updatedAt:observedAt-10};
 const input={current,previous:null,autoRevision:0,binding,today,observedAt,confirmedCapacities:{},tasks:[entry]};
 const view=tutorInput(input,[task.unit]);
 expect(view.options[0]?.kept).toEqual(slots);
 expect(view.options[0]?.steps).toEqual([]);
 expect(view.diagnostics[0].remaining).toEqual([]);

 const graded={...task,status:'in_progress' as const,planning:{...task.planning,tutorProgress:{
  exerciseAt:observedAt-1000,assessment:{at:observedAt-500,count:2,questions:['1','3']},
 }}};
 const afterGrading=tutorInput({...input,tasks:[{...entry,task:graded}]},[task.unit]);
 expect(afterGrading.options[0]?.kept).toEqual([{...slots[2],conditional:false},slots[3]]);
 expect(afterGrading.options[0]?.steps).toEqual([]);
 const perfect={...graded,planning:{...graded.planning,tutorProgress:{...graded.planning.tutorProgress,
  assessment:{at:observedAt-500,count:0,questions:[]},
 }}};
 expect(tutorInput({...input,tasks:[{...entry,task:perfect}]},[task.unit]).options[0]?.kept).toEqual([slots[3]]);
 expect(tutorInput({...input,tasks:[{...entry,task:{...task,status:'completed'}}]},[task.unit])
  .options[0]?.kept).toEqual([]);

 const full=tutorInput({...input,confirmedCapacities:{'2026-12-08':10}},[task.unit]);
 expect(full.options).toEqual([]);
 expect(full.diagnostics[0].bookingConflict?.days).toEqual([{day:'2026-12-08',shortfall:11}]);
 const range={...registered.planning.ranges[0],id:'declared',label:task.title,units:4};
 const expanded={...task,planning:{...task.planning,ranges:[range,{...range,id:'extra',label:'追加範囲',units:2}]}};
 const withFormalRange={...current,items:[{...old,ranges:[{id:range.id,label:range.label,units:4,minutes:20,day:null}]}]};
 const changed=tutorInput({...input,current:withFormalRange,tasks:[{...entry,task:expanded}]},[task.unit]);
 expect(changed.options).toEqual([]);
 expect(changed.diagnostics[0].bookingConflict?.reason).toContain('追加範囲');
 const exerciseOnly={...withFormalRange,items:[{...withFormalRange.items[0],
  tutor:{...old.tutor,steps:[slots[0]]}}]};
 const extendedInput={...input,current:exerciseOnly,tasks:[{...entry,task:expanded}]};
 const extended=tutorInput(extendedInput,[task.unit]);
 expect(extended.options[0]?.kept).toEqual([slots[0]]);
 expect(extended.options[0]?.scope).toContain('追加範囲');
 expect(extended.diagnostics[0].workload.time?.minutes).toBe(40);
});

it('enrolls every new task in WBS without using zero-minute days or inventing scope',()=>{
 const current={...scheduleFixture(),accountBinding:binding,wbsItems:[]};
 const newTasks=Array.from({length:48},(_,i)=>({...scheduleTask,id:'round-16-'+i,unit:'第16回',isRunning:i===0}));
 const today='2026-12-06',now=Date.parse(today+'T09:00:00+09:00');
 const calendar={...DEFAULT_CALENDAR,events:['2026-12-04','2026-12-11','2026-12-18'].map((day,i)=>({
  ...DEFAULT_CALENDAR.events[0],kind:'lesson' as const,eventId:'lesson-'+day,day,confirmed:true,
  rounds:['第'+(15+i)+'回'],nextLessonFor:['第'+(14+i)+'回'],
 }))};
 const input={current,previous:null,autoRevision:0,binding,today,observedAt:now,confirmedCapacities:{[today]:0},
  tasks:[scheduleTask,...newTasks].map(task=>({task,createdAt:now-10,updatedAt:now-10})),calendar};
 const evaluation=tutorInput(input,[scheduleTask.unit,'第16回']);
 expect(evaluation.placements).toEqual([]);
 const {candidate,targetRounds}=validateTutorPlan(input,evaluation,[],current.planId,2,now)!;
 expect(candidate.items).toEqual([]);
 expect(candidate.wbsItems).toHaveLength(48);
 expect(candidate.wbsItems!.every(row=>row.tutor?.scope===null&&row.tutor.steps.length===0)).toBe(true);
 const args={...input,candidate,targetRounds,now,source:{planId:current.planId,revision:2,
  baseVersion:current.planId+'--r'+current.revision,digest:'b'.repeat(64)}};
 const next=mergeTutorSchedule(args);
 expect(next.plan?.items).toEqual(current.items);
 expect(next.plan?.wbsItems).toHaveLength(48);
 expect(tutorInput({...input,current:next.plan},['第16回']).enrollments).toEqual([]);
});

it('detects a new round and task, grading and correction changes, completion and the first overdue day',()=>{
 const task={...scheduleTask,planning:{...emptyPlan(),deadline:'2026-11-11'}};
 const first={...row,taskId:task.id,unit:task.unit,...replanSnapshot(task,null,undefined,'2026-11-11')};
 const graded={...task,history:[{duration:60,graded:true,score:0}]};
 const second={...first,updatedAt:now-5,...replanSnapshot(graded,null,undefined,today)};
 const changes=detectReplan([row,second],{snapshot:[first],replanEvents:[]},[row],[row.unit]);
 expect(changes.map(e=>e.kind)).toEqual(['task_added','round_added','progress_changed','overdue']);
 expect(detectReplan([row,second],{snapshot:[row,second],replanEvents:changes},[],[])).toEqual([]);
 const corrected={...graded,history:[...graded.history,{duration:30,attemptType:'redo'}]};
 const third={...second,updatedAt:now-2,...replanSnapshot(corrected,null,undefined,today)};
 expect(detectReplan([third],{snapshot:[second],replanEvents:[]},[],[]).map(e=>e.kind)).toEqual(['progress_changed']);
 expect(detectReplan([{...third,status:'completed',overdueDay:null}],{snapshot:[third],replanEvents:[]},[],[]).map(e=>e.kind)).toEqual(['completed']);
 expect(detectReplan([row],{snapshot:[row],newRounds:[row.unit],newlyRegistered:[row]},[],[])).toEqual(events);
 const afterDeletion=detectReplan([row],{snapshot:[row,first],replanEvents:[]},[],[],now);
 expect(afterDeletion).toEqual([{kind:'task_deleted',taskId:first.taskId,unit:first.unit,at:now}]);
 expect(detectReplan([row],{snapshot:[row],replanEvents:afterDeletion},[],[],now+1)).toEqual([]);
});

it('publishes dated stages for a new round and leaves synchronization to the next run',async()=>{
 const root=await mkdtemp(join(tmpdir(),'schedule-replan-'));
 try{
  const current=scheduleFixture();current.accountBinding=binding;
  const protectedTask={...registered,id:'manual',planning:{...registered.planning,endDay:today}};
  const input={current,previous:null,autoRevision:0,binding,today,confirmedCapacities:{[today]:40},observedAt:now,
   tasks:[scheduleTask,registered,protectedTask].map(task=>({task,createdAt:now-10,updatedAt:now-10}))};
  const available=tutorInput(input,rounds);
  expect(available.options.map(o=>o.item.taskId)).toEqual([registered.id]);
  expect(available.data.available[today]).toBe(25);
  expect(()=>validateTutorPlan(input,available,[{task:0,days:['2026-11-13']}],current.planId,2,now)).toThrow('確定期限');
  const tooSmall={...input,confirmedCapacities:{[today]:30}};
  expect(tutorInput(tooSmall,rounds).options[0].steps).toEqual([{phase:'exercise',minutes:15,conditional:false,estimated:true}]);
  const plan=validateTutorPlan(input,available,available.placements,current.planId,2,now)!;
  const candidate='02_candidates/verified.json';
  await mkdir(join(root,'02_candidates'));
  await writeJsonAtomic(join(root,candidate),plan.candidate);
  await expect(publishReady(root,candidate,new Date(now).toISOString(),plan.targetRounds,'b'.repeat(64))).rejects.toThrow('SHA-256');
  expect(await readReady(root)).toBeNull();
  await publishReady(root,candidate,new Date(now).toISOString(),plan.targetRounds);
  const ready=(await readReady(root))!;
  const adoption=mergeTutorSchedule({...input,...ready,now,targetRounds:ready.manifest.rounds});
  expect(adoption.plan?.items).toEqual([current.items[0],expect.objectContaining({taskId:registered.id,deadline:today,baseline:expect.objectContaining({id:'unset'})})]);
  expect(adoption.changed.map(i=>i.taskId)).toEqual([registered.id]);
 }finally{await rm(root,{recursive:true,force:true});}
});

it('persists a single request for the same difference when the CLI is unavailable',async()=>{
 const root=await mkdtemp(join(tmpdir(),'schedule-requests-'));
 try{
  const input={current:null,previous:null,autoRevision:0,tasks:[{task:registered,createdAt:now-10,updatedAt:now-10}],binding,today,confirmedCapacities:{},observedAt:now};
  const options={stateDir:root,root,events,rounds,input,available:tutorInput(input,rounds),stillCurrent:async()=>true};
  const first=await handleReplan(options);
  expect(await handleReplan({...options,input:{...input,observedAt:now+10}})).toEqual({...first,duplicate:true});
  const requests=await readdir(join(root,'requests'));
  expect(requests).toHaveLength(1);
  expect(JSON.parse(await readFile(join(root,'requests',requests[0]),'utf8'))).toMatchObject({events,status:'requested'});
  expect(await readReady(root)).toBeNull();
 }finally{await rm(root,{recursive:true,force:true});}
});

it('fills seven JST dates with weekday defaults and preserves confirmed zero and an already adopted capacity',()=>{
 expect(replanCapacities(today,{'2026-11-11':75,'2026-11-17':42},{'2026-11-13':0})).toEqual({
  '2026-11-12':40,'2026-11-13':0,'2026-11-14':30,'2026-11-15':20,'2026-11-16':10,'2026-11-17':42,'2026-11-18':10,
 });
});

it('uses a future provisional slot and keeps all dates and capacities outside the candidate intact',()=>{
 const current=scheduleFixture();current.accountBinding=binding;
 current.capacities['2026-11-11']=75;
 const task={...registered,planning:{...registered.planning,deadline:'2026-11-14'}};
 const input={current,previous:null,autoRevision:0,binding,today,observedAt:now,confirmedCapacities:{[today]:0},
  tasks:[scheduleTask,task].map(task=>({task,createdAt:now-10,updatedAt:now-10}))};
 const evaluation=tutorInput(input,rounds);
 expect(evaluation.placements).toEqual([{task:0,days:['2026-11-13','2026-11-14','2026-11-14','2026-11-14','2026-11-14']}]);
 const validated=validateTutorPlan(input,evaluation,evaluation.placements,current.planId,2,now)!;
 expect(validated.candidate.capacities).toEqual({'2026-11-13':15,'2026-11-14':30});
 const applied=mergeTutorSchedule({...input,candidate:validated.candidate,targetRounds:validated.targetRounds,now,
  source:{planId:current.planId,revision:2,baseVersion:current.planId+'--r1',digest:'a'.repeat(64)}});
 expect(applied.plan?.capacities).toEqual({...current.capacities,'2026-11-13':15,'2026-11-14':30});
 expect(applied.plan?.items[0]).toEqual(current.items[0]);
 expect(tutorInput({...input,current:{...current,revision:2}},rounds).fingerprint).not.toBe(evaluation.fingerprint);
 expect(tutorInput({...input,tasks:[input.tasks[0],{...input.tasks[1],task:{...task,planning:{...task.planning,deadline:today}}}]},rounds).fingerprint).not.toBe(evaluation.fingerprint);
 expect(tutorInput({...input,tasks:[input.tasks[0],{...input.tasks[1],task:{...task,planning:emptyPlan()}}]},rounds).fingerprint).not.toBe(evaluation.fingerprint);
});

it('holds unknown cycles, overdue work, and live timers',()=>{
 const missing={...registered,id:'missing',planning:emptyPlan()};
 const overdue={...registered,id:'overdue',planning:{...registered.planning,deadline:'2026-11-11',
  ranges:registered.planning.ranges.map(range=>({...range,id:'overdue-range'}))}};
 const protectedTask={...registered,id:'protected',isRunning:true};
 const other={...registered,id:'other',subject:'unknown'};
 const tasks=[registered,missing,overdue,protectedTask,other].map(task=>({task,createdAt:now-10,updatedAt:now-10}));
 const evaluation=tutorInput({current:null,previous:null,autoRevision:0,tasks,binding,today,observedAt:now,confirmedCapacities:{[today]:0}},rounds);
 expect(Object.fromEntries(evaluation.diagnostics.map(({taskId,reason})=>[taskId,reason]))).toEqual({
  [registered.id]:'deadline-capacity',missing:'protected',overdue:'overdue',protected:'protected',other:'other',
 });
 expect(evaluation.eligibleTasks).toBe(1);
 expect(evaluation.options.map(option=>option.item.taskId)).toEqual([registered.id]);
 const plan=validateTutorPlan({current:null,previous:null,autoRevision:0,tasks,binding,today,observedAt:now,confirmedCapacities:{[today]:0}},
  evaluation,evaluation.placements,'tutor-sync-v1',1,now)!;
 expect(plan.candidate.items.some(item=>item.taskId===overdue.id)).toBe(false);
 expect(evaluation.diagnostics.find(row=>row.taskId===overdue.id)).toMatchObject({recoveryDeadline:'2026-11-11'});
});

it('keeps a split exercise and every later phase through adoption and fills only the remainder when capacity increases',()=>{
 const input={current:null,previous:null,autoRevision:0,binding,today,observedAt:now,confirmedCapacities:{[today]:15},
  tasks:[{task:registered,createdAt:now-10,updatedAt:now-10}]};
 const evaluation=tutorInput(input,rounds);
 expect(evaluation.diagnostics[0]).toMatchObject({reason:'partial',pendingReason:'deadline-capacity',neededMinutes:33,
  availableMinutes:15,remaining:[{phase:'exercise',minutes:5},{phase:'grading',minutes:3},
   {phase:'correction',minutes:6,conditional:true},{phase:'check',minutes:4}]});
 const candidate=validateTutorPlan(input,evaluation,evaluation.placements,'tutor-sync-v1',1,now)!;
 const adopted=mergeTutorSchedule({...input,...candidate,now,
  source:{planId:'tutor-sync-v1',revision:1,baseVersion:null,digest:'a'.repeat(64)}});
 const saved=adopted.plan!.items[0].tutor!;
 expect(saved.remaining).toEqual(evaluation.diagnostics[0].remaining);
 const resumed={...input,current:adopted.plan,previous:adopted.state,autoRevision:adopted.plan!.revision};
 expect(tutorInput(resumed,rounds).options).toEqual([]);
 const expanded={...resumed,confirmedCapacities:{[today]:33}};
 const next=tutorInput(expanded,rounds);
 expect(next.options[0].kept).toEqual(saved.steps);
 const final=validateTutorPlan(expanded,next,next.placements,'tutor-sync-v1',2,now)!;
 expect(final.candidate.items[0].tutor?.steps.map(step=>step.minutes)).toEqual([15,5,3,6,4]);
 expect(final.candidate.items[0].tutor?.remaining).toBeUndefined();
});

it('preserves future exercise and grading reservations when their estimates change',()=>{
 const planned={...registered,planning:{...registered.planning,deadline:'2026-11-14'}};
 const input={current:null,previous:null,autoRevision:0,binding,today,observedAt:now,
  confirmedCapacities:{[today]:10,'2026-11-13':15,'2026-11-14':30},
  tasks:[{task:planned,createdAt:now-10,updatedAt:now-10}]};
 const first=tutorInput(input,rounds);
 const original=validateTutorPlan(input,first,first.placements,'tutor-sync-v1',1,now)!;
 const plan=mergeTutorSchedule({...input,...original,now,
  source:{planId:'tutor-sync-v1',revision:1,baseVersion:null,digest:'a'.repeat(64)}}).plan!;
 const item=plan.items[0],oldTutor=item.tutor!;
 const saved=oldTutor.steps.filter(step=>step.phase==='exercise'||step.phase==='grading').map(step=>
  ({...step,minutes:step.phase==='exercise'?6:4}));
 const current={...plan,items:[{...item,tutor:{...oldTutor,steps:saved}}]};
 const next=tutorInput({...input,current},rounds);
 expect(next.options[0].kept).toEqual(saved);
 const candidate=validateTutorPlan({...input,current},next,next.placements,'tutor-sync-v1',2,now)!;
 expect(candidate.candidate.items[0].tutor?.steps.slice(0,saved.length)).toEqual(saved);
 expect([...new Set(candidate.candidate.items[0].tutor?.steps.slice(saved.length).map(step=>step.phase))]).toEqual(['correction','check']);
});

it('requires dedicated recovery time even after the upcoming test',()=>{
 const recovery={...registered,planning:{...registered.planning,deadline:'2026-11-11'}};
 const calendar={...DEFAULT_CALENDAR,events:[{...DEFAULT_CALENDAR.events[0],day:'2026-11-13',rounds}]};
 const input={current:null,previous:null,autoRevision:0,binding,today,observedAt:now,calendar,confirmedCapacities:{[today]:0},
  tasks:[{task:recovery,createdAt:now-10,updatedAt:now-10}]};
 const open=tutorInput(input,rounds);
 expect(open.options).toEqual([]);
 expect(open.diagnostics[0]).toMatchObject({reason:'overdue',recoveryDeadline:'2026-11-11'});
 const limited=tutorInput({...input,calendar:{...calendar,deadlines:[{
  ...DEFAULT_CALENDAR.deadlines[0],unit:registered.unit,day:today,
 }]}},rounds);
 expect(limited.placements).toEqual([]);
 expect(limited.diagnostics[0]).toMatchObject({reason:'overdue',recoveryDeadline:'2026-11-11'});
});

it('distinguishes indivisible phases from a shortage of minutes before a confirmed deadline',()=>{
 const task={...registered,planning:{...registered.planning,deadline:'2026-11-13',
  ranges:registered.planning.ranges.map(range=>({...range,minutes:2}))}};
 const evaluation=tutorInput({current:null,previous:null,autoRevision:0,binding,today,observedAt:now,
  confirmedCapacities:{[today]:6,'2026-11-13':9},tasks:[{task,createdAt:now-10,updatedAt:now-10}]},rounds);
 expect(evaluation.diagnostics[0]).toMatchObject({reason:'partial',pendingReason:'fragmentation',neededMinutes:15,
  availableMinutes:15,remaining:[{phase:'check',minutes:4}]});
});

it('keeps all 38 unplaced tasks with their original deadlines and waits for recovery time',()=>{
 const tasks=Array.from({length:38},(_,index)=>({
  task:{...registered,id:'pending-'+index,planning:{...registered.planning,ranges:[]}},
  createdAt:now-10,updatedAt:now-10,
 }));
 const input={current:null,previous:null,autoRevision:0,binding,today,observedAt:now,confirmedCapacities:{[today]:0},tasks};
 const evaluation=tutorInput(input,rounds);
 const candidate=validateTutorPlan(input,evaluation,evaluation.placements,'tutor-sync-v1',1,now)!;
 const merged=mergeTutorSchedule({...input,...candidate,now,
  source:{planId:'tutor-sync-v1',revision:1,baseVersion:null,digest:'a'.repeat(64)}});
 expect(merged.plan?.items).toHaveLength(38);
 expect(merged.plan?.items.every(item=>item.deadline===today&&item.tutor?.steps.length===0&&item.tutor.remaining?.length===4)).toBe(true);
 const nextDay='2026-11-13';
 const resumed=tutorInput({...input,current:merged.plan,previous:merged.state,today:nextDay},rounds);
 expect(resumed.options).toHaveLength(0);
 expect(resumed.placements).toHaveLength(0);
 expect(resumed.diagnostics).toHaveLength(38);
 expect(resumed.diagnostics.every(row=>row.recoveryDeadline===today)).toBe(true);
});

it('puts an explicitly deferred exercise back in the plan without crediting completion',()=>{
 const task={...registered,planning:{...emptyPlan(),deadline:'2026-11-14',tutorProgress:{deferredAt:now-20}}};
 const input={current:null,previous:null,autoRevision:0,binding,today,observedAt:now,
  confirmedCapacities:{[today]:90},tasks:[{task,createdAt:now-30,updatedAt:now-10}]};
 const evaluation=tutorInput(input,rounds);
 expect(evaluation.options[0].phaseEstimates[0].phase).toBe('exercise');
 expect(evaluation.placements[0].days.every(day=>day>today)).toBe(true);
 expect(evaluation.placements[0].days.length).toBeGreaterThan(0);
});

it('reevaluates pending rounds after useful changes and records CLI failure separately',async()=>{
 const root=await mkdtemp(join(tmpdir(),'schedule-reconsider-'));
 try{
  const initial={current:null,previous:null,autoRevision:0,tasks:[{task:registered,createdAt:now-10,updatedAt:now-10}],
   binding,today,confirmedCapacities:{[today]:0},observedAt:now};
  const run=(input:typeof initial,changes=events,executable?:string)=>handleReplan({stateDir:root,root,events:changes,rounds,input,
   available:tutorInput(input,rounds),executable,stillCurrent:async()=>true});
  const pending=await run(initial);
  expect(pending?.status).toBe('requested');
  expect(await trackedReplanRounds(root,null,[])).toEqual(rounds);
  expect(await run({...initial,observedAt:now+10},[])).toEqual({...pending,duplicate:true});
  const withCapacity={...initial,confirmedCapacities:{[today]:20}};
  const dispatch=await run(withCapacity,[],join(root,'nonexistent-tutor.exe'));
  expect(dispatch?.status).toBe('cli_failed');
  expect(dispatch?.id).not.toBe(pending?.id);
  expect(await run(withCapacity,[],join(root,'nonexistent-tutor.exe'))).toEqual({...dispatch,duplicate:true});
  expect(JSON.parse(await readFile(join(root,'requests',dispatch!.id+'.json'),'utf8'))).toMatchObject({cliStarted:false,placeable:1});
  expect(await readReady(root)).toBeNull();
 }finally{await rm(root,{recursive:true,force:true});}
});
