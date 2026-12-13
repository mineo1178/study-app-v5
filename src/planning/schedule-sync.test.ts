import {describe,expect,it} from 'vitest';
import {scheduleFixture,scheduleTask} from '../../tests/schedule-fixture';
import {adoptedDay} from './schedule-layers';
import {mergeTutorSchedule} from './schedule-sync';
import type {SyncTask} from './schedule-sync';
import {AUTO_SCHEDULE_ID} from './schedule-sync-state';
import {emptyPlan} from './model';
import {prepareScheduleFile} from './import-file';
import {oldItem} from './official-schedule';
import {displayItem,bookedScheduleMinutes} from './gantt-display';
import {canonical,parseSchedule,scheduleMergeErrors} from './schedule';

const binding='a'.repeat(64),today='2026-11-12',now=Date.parse(today+'T04:00:00Z');
const live=(task=scheduleTask,updatedAt=now-2000,createdAt=now-3000):SyncTask=>({
 task:task.unit==='第11回'?{...task,planning:{...emptyPlan(),deadline:today,...task.planning}}:task,createdAt,updatedAt,
});

describe('independent tutor WBS',()=>{
 const record=(id:string,unit='第11回')=>{
  const task={...scheduleTask,id,unit};
  const wbs={...oldItem(task),tutor:{scope:null,steps:[],remaining:[
   {phase:'exercise' as const,minutes:12,estimated:true,conditional:false},
  ],wbs:{priority:'P1' as const,startDay:today,targetDay:today,hints:[]}}};
  return {task,wbs};
 };
 it('preserves protected formal work and counts WBS across another round independently of the 100 formal rows',()=>{
  const {input}=fixture(),current=scheduleFixture(),allocated={...current.items[0]};
  current.planId=AUTO_SCHEDULE_ID;
  const rows=Array.from({length:239},(_,i)=>record('task-'+i,i>=191?'第16回':'第11回'));
  current.items=[allocated,...rows.slice(0,99).map(r=>r.wbs)];
  const book=rows.map(r=>r.wbs);
  const oldVersion=current.planId+'--r'+current.revision;
  const scope=[...input.candidate.scope,{unit:'第16回',subjects:['math' as const],deadline:null}];
  const candidate=parseSchedule(JSON.stringify({...input.candidate,items:[],wbsItems:book,scope,baseVersion:oldVersion}));
  const args={...input,current,candidate,tasks:[...input.tasks,...rows.map(r=>live(r.task))],
   targetRounds:['第11回','第16回'],source:{...input.source,baseVersion:oldVersion}};
  const result=mergeTutorSchedule(args),next=result.plan!;
  expect(next.items).toEqual([allocated]);
  expect(next.wbsItems).toHaveLength(239);
  expect(result.detached).toHaveLength(99);
  expect(displayItem(rows.at(-1)!.task,next).tutor?.steps).toEqual([]);
  expect(bookedScheduleMinutes(args.tasks.map(x=>x.task),next.items)).toEqual(bookedScheduleMinutes(args.tasks.map(x=>x.task),current.items));
  expect(scheduleMergeErrors(next,args.tasks.map(x=>x.task),current,binding)).toEqual([]);
  const replay=mergeTutorSchedule({...args,current:next,previous:result.state});
  expect(replay.plan).toBeNull();
  expect(replay.state).toEqual(result.state);
  expect(canonical(parseSchedule(JSON.stringify(current)))).toBe(canonical(current));
 });
 it('keeps a running task in WBS without assigning it date slots or touching its progress',()=>{
  const {input}=fixture(),{task,wbs}=record('running');
  const result=mergeTutorSchedule({...input,tasks:[live({...task,isRunning:true})],
   candidate:{...input.candidate,items:[],wbsItems:[wbs]}});
  expect(result.plan?.items).toEqual([]);
  expect(result.plan?.wbsItems).toEqual([wbs]);
  expect(result.state.unplaced).toBe(1);
 });
 it('rejects an official range disguised as a WBS and a stale task snapshot',()=>{
  const {input}=fixture(),{task,wbs}=record('stale');
  const candidate={...input.candidate,items:[],wbsItems:[wbs]};
  expect(()=>parseSchedule(JSON.stringify({...candidate,wbsItems:[{...wbs,deadline:today}]}))).toThrow('WBS');
  expect(()=>mergeTutorSchedule({...input,candidate,tasks:[live(task,now)]})).toThrow('取得時点');
 });
 it('archives only the explicitly listed deleted legacy WBS during a complete first migration',()=>{
  const {input}=fixture(),current={...scheduleFixture(),planId:AUTO_SCHEDULE_ID};
  const removed=record('deleted'),replacement=record('registered');
  current.items.push(removed.wbs);
  const baseVersion=current.planId+'--r'+current.revision;
  const candidate=parseSchedule(JSON.stringify({...input.candidate,baseVersion,items:[],capacities:{},
   wbsItems:[record(scheduleTask.id).wbs,replacement.wbs],archiveDeletedWbs:[removed.task.id]}));
  const deletedTasks=new Map([[removed.task.id,removed.task]]);
  const args={...input,current,candidate,tasks:[live(),live(replacement.task)],
   source:{...input.source,baseVersion},deletedTasks};
  const result=mergeTutorSchedule(args);
  expect(result.archived).toEqual([removed.task.id]);
  expect(result.plan?.items).toEqual([current.items[0]]);
  expect(result.plan?.wbsItems?.map(row=>row.taskId)).toEqual([scheduleTask.id,replacement.task.id]);
  expect(result.plan?.archiveDeletedWbs).toBeUndefined();
  expect(mergeTutorSchedule({...args,previous:result.state,current:result.plan}).plan).toBeNull();
  expect(()=>mergeTutorSchedule({...args,deletedTasks:new Map()})).toThrow('削除を確認');
  expect(()=>mergeTutorSchedule({...args,tasks:[...args.tasks,live(record('another-active').task)]})).toThrow('全有効課題');
  const dated={...removed.wbs,endDay:today};
  expect(()=>mergeTutorSchedule({...args,current:{...current,items:[current.items[0],dated]}})).toThrow('削除を確認');
  const yesterday='2026-11-01';
  const future={...removed.wbs,tutor:{...removed.wbs.tutor!,steps:[{day:today,phase:'exercise' as const,minutes:2,estimated:true,conditional:false}]}};
  expect(()=>mergeTutorSchedule({...args,current:{...current,items:[current.items[0],future]}})).toThrow('削除を確認');
  const historical={...future,tutor:{...future.tutor,steps:[{...future.tutor.steps[0],day:yesterday}]}};
  expect(mergeTutorSchedule({...args,current:{...current,items:[current.items[0],historical]}}).plan?.items).toEqual([current.items[0]]);
 });
 it('reconciles a deleted WBS on replay, leaves other work in place and then makes no further plan',()=>{
  const {input}=fixture();
  const registered=record('live-registered');
  const incoming={...input.candidate,items:[],capacities:{},wbsItems:[registered.wbs]};
  const adopted=mergeTutorSchedule({...input,candidate:incoming,tasks:[live(),live(registered.task)]});
  expect(adopted.plan?.wbsItems).toEqual([registered.wbs]);
  const removal={...input,candidate:incoming,previous:adopted.state,current:adopted.plan,
   tasks:[live()],deletedTasks:new Map([[registered.task.id,registered.task]])};
  const updated=mergeTutorSchedule(removal);
  expect(updated.plan?.items).toEqual(adopted.plan?.items);
  expect(updated.plan?.wbsItems).toEqual([]);
  expect(mergeTutorSchedule({...removal,current:updated.plan,previous:updated.state}).plan).toBeNull();
 });
 it('releases a finished tutor phase in the capacity calculation while retaining its published date',()=>{
  const {task,wbs}=record('finished-exercise');
  const formal={...wbs,tutor:{...wbs.tutor,steps:[
   {day:today,phase:'exercise' as const,minutes:10,conditional:false,estimated:true},
   {day:today,phase:'grading' as const,minutes:3,conditional:false,estimated:true},
  ]}};
  const actual={...task,planning:{...emptyPlan(),tutorProgress:{exerciseAt:now-1000}}};
  expect(bookedScheduleMinutes([actual],[formal])).toEqual({[today]:3});
  expect(formal.tutor.steps).toHaveLength(2);
 });
});
function fixture(){
 const candidate=scheduleFixture();
 Object.assign(candidate,{accountBinding:binding,revision:9,baseVersion:null});
 candidate.items[0].deadline=today;
 candidate.scope[0].deadline=today;
 const add=(id:string,unit='第11回')=>{
  const item=structuredClone(candidate.items[0]);
  Object.assign(item,{taskId:id,materialId:'legacy-'+id,unit});
  item.ranges[0].id=id+'-range';
  candidate.items.push(item);
  return {...scheduleTask,id,unit};
 };
 const input={
  candidate,current:null,previous:null,source:{planId:candidate.planId,revision:9,digest:'b'.repeat(64),baseVersion:null},
  observedAt:now-1000,tasks:[live()],binding,today,now,targetRounds:['第11回'],autoRevision:0,confirmedCapacities:{},
 };
 return {input,add};
}

