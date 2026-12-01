import {expect,it} from 'vitest';
import {projectTutorDates} from './tutor-dates';
import {DEFAULT_CALENDAR,type EventCalendar} from './events';
import {emptyPlan,type PlanningTask} from './model';
import {oldItem} from './official-schedule';
import {scheduleFixture,scheduleTask} from '../../tests/schedule-fixture';
import type {TutorEstimate,TutorStep,TutorWbs} from './tutor-workflow';

const today='2026-11-29',last='2026-12-03',next='2026-12-04',exam='2026-12-05';
const event=DEFAULT_CALENDAR.events[0];
const calendar:EventCalendar={...DEFAULT_CALENDAR,events:[
 {...event,day:exam,rounds:['第14回']},
 {...event,eventId:'lesson',kind:'lesson',day:next,rounds:['第15回'],nextLessonFor:['第14回']},
 {...event,eventId:'placement',kind:'placement',day:'2026-12-13',rounds:['第15回']},
],deadlines:[]};
const task=(id:string,unit='第14回'):PlanningTask=>({...scheduleTask,id,unit,planning:emptyPlan(),history:[]});
const WBS=(priority:TutorWbs['priority']):TutorWbs=>({priority,startDay:today,targetDay:last,hints:[]});
const step=(phase:TutorEstimate['phase'],minutes:number,conditional=false)=>({phase,minutes,conditional,estimated:true});
const defaultSteps=[step('exercise',12),step('grading',3),step('correction',5,true),step('check',4)];
const item=(row:PlanningTask,priority:TutorWbs['priority']='P1')=>({...oldItem(row),
 tutor:{scope:null,steps:[] as TutorStep[],remaining:defaultSteps,wbs:row.unit==='第15回'?{...WBS(priority),startDay:next,targetDay:'2026-12-10'}:WBS(priority)}});
const planFor=(items:ReturnType<typeof item>[],capacities:Record<string,number>)=>({...scheduleFixture(),
 items,capacities,scope:[],calendar});

it('keeps adopted bookings and a confirmed zero while comparing baseline, capped alternatives and required-only time',()=>{
 const confirmed=task('confirmed'),priority=task('priority'),second=task('second'),optional=task('optional');
 const saved={...item(confirmed),tutor:{...item(confirmed).tutor,remaining:[],
  steps:[step('exercise',7),step('grading',3),step('correction',2,true),step('check',2)].map(saved=>({...saved,day:today}))}};
 const plan=planFor([saved,item(optional,'P3'),item(second,'P2'),item(priority)],
  {[today]:20,'2026-11-30':8,'2026-12-01':5,'2026-12-02':10,[last]:12,[next]:30,[exam]:60});
 const tasks=[optional,confirmed,priority,second],original=structuredClone({tasks,plan});
 const capacity={'2026-11-30':0};
 const result=projectTutorDates(tasks,plan,today,capacity);
 expect(result.base.find(entry=>entry.day===today)).toMatchObject({taskId:priority.id,minutes:6});
 expect(result.plus15.byDate.get(today)?.booked).toBe(14);
 for(const [alternative,cap] of [[result.plus15,15],[result.plus30,30]] as const){
  expect([...alternative.byDate.values()].every(day=>day.additional<=cap)).toBe(true);
  expect(alternative.steps.some(entry=>entry.day==='2026-11-30'||entry.day===exam)).toBe(false);
  expect(alternative.steps.every(entry=>entry.kind==='recovery'||entry.day<=last)).toBe(true);
 }
 expect(result.allRequired.steps.every(entry=>!entry.conditional)).toBe(true);
 expect(result.allRequired.requiredShortfall).toBe(0);
 expect(result).toEqual(projectTutorDates([...tasks].reverse(),plan,today,capacity));
 expect({tasks,plan}).toEqual(original);
});

