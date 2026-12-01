import {studyCycles,type EventCalendar,type StudyCycle} from './events';
import {addDays,validDay,type PlanningTask} from './model';
import type {ScheduleItem} from './schedule';
import type {TutorWbs} from './tutor-workflow';

export const CYCLE_UNCONFIRMED='所属時期未確認';
export const CYCLE_CONFLICT='日程不整合';
export type TaskCycle={cycle:StudyCycle|null;verified:boolean;conflict:boolean};

export function taskStudyCycle(task:PlanningTask,item:ScheduleItem|undefined,calendar:EventCalendar,
 wbs:Pick<TutorWbs,'startDay'|'targetDay'|'hints'>|undefined=item?.tutor?.wbs):TaskCycle{
 const cycles=studyCycles(calendar).filter(cycle=>cycle.unit===task.unit);
 const deadline=[task.planning?.deadline,item?.deadline].filter((day):day is string=>!!day&&validDay(day));
 const booked=[...item?.tutor?.steps.map(step=>step.day)??[],...item?.stages?.map(step=>step.day)??[],
  ...item?.ranges.map(range=>range.day)??[],...task.planning?.ranges.map(range=>range.day)??[]]
  .filter((day):day is string=>!!day&&validDay(day));
 // For a known Thursday deadline without a confirmed start, these seven days can identify the
 // intended period of a date-specific record. They are never returned as a confirmed start.
 const inCycle=(cycle:StudyCycle,day:string)=>day>=(cycle.start??addDays(cycle.end,-6))&&day<=cycle.end;
 const adoptedRecovery=cycles.length===1&&item?.tutor?.recoveryDeadline===cycles[0].end;
 const conflictingWbs=(cycle:StudyCycle)=>!adoptedRecovery&&!!wbs&&[wbs.startDay,wbs.targetDay,...wbs.hints.map(step=>step.day)]
  .some(day=>day>cycle.end||!!cycle.start&&day<cycle.start);
 const exact=cycles.filter(cycle=>deadline.some(day=>inCycle(cycle,day)||
  !!cycle.test&&day>cycle.end&&day<=cycle.test.day)||adoptedRecovery&&cycle.end===item?.tutor?.recoveryDeadline);
 const adopted=cycles.filter(cycle=>booked.some(day=>inCycle(cycle,day)));
 const direct=exact.length?exact:adopted;
 if(direct.length===1)return {cycle:direct[0],verified:true,conflict:conflictingWbs(direct[0])||
  adopted.some(cycle=>cycle.id!==direct[0].id)};
 if(direct.length>1)return {cycle:null,verified:false,conflict:true};
 const fromWbs=wbs?cycles.filter(cycle=>inCycle(cycle,wbs.startDay)):[];
 if(fromWbs.length===1&&(!deadline.length||deadline.some(day=>inCycle(fromWbs[0],day))))return {
  cycle:fromWbs[0],verified:true,conflict:conflictingWbs(fromWbs[0]),
 };
 return {cycle:null,verified:!cycles.length&&(deadline.length>0||booked.length>0),conflict:false};
}

export function holdCyclePlanning({verified,cycle,conflict}:TaskCycle,wbs?:TutorWbs){
 return !verified||!!(conflict&&cycle&&wbs&&(wbs.startDay>cycle.end||!!cycle.start&&wbs.targetDay<cycle.start));
}

export const cycleNotice=({verified,conflict}:TaskCycle)=>conflict?CYCLE_CONFLICT:verified?null:CYCLE_UNCONFIRMED;