function capacityFixture(){
 const {input}=fixture(),candidate=input.candidate,current=scheduleFixture();
 const past='2026-11-11',other='2026-11-13';
 Object.assign(current,{planId:AUTO_SCHEDULE_ID,revision:5,accountBinding:binding,capacities:{[past]:60,[today]:55,[other]:50},confirmedCapacityDays:[past]});
 current.scope[0].deadline=today;
 const old=current.items[0],range=old.ranges[0];
 current.items=[
  {...old,taskId:'prior',materialId:'legacy-prior',ranges:[{...range,id:'prior-range',minutes:20}],dailyWork:{[today]:{units:1,minutes:20}}},
  {...old,taskId:'past',materialId:'legacy-past',endDay:past,ranges:[{...range,id:'past-range',day:past}],dailyWork:{[past]:{units:1,minutes:15}}},
 ];
 const manual=live({...scheduleTask,id:'manual',planning:{...emptyPlan(),ranges:[{
  id:'manual-range',label:'手動予定',day:today,minutes:9,units:1,done:false,graded:false,corrected:false,actualDay:null,actualSeconds:null,
 }]}});
 const history=live({...scheduleTask,id:'past',status:'completed',history:[{duration:900,graded:true,date:past}]});
 const next=candidate.items[0];
 next.ranges[0].minutes=10;
 next.dailyWork[today].minutes=10;
 const baseVersion=AUTO_SCHEDULE_ID+'--r5';
 Object.assign(candidate,{revision:12,baseVersion,capacities:{[past]:30,[today]:40}});
 const args={...input,current,candidate,autoRevision:5,tasks:[...input.tasks,live({...scheduleTask,id:'prior'}),manual,history],source:{...input.source,revision:12,baseVersion}};
 return {args,current,past,other,history};
}