it('uses live grading, splits a WBS exercise across days and keeps recovery outside ordinary capacity',()=>{
 const split=task('split'),grade=task('grade'),old=task('old','第13回'),notRegistered=task('next','第15回');
 old.planning={...emptyPlan(),deadline:'2026-11-26'};
 grade.planning={...emptyPlan(),tutorProgress:{assessment:{at:Date.parse(today+'T00:00:00+09:00'),count:2,questions:['1','2']}}};
 const datedSplit={...item(split),tutor:{...item(split).tutor,wbs:{...WBS('P1'),hints:[
  {phase:'exercise' as const,minutes:5,day:today,instruction:''},
  {phase:'exercise' as const,minutes:7,day:'2026-11-30',instruction:''},
 ]}}};
 const p=planFor([datedSplit,item(grade),item(old)],{[today]:40,'2026-11-30':40,[next]:60,[exam]:60});
 const r=projectTutorDates([old,grade,split],p,today,{});
 const phases=r.plus30.byTask.get(split.id)!.steps;
 expect(phases.filter(entry=>entry.phase==='exercise').map(entry=>entry.day)).toEqual([today,'2026-11-30']);
 expect(phases.find(entry=>entry.phase==='grading')!.day).toBe('2026-11-30');
 expect(r.plus30.byTask.get(grade.id)?.steps[0]).toMatchObject({phase:'correction',conditional:false});
 expect(r.plus30.byTask.get(old.id)?.steps.every(entry=>entry.kind==='recovery')).toBe(true);
 expect(r.plus30.byTask.has(notRegistered.id)).toBe(false);
 expect(r.plus30.byDate.get(next)?.proposal).toBe(0);
 const nextPlan=planFor([...p.items,item(notRegistered)],p.capacities);
 const after=projectTutorDates([notRegistered,...[old,grade,split]],nextPlan,today,{});
 expect(after.plus30.byTask.get(notRegistered.id)?.steps[0]).toMatchObject({day:next,kind:'available'});
});

it('identifies unknown work, leaves manual work intact, and uses the calculation route',()=>{
 const unknown=task('unknown'),manual=task('manual'),calc={...task('calc'),subject:'math',category:'計算',planning:{...emptyPlan(),deadline:last}};
 manual.planning={...emptyPlan(),ranges:[{id:'scope',day:today,minutes:10,units:1,
  label:'手動範囲',done:false,graded:false,corrected:false,actualDay:null,actualSeconds:null}]};
 const result=projectTutorDates([unknown,manual,calc],planFor([],{[today]:10}),today,{});
 expect(result.summary).toEqual({open:3,dated:1,proposed:0,undated:2,unestimated:0});
 expect(result.plus30.byTask.get(manual.id)?.reason).toContain('手動');
 expect(result.plus30.byTask.get(calc.id)?.reason).toBe('毎日計算で実施');
 expect(result.plus30.byTask.get(unknown.id)?.reason).toBe('所属時期未確認');
});

it('follows the arithmetic WBS phase dates, keeps the Thursday deadline and carries only unfinished phases',()=>{
 const practice=task('類題');
 const days=[today,today,'2026-11-30','2026-12-01','2026-12-01','2026-12-02',last,next];
 const phases=[step('exercise',12),step('grading',4),step('correction',5,true),step('exercise',15),
  step('grading',4),step('correction',8,true),step('check',8),step('review',3)];
 const entry={...item(practice),tutor:{...item(practice).tutor,remaining:phases,wbs:{...WBS('P1'),targetDay:'2026-12-04',
  hints:phases.map((phase,i)=>({...phase,day:days[i],instruction:i===0?'図を使って考える':''}))}}};
 const capacities={[today]:40,'2026-11-30':40,'2026-12-01':55,'2026-12-02':20,[last]:20,[next]:30};
 const plan=planFor([entry],capacities);
 const result=projectTutorDates([practice],plan,today,{});
 expect(result.base.map(({phase,day})=>[phase,day])).toEqual([
  ['exercise',today],['exercise','2026-12-01'],['grading','2026-12-01'],
  ['correction','2026-12-01'],['correction','2026-12-02'],['check',last],
 ]);
 expect(result.base[0]).toMatchObject({instruction:'図を使って考える',wbsDay:today});
 expect(result.base.at(-1)?.wbsDay).toBe(last);
 expect(result.plus30.byTask.get(practice.id)?.deadline).toBe(last);
 const moved=projectTutorDates([practice],plan,'2026-11-30',{'2026-11-30':0});
 expect(moved.base.filter(phase=>phase.phase==='exercise').map(phase=>phase.day)).toEqual(['2026-12-01','2026-12-02']);
 expect(practice.history).toEqual([]);
 const graded={...practice,planning:{...emptyPlan(),tutorProgress:{assessment:{
  at:Date.parse('2026-12-01T17:00:00+09:00'),count:0,questions:[],
 }}}};
 const live=projectTutorDates([graded],plan,'2026-12-02',{});
 expect(live.base.map(phase=>phase.phase)).toEqual(['check']);
});
