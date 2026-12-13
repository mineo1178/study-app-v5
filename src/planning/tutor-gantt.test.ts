import {expect,it} from 'vitest';
import {scheduleFixture,scheduleTask} from '../../tests/schedule-fixture';
import type {CalculationAttempt} from '../daily-calculation';
import {DEFAULT_CALENDAR} from './events';
import {ganttRows,taskCounts} from './gantt-grid';
import {displayItem,visibleTutorSteps} from './gantt-display';
import {emptyPlan,type PlanningTask} from './model';
import {oldItem} from './official-schedule';
import type {ScheduleItem} from './schedule';
import {projectTutorDates} from './tutor-dates';
import {ganttDayWork,ganttPlanSummary,tutorGantt} from './tutor-gantt';
import type {TutorPhase,TutorWbs} from './tutor-workflow';

const today='2026-11-30',deadline='2026-12-03',exam='2026-12-05';
const calendar={...DEFAULT_CALENDAR,deadlines:[],
 events:[{...DEFAULT_CALENDAR.events[0],day:exam,rounds:['第14回']}]};
const task=(id:string,changes:Partial<PlanningTask>={}):PlanningTask=>({...scheduleTask,id,unit:'第14回',history:[],
 planning:{...emptyPlan(),deadline},...changes});
const hint=(phase:TutorPhase,day:string,minutes=6):TutorWbs['hints'][number]=>({phase,day,minutes,instruction:'工程の範囲'});
const item=(row:PlanningTask,startDay:string,targetDay:string,hints:TutorWbs['hints'],calculation=false):ScheduleItem=>({
 ...oldItem(row),tutor:{scope:null,steps:[],wbs:{priority:'P1',startDay,targetDay,hints,...(calculation?{calculation:true}:{})}},
});
const project=(tasks:PlanningTask[],items:ScheduleItem[],confirmed:Record<string,number>={},attempts:CalculationAttempt[]=[])=>{
 const plan={...scheduleFixture(),scope:[],items,capacities:{},calendar};
 const projection=projectTutorDates(tasks,plan,today,confirmed,calendar);
 return tutorGantt(tasks,plan,today,projection,calendar,confirmed,attempts);
};

it('preserves a conflicting far WBS without labelling it recovery before the deadline',()=>{
 const row=task('far'),start='2027-01-20',end='2027-01-23';
 const wbs=item(row,start,end,[hint('exercise',start),hint('grading','2027-01-21'),
  hint('correction','2027-01-21'),hint('check',end),hint('review',end)]);
 const source=structuredClone({row,wbs});
 const timeline=project([row],[wbs]);
 const result=timeline.byTask.get(row.id)!;
 expect(result.window).toEqual({start,end});
 expect(result.deadline).toBe(deadline);
 expect(result).toMatchObject({reason:'日程不整合',recovery:false});
 expect(result.steps.map(step=>[step.day,step.phase,step.kind])).toEqual([
  [start,'exercise','wbs'],['2027-01-21','grading','wbs'],
  ['2027-01-21','correction','wbs'],[end,'check','wbs'],[end,'review','wbs'],
 ]);
 expect(result.steps[2].conditional).toBe(true);
 expect(result.steps.at(-1)?.conditional).toBe(true);
 expect(result.steps.some(step=>step.day==='2027-01-22')).toBe(false);
 expect(ganttPlanSummary(timeline,ganttDayWork(timeline,null))).toMatchObject({wbs:1,datedSteps:5,booked:0,missing:0});
 expect({row,wbs}).toEqual(source);
});

it('carries split unfinished work in order across confirmed zero and test dates, while retaining formal work',()=>{
 const shared=[hint('exercise','2026-11-29'),hint('exercise','2026-12-01'),
  hint('grading','2026-11-29'),hint('check',exam)];
 const split=task('split'),adopted=task('adopted'),finished=task('finished',{status:'completed'});
 const adoptedItem=item(adopted,today,deadline,[]);
 adoptedItem.tutor!.steps=[{phase:'exercise',minutes:10,day:today,conditional:false,estimated:true}];
 const result=project([split,adopted,finished],[item(split,'2026-11-29',exam,shared),
  adoptedItem,item(finished,today,deadline,shared)],{[today]:0,'2026-12-01':0});
 const steps=result.byTask.get(split.id)!.steps;
 expect(steps.filter(step=>step.phase==='exercise').map(step=>step.day)).toEqual(['2026-12-02','2026-12-03']);
 expect(steps.find(step=>step.phase==='grading')?.day).toBe('2026-12-03');
 expect(steps.find(step=>step.phase==='check')).toMatchObject({day:'2026-12-06',kind:'wbs'});
 expect(result.agenda.get(adopted.id)?.steps[0]).toMatchObject({day:today,phase:'exercise',minutes:10});
 expect(result.byTask.get(adopted.id)?.adopted).toEqual(result.agenda.get(adopted.id)?.steps);
 expect(result.byTask.has(finished.id)).toBe(false);
});