describe('partial tutor schedule synchronization',()=>{
 it('keeps a new round unplaced and preserves previously adopted schedules and fixed goals',()=>{
  const {input}=fixture(),current=scheduleFixture(),old=current.items[0];
  Object.assign(current,{accountBinding:binding,revision:3});
  current.scope[0].deadline=today;
  const previous={...old,taskId:'prior',materialId:'legacy-prior',ranges:[{...old.ranges[0],id:'prior-range'}]};
  current.items=[previous];
  const newRound=live({...scheduleTask,id:'added-round',unit:'第14回'});
  const merged=mergeTutorSchedule({...input,current,
   candidate:{...input.candidate,baseVersion:'audit-plan--r3'},source:{...input.source,baseVersion:'audit-plan--r3'},
   tasks:[...input.tasks,newRound,live({...scheduleTask,id:'prior'})],
  });
  expect(merged.plan).toMatchObject({planId:AUTO_SCHEDULE_ID,revision:4,baseVersion:'audit-plan--r3'});
  expect(merged.plan?.items[0]).toEqual(previous);
  expect(merged.plan?.scope).not.toEqual(expect.arrayContaining([expect.objectContaining({unit:'第14回'})]));
  expect(merged.unplaced).toMatchObject([{taskId:'added-round',kind:'B',outcome:'unplaced'}]);
  expect(merged.minutes).toEqual({[today]:15});
  expect(merged.state).toMatchObject({status:'synced',unplaced:1});
  expect(adoptedDay(scheduleTask,merged.plan,today)).toBe(true);
 });

 it('holds completed, newly graded, and manually scheduled tasks independently',()=>{
  const {input,add}=fixture();
  const complete=live({...add('done'),status:'completed'});
  const newlyGraded=live({...add('graded'),history:[{duration:90,graded:true,endAt:now-500}]},now-500);
  const manual=live({...add('manual'),planning:{...emptyPlan(),endDay:'2026-11-13'}});
  const waiting=add('waiting');
  const sameTitle=live({...waiting,id:'other'});
  const merged=mergeTutorSchedule({...input,tasks:[...input.tasks,complete,newlyGraded,manual,sameTitle]});
  expect(merged.changed.map(i=>i.taskId)).toEqual(['normal']);
  expect(merged.state).toMatchObject({status:'partial',waiting:1,conflicts:3});
  expect(merged.classifications).toEqual(expect.arrayContaining([
   expect.objectContaining({taskId:'waiting',kind:'C',outcome:'waiting'}),
   expect.objectContaining({taskId:'other',kind:'B',outcome:'unplaced'}),
   expect.objectContaining({taskId:'done',kind:'D',reason:'完了済み課題'}),
   expect.objectContaining({taskId:'graded',kind:'D',reason:'計画作成後に課題・実績が更新された'}),
   expect.objectContaining({taskId:'manual',kind:'D',outcome:'held'}),
  ]));
  expect(newlyGraded.task.history[0].graded).toBe(true);
 });

 it('retries only a precisely matching registration and never applies the same slots twice',()=>{
  const {input,add}=fixture(),later=add('waiting');
  const first=mergeTutorSchedule(input);
  const repeat=mergeTutorSchedule({...input,current:first.plan,previous:first.state,autoRevision:1});
  expect(repeat.plan).toBeNull();
  expect(repeat.state).toEqual(first.state);
  const next=mergeTutorSchedule({...input,current:first.plan,previous:first.state,autoRevision:1,
   tasks:[...input.tasks,live(later,now-100,now-100)],
  });
  expect(next.plan?.revision).toBe(2);
  expect(next.plan?.items.map(i=>i.taskId)).toEqual(['normal','waiting']);
  expect(next.state).toMatchObject({status:'synced',waiting:0,appliedTaskIds:['normal','waiting']});
 });

 it('rejects stale or conflicting source metadata and impossible merged capacity',()=>{
  const {input}=fixture(),first=mergeTutorSchedule(input);
  expect(()=>mergeTutorSchedule({...input,binding:'f'.repeat(64)})).toThrow('アカウント');
  expect(()=>mergeTutorSchedule({...input,current:first.plan,previous:first.state,source:{...input.source,digest:'c'.repeat(64)}})).toThrow('同じrevision');
  expect(()=>mergeTutorSchedule({...input,current:first.plan,previous:first.state,
   source:{...input.source,revision:8},candidate:{...input.candidate,revision:8}})).toThrow('旧revision');
  expect(()=>mergeTutorSchedule({...input,current:first.plan})).toThrow('採用元revision');
  expect(()=>mergeTutorSchedule({...input,confirmedCapacities:{[today]:10}})).toThrow('学習枠');
 });

 it('uses and saves the newest effective capacity for existing, manual and new work',()=>{
  const {args,current,past,other}=capacityFixture();
  const result=mergeTutorSchedule(args);
  expect(result.plan?.capacities).toEqual({[past]:60,[today]:40,[other]:50});
  expect(result.plan?.confirmedCapacityDays).toEqual([past]);
  expect(result.plan?.items.slice(0,2)).toEqual(current.items);
  const next=args.candidate.items[0];
  next.ranges[0].minutes=12;
  next.dailyWork[today].minutes=12;
  expect(()=>mergeTutorSchedule(args)).toThrow('学習枠');
  const withConfirmed=mergeTutorSchedule({...args,confirmedCapacities:{[today]:45,[past]:15}});
  expect(withConfirmed.plan?.capacities).toEqual({[past]:60,[today]:45,[other]:50});
  expect(withConfirmed.plan?.confirmedCapacityDays).toEqual([past,today]);
  expect(()=>mergeTutorSchedule({...args,confirmedCapacities:{[today]:0}})).toThrow('学習枠');
 });

 it('creates one capacity-only revision while preserving the plan and rejects reducing capacity below existing work',()=>{
  const {args,current,past,other,history}=capacityFixture();
  args.candidate.items=[];
  const before=structuredClone(current);
  expect(()=>prepareScheduleFile(JSON.stringify(args.candidate),args.tasks.map(entry=>entry.task),current,binding)).toThrow('自動同期');
  const result=mergeTutorSchedule(args);
  expect(result.plan).toMatchObject({revision:6,items:before.items,scope:before.scope,capacities:{[past]:60,[today]:40,[other]:50}});
  expect(result.changed).toEqual([]);
  expect(result.minutes).toEqual({});
  expect(current).toEqual(before);
  expect(history.task.history).toEqual([{duration:900,graded:true,date:past}]);
  const replay=mergeTutorSchedule({...args,current:result.plan!,previous:result.state,autoRevision:6});
  expect(replay.plan).toBeNull();
  expect(replay.state).toEqual(result.state);
  expect(()=>mergeTutorSchedule({...args,confirmedCapacities:{[today]:0}})).toThrow('学習枠');
  const confirmedEmptyDay=mergeTutorSchedule({...args,candidate:{...args.candidate,capacities:{[other]:25}},confirmedCapacities:{[other]:0}});
  expect(confirmedEmptyDay.plan?.capacities[other]).toBe(0);
  expect(confirmedEmptyDay.plan?.confirmedCapacityDays).toEqual([past,other]);
 });
});
