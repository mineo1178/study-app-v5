import type {TutorPhase,TutorWbs} from './tutor-workflow';

// An approximate WBS date outside the confirmed window cannot postpone the work.
export function wbsEarliestDay(earliest:string,day:string|undefined,latest:string|null){
 return day&&day>earliest&&(!latest||day<=latest)?day:earliest;
}

export function remainingWbsParts(phase:TutorPhase,total:number,booked:number,wbs:TutorWbs|undefined){
 const hints=wbs?.hints.filter(hint=>hint.phase===phase).sort((a,b)=>a.day.localeCompare(b.day))??[];
 const allowSplit=phase==='exercise'||phase==='correction';
 const segments=allowSplit&&hints.length>1?hints:[hints.at(-1)];
 let left=total,covered=booked;
 return segments.flatMap((hint,index)=>{
  const size=index===segments.length-1?left:Math.min(left,hint?.minutes??left);
  const minutes=Math.max(0,size-covered);
  left-=size;
  covered=Math.max(0,covered-size);
  return minutes>0?[{minutes,hint,previousDay:index>0?segments[index-1]?.day:undefined}]:[];
 });
}