it('shows real assessment progress, daily calculation repeats, and a specific reason for unknown work',()=>{
 const at=Date.parse(today+'T08:00:00+09:00');
 const graded=task('graded',{status:'in_progress',planning:{...emptyPlan(),deadline,
  tutorProgress:{assessment:{at,count:1,questions:['1']}}}});
 const calculation=task('calc',{category:'計算'});
 const unknown=task('unknown');
 const attempt:CalculationAttempt={id:'a',taskId:calculation.id,dateKey:today,score:6,maxScore:7,elapsedSeconds:60,
  startedAt:at,finishedAt:at+60000,createdAt:at,attemptNo:1,attemptType:'first'};
 const result=project([graded,calculation,unknown],[
  item(graded,today,deadline,[hint('exercise',today),hint('grading',today),hint('correction','2026-12-01')]),
  item(calculation,today,'2026-12-01',[hint('exercise',today),hint('correction',today),
   hint('exercise','2026-12-01'),hint('correction','2026-12-01')],true),
 ],{},[attempt]);
 expect(result.byTask.get(graded.id)?.steps[0]).toMatchObject({phase:'correction',conditional:false});
 expect(result.byTask.get(graded.id)?.steps.some(step=>step.phase==='exercise'||step.phase==='grading')).toBe(false);
 expect(result.calculationActuals.get(calculation.id)).toMatchObject([{date:today,phase:'exercise',seconds:60}]);
 expect(result.byTask.get(calculation.id)?.steps.map(step=>[step.day,step.phase,step.conditional])).toEqual([
  [today,'correction',false],['2026-12-01','exercise',false],['2026-12-01','correction',true],
 ]);
 expect(result.byTask.get(unknown.id)).toMatchObject({window:null,reason:'演習の範囲または目安時間を確認'});
});

it('keeps the whole group as the completion denominator while hiding completed task rows',()=>{
 const tasks=[task('open'),task('done',{status:'completed'})];
 const rows=ganttRows(tasks,null,undefined,true);
 expect(rows.filter(row=>row.kind==='task').map(row=>row.task?.id)).toEqual(['open']);
 for(const row of rows.filter(row=>row.kind!=='task')){
  expect(taskCounts(row.tasks)).toMatchObject({total:2,completed:1});
 }
 expect(rows.some(row=>row.kind==='material')).toBe(true);
});

it('keeps saved daily redo attempts distinct from first attempts and suppresses the carried copy',()=>{
 const calc=task('calc',{category:'計算'}),at=Date.parse(today+'T08:00:00+09:00');
 const redo:CalculationAttempt={id:'redo',taskId:calc.id,dateKey:today,score:7,maxScore:7,elapsedSeconds:60,
  startedAt:at,finishedAt:at+60000,createdAt:at,attemptNo:2,attemptType:'redo'};
 const result=project([calc],[item(calc,'2026-11-29',today,[hint('exercise','2026-11-29'),hint('correction','2026-11-29')],true)],{},[redo]);
 expect(result.calculationActuals.get(calc.id)).toEqual([{date:today,phase:'correction',seconds:60,score:7}]);
 expect(result.byTask.get(calc.id)?.steps).toEqual([]);
});

