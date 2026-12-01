import {expect,it} from 'vitest';
import {scheduleFixture,scheduleTask} from '../../tests/schedule-fixture';
import {savedLearningTask,mergeSyncedTask} from '../study-utils';
import {DEFAULT_CALENDAR} from './events';
import {dayDisplay,displayItem} from './gantt-display';
import {emptyPlan,type PlanningTask} from './model';
import {oldItem} from './official-schedule';
import {todayStudyChoices,todayTutorFocus} from './study-pacemaker';
import {projectTutorDates} from './tutor-dates';
import {tutorGantt} from './tutor-gantt';
import {recordTutorAction,tutorMinutesOn,tutorWorkflow,type TutorRecordAction,type TutorStep} from './tutor-workflow';
import {wbsProgress} from './wbs';

const today='2026-11-30',tomorrow='2026-12-01',deadline='2026-12-03';
const time=(day:string,minute:number)=>Date.parse(day+'T09:00:00+09:00')+minute*60000;
const step=(phase:TutorStep['phase'],day=today,conditional=false):TutorStep=>({phase,day,conditional,minutes:6,estimated:true});
const saved=():PlanningTask=>({...scheduleTask,unit:'第14回',status:'in_progress',history:[],planning:{...emptyPlan(),deadline,
 wbs:{taskId:scheduleTask.id,startDay:today,endDay:deadline,progress:80,updatedAt:time(today,0),updatedBy:'parent'},
 questionMeasurement:{scopeId:'scope',label:'1〜10',confirmed:true,total:10,firstDone:4,graded:0,redoNeeded:null,redoDone:null,
  correctionStatus:'unknown',noErrorsConfirmed:false,observedAt:time(today,0),weights:{first:1,grading:1,mastery:1,confirmed:true}},
}});
const planFor=(task:PlanningTask)=>{
 const plan=scheduleFixture();
 const steps=[step('exercise'),step('exercise',tomorrow),step('grading',today),step('correction',today,true),step('check')];
 return {...plan,scope:[],calendar:DEFAULT_CALENDAR,capacities:{[today]:90,[tomorrow]:90},items:[{...oldItem(task),tutor:{scope:'1〜10',steps,
  wbs:{priority:'P1' as const,startDay:today,targetDay:deadline,hints:steps.map(s=>({...s,instruction:'1〜10'}))}}}]};
};
const save=(task:PlanningTask,action:TutorRecordAction,minute:number,day=today):PlanningTask=>
 ({...task,planning:recordTutorAction(task,task.planning!,action,time(day,minute))});
const view=(task:PlanningTask,plan=planFor(task),day=today)=>{
 const projection=projectTutorDates([task],plan,day,{},plan.calendar!);
 const timeline=tutorGantt([task],plan,day,projection,plan.calendar!,{});
 const choices=todayStudyChoices([task],plan,day,timeline);
 const focus=todayTutorFocus(projection,plan.calendar!,day,new Set(choices.due.map(row=>row.task.id)),choices.due.length,0,timeline.byTask);
 return {choices,focus,row:timeline.byTask.get(task.id),actual:dayDisplay(task,displayItem(task,plan),plan,day),projection};
};

it('advances both screens from saved work, preserves evidence, and waits for a passing check',()=>{
 let task=saved();
 const plan=planFor(task),source=structuredClone(plan);
 const pending=view(task,plan);
 expect(pending.choices.due[0].state.phases[0]).toBe('exercise');
 const split=[step('exercise'),step('exercise'),step('exercise',tomorrow),step('grading')];
 expect(tutorMinutesOn(split,today,'exercise')).toBe(12);
 expect(wbsProgress(task,plan).value).toBeCloseTo(100*4/30);
 task=save(task,{phase:'exercise'},1);
 const gradedNext=view(task,plan);
 expect(gradedNext.choices.due[0].state.phases[0]).toBe('grading');
 expect(gradedNext.row?.adopted.some(s=>s.phase==='exercise')).toBe(false);
 expect(gradedNext.actual.actualTutorPhases).toEqual(['exercise']);
 task=save(task,{phase:'grading',count:2,questions:['3','7']},2);
 const correctionNext=view(task,plan);
 expect(correctionNext.choices.due[0].state.phases[0]).toBe('correction');
 expect(correctionNext.row?.adopted.find(s=>s.phase==='correction')?.conditional).toBe(false);
 expect(wbsProgress(task,plan)).toEqual({value:100*28/30,source:'実績'});
 task=save(task,{phase:'correction'},3);
 expect(wbsProgress(task,plan)).toEqual({value:null,source:'理解確認待ち'});
 task=save(task,{phase:'check',passed:false},4);
 expect(tutorWorkflow(task).phases[0]).toBe('review');
 expect(view(task,plan).choices.due).toEqual([]);
 expect(view(task,plan).actual.actualTutorPhases).toEqual(['exercise','grading','correction','check']);
 expect(view(task,plan,tomorrow).row?.steps.find(s=>s.phase==='review')?.day).toBe(tomorrow);
 task=save(task,{phase:'review'},5,tomorrow);
 task=save(task,{phase:'check',passed:true},6,tomorrow);
 task={...task,status:'completed'};
 expect(view(task,plan,tomorrow).row).toBeUndefined();
 expect(wbsProgress(task,plan)).toEqual({value:100,source:'実績'});
 expect(task.planning?.wbs?.progress).toBe(80);
 expect(plan).toEqual(source);
});

it('clears the correction reserve on a clean grade and retains confirmed capacity',()=>{
 const task=save(save(saved(),{phase:'exercise'},1),{phase:'grading',count:0,questions:[]},2);
 const plan=planFor(task);
 const {row,choices,actual}=view(task,plan);
 expect(choices.due[0].state.phases[0]).toBe('check');
 expect(row?.adopted.some(s=>s.phase==='correction')).toBe(false);
 expect(row?.steps.some(s=>s.phase==='correction')).toBe(false);
 expect(actual.actualTutorPhases).toEqual(['exercise','grading']);
 expect(plan.capacities[today]).toBe(90);
});

it('keeps unconfirmed timer work out of the saved view while merging another device’s confirmed grade',()=>{
 const source=saved();
 const remote=save(save(source,{phase:'exercise'},1),{phase:'grading',count:1,questions:['3']},2);
 const cloud={...remote,planning:{...remote.planning!,revision:2}};
 const pending:PlanningTask={...source,pendingSync:true,status:'completed',history:[{duration:180,endAt:time(today,0),date:today}]};
 const merged=mergeSyncedTask(pending,cloud);
 expect(merged.history).toHaveLength(1);
 expect(merged.pendingSync).toBe(true);
 expect(merged.planning?.tutorProgress?.assessment?.count).toBe(1);
 const safe=savedLearningTask(merged,cloud);
 expect(safe.history).toEqual([]);
 expect(safe.status).toBe('in_progress');
 expect(view(safe).choices.due[0].state.phases[0]).toBe('correction');
 const unknown={...source,planning:emptyPlan(),history:[{...pending.history[0],graded:true,attemptType:'first' as const}]};
 expect(tutorWorkflow(unknown).phases[0]).toBe('exercise');
 expect(wbsProgress(unknown,null).value).toBeNull();
});
