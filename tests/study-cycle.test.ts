import {expect,it} from 'vitest';
import {tutorInput} from '../scripts/schedule-sync/replan';
import {scheduleFixture,scheduleTask} from './schedule-fixture';
import {activeStudyCycles,DEFAULT_CALENDAR,parseEventCalendar,studyCycles,type StudyEvent} from '../src/planning/events';
import {ganttRows} from '../src/planning/gantt-grid';
import {emptyPlan,type PlanningTask} from '../src/planning/model';
import {oldItem} from '../src/planning/official-schedule';
import {todayStudyChoices} from '../src/planning/study-pacemaker';
import {taskStudyCycle} from '../src/planning/study-cycle';
import {projectTutorDates} from '../src/planning/tutor-dates';
import {tutorGantt} from '../src/planning/tutor-gantt';
import {tutorStudyWindow} from '../src/planning/schedule-sync';
const today='2026-12-01';
const event=(eventId:string,day:string,unit:string,kind:StudyEvent['kind'],previous?:string):StudyEvent=>({
 ...DEFAULT_CALENDAR.events[0],eventId,day,rounds:[unit],kind,...(previous?{nextLessonFor:[previous]}:{}),
});
const calendar={...DEFAULT_CALENDAR,deadlines:[],events:[
 event('spring-start','2026-05-29','第14回','lesson','第13回'),
 event('spring-test','2026-06-06','第14回','karite'),
 event('autumn-start','2026-11-27','第14回','lesson','第13回'),
 event('friday-next','2026-12-04','第15回','lesson','第14回'),
 event('autumn-test','2026-12-05','第14回','karite'),
 {...event('placement','2026-12-13','第15回','placement'),rounds:['第14回','第15回']},
]};
const task=(id:string,unit='第14回',deadline=''):PlanningTask=>({...scheduleTask,id,unit,planning:{...emptyPlan(),deadline}});
const item=(task:PlanningTask,day:string,endDay:string)=>{
 const steps=[{day,phase:'exercise' as const,minutes:10,conditional:false,estimated:true}];
 return {...oldItem(task),tutor:{scope:null,steps:[],wbs:{priority:'P1' as const,startDay:day,targetDay:endDay,
  hints:steps.map(step=>({...step,instruction:'演習'}))}}};
};
const old=task('old','第14回','2026-06-04'),live=task('live'),unknown=task('unknown'),next=task('next','第15回');
const tasks=[old,live,unknown,next];
const items=[item(old,'2026-06-01','2026-06-04'),item(live,today,'2026-12-03'),
 item(unknown,'2027-01-14','2027-01-17'),item(next,'2026-12-04','2026-12-10')];
const plan={...scheduleFixture(),scope:[],items,calendar,capacities:{[today]:60,'2026-12-04':60}};
it('distinguishes a repeated round and switches to the confirmed Friday study cycle',()=>{
 expect(studyCycles(calendar).filter(c=>c.unit==='第14回').map(c=>[c.start,c.end,c.test?.eventId])).toEqual([
  ['2026-05-29','2026-06-04','spring-test'],['2026-11-27','2026-12-03','autumn-test'],
 ]);
 expect(activeStudyCycles(calendar,today)).toMatchObject({current:{unit:'第14回',start:'2026-11-27',end:'2026-12-03'},
  next:{unit:'第15回',start:'2026-12-04',end:'2026-12-10'}});
 expect(activeStudyCycles(calendar,'2026-12-04').current?.unit).toBe('第15回');
 expect(taskStudyCycle(old,items[0],calendar).cycle?.test?.eventId).toBe('spring-test');
 expect(taskStudyCycle(live,items[1],calendar).cycle?.test?.eventId).toBe('autumn-test');
 expect(taskStudyCycle(unknown,items[2],calendar)).toMatchObject({cycle:null,verified:false});
 expect(parseEventCalendar(JSON.stringify({...calendar,deadlines:['2026-06-04','2026-12-03'].map(day=>({
  ...DEFAULT_CALENDAR.deadlines[0],unit:'第14回',day
 }))})).deadlines).toHaveLength(2);
});
it('keeps the original 2027 WBS as unverified and protects normal capacity from past tasks',()=>{
 const source=structuredClone({tasks,plan});
 const projection=projectTutorDates(tasks,plan,today,{[today]:45},calendar);
 const g=tutorGantt(tasks,plan,today,projection,calendar,{[today]:45});
 expect(g.byTask.get(unknown.id)).toMatchObject({window:{start:'2027-01-14',end:'2027-01-17'},
  deadline:null,reason:'所属時期未確認',recovery:false});
 expect(g.byTask.get(old.id)?.recovery).toBe(true);
 expect(g.byTask.get(next.id)?.steps.every(step=>step.day>today&&step.kind!=='recovery')).toBe(true);
 expect(projection.base.some(step=>step.taskId===old.id||step.taskId===unknown.id)).toBe(false);
 expect(todayStudyChoices(tasks,plan,today,g).recommendations.some(entry=>entry.task.id===unknown.id)).toBe(false);
 const rows=ganttRows(tasks,plan,undefined,true,['第14回','第15回']);
 expect(rows.filter(row=>row.kind==='unit').map(row=>[row.label,row.tasks.map(task=>task.id)])).toEqual([
  ['第14回',['old','live','unknown']],['第15回',['next']],
 ]);
 expect({tasks,plan}).toEqual(source);
});
it('feeds Windows only the appropriate task IDs and uses a stable fingerprint',()=>{
 const date=Date.parse(today+'T08:00:00+09:00');
 const input={current:plan,previous:null,autoRevision:1,today,binding:'a'.repeat(64),observedAt:date,calendar,
  tasks:tasks.map(task=>({task,createdAt:date-10,updatedAt:date-10})),confirmedCapacities:{[today]:60,'2026-12-04':60}};
 const original=structuredClone(input);
 const result=tutorInput(input,['第14回','第15回']);
 expect(result.options.map(option=>option.item.taskId).sort()).toEqual(['live','next']);
 expect(result.diagnostics.find(row=>row.taskId===unknown.id)?.reason).toBe('protected');
 expect(result.diagnostics.find(row=>row.taskId===old.id)).toMatchObject({reason:'overdue',recoveryDeadline:'2026-06-04'});
 expect(tutorStudyWindow(next,plan,items[3],today,calendar)).toMatchObject({startDay:'2026-12-04',deadline:'2026-12-10'});
 expect(tutorInput(input,['第14回','第15回']).fingerprint).toBe(result.fingerprint);
 expect(input).toEqual(original);
});