it('uses only genuine dated work in the shared task and group index, even with a remote WBS on the same task',()=>{
 const at=Date.parse(today+'T08:00:00+09:00');
 const graded=task('graded',{status:'in_progress',planning:{...emptyPlan(),deadline,tutorProgress:{
  exerciseAt:at,assessment:{at,count:1,questions:['1']},
 }}});
 const row=item(graded,'2027-01-14','2027-01-17',[
  hint('exercise','2027-01-14'),hint('grading','2027-01-14'),
  hint('correction','2027-01-15'),hint('check','2027-01-17'),
 ]);
 row.tutor!.steps=[{phase:'correction',day:today,minutes:3,conditional:false,estimated:true}];
 const valid=task('split'),completed=task('completed',{status:'completed'});
 const split=item(valid,today,deadline,[]);
 split.tutor!.steps=[12,14].map(minutes=>({phase:'exercise',day:'2026-12-02',minutes,conditional:false,estimated:true}));
 const items=[row,split,item(completed,today,deadline,[hint('exercise',today)])];
 const plan={...scheduleFixture(),items,calendar};
 const all=[graded,valid,completed],gantt=project(all,items);
 const work=ganttDayWork(gantt,plan);
 expect(work.get(graded.id)?.get(today)).toMatchObject({formal:[{phase:'correction',minutes:3}],draft:[]});
 expect(work.get(graded.id)?.has('2027-01-15')).toBe(false);
 expect(work.get(graded.id)?.has('2027-01-16')).toBe(false);
 expect(work.get(graded.id)?.get('2027-01-17')?.draft).toMatchObject([{phase:'check'}]);
 expect(work.get(valid.id)?.get('2026-12-02')?.formal).toMatchObject([{minutes:12},{minutes:14}]);
 expect(work.has(completed.id)).toBe(false);
 const collapsed=ganttRows(all,plan,new Set([JSON.stringify(['unit','第14回'])]),true);
 const expanded=ganttRows(all,plan,undefined,true);
 const count=(rows:typeof collapsed)=>rows.flatMap(row=>row.tasks).reduce((n,t)=>n+(work.get(t.id)?.get(today)?.formal.length??0),0);
 expect(count(collapsed.filter(row=>row.kind==='unit'))).toBe(count(expanded.filter(row=>row.kind==='task')));
});

it('keeps unverified calculation references limited to first attempts and corrections',()=>{
 const calc=task('calc',{category:'計算',planning:emptyPlan()});
 const start='2026-12-08',end='2026-12-10';
 const saved=item(calc,start,end,[hint('exercise',start),hint('grading',start),hint('correction',end),hint('check',end)],true);
 const result=project([calc],[saved]);
 expect(result.membership.get(calc.id)?.verified).toBe(false);
 expect(result.byTask.get(calc.id)?.steps.map(step=>[step.day,step.phase])).toEqual([[start,'exercise'],[end,'correction']]);
});

it('uses independent WBS for guidance and strictly preserves the dated booking',()=>{
 const live=task('two-sources'),stable='2026-12-02',original=item(live,today,deadline,[hint('grading',deadline,8)]);
 original.tutor!.steps=[{phase:'exercise',day:stable,minutes:9,conditional:false,estimated:true}];
 const newWbs=item(live,stable,deadline,[{...hint('exercise',stable,14),instruction:'新しい演習範囲'}]);
 newWbs.tutor!.scope='新しい範囲';
 newWbs.tutor!.remaining=[{phase:'grading',minutes:5,conditional:false,estimated:true}];
 const plan={...scheduleFixture(),items:[original],wbsItems:[newWbs],calendar};
 const snapshot=structuredClone(plan);
 const merged=displayItem(live,plan);
 expect(merged.tutor).toMatchObject({steps:original.tutor!.steps,scope:'新しい範囲',remaining:newWbs.tutor!.remaining,wbs:newWbs.tutor!.wbs});
 expect(visibleTutorSteps(live,merged)).toEqual(original.tutor!.steps);
 const gantt=tutorGantt([live],plan,today,projectTutorDates([live],plan,today,{},calendar),calendar,{});
 expect(gantt.byTask.get(live.id)?.wbs).toEqual(newWbs.tutor!.wbs);
 expect(ganttDayWork(gantt,plan).get(live.id)?.get(stable)?.formal).toMatchObject([{phase:'exercise',minutes:9}]);
 expect(displayItem(live,{...plan,wbsItems:[{...newWbs,title:'旧課題'}]}).tutor).toEqual(original.tutor);
 expect(displayItem({...live,title:'別課題'},plan).tutor).toBeUndefined();
 expect(plan).toEqual(snapshot);
});
