import {expect,it} from 'vitest';
import {scheduleFixture,scheduleTask} from '../../tests/schedule-fixture';
import type {CalculationAttempt} from '../daily-calculation';
import {DEFAULT_CALENDAR} from './events';
import {ganttRows,taskCounts} from './gantt-grid';
import {emptyPlan,type PlanningTask} from './model';
import {oldItem} from './official-schedule';
import type {ScheduleItem} from './schedule';
import {projectTutorDates} from './tutor-dates';
import {ganttPlanSummary,tutorGantt} from './tutor-gantt';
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
 const {byTask}=project([row],[wbs]);
 const result=byTask.get(row.id)!;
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
 expect(ganttPlanSummary(byTask.values())).toMatchObject({wbs:1,datedSteps:5,booked:0,missing:0});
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
