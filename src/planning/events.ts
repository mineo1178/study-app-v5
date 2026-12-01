import {addDays,validDay} from './model';
import type {PlanningTask} from './model';

export type StudyEvent={eventId:string;kind:'karite'|'placement'|'lesson'|'special'|'other'|'closure';name:string;label:string;day:string;rounds:string[];source:string;confirmed:boolean;updatedAt:string;nextLessonFor?:string[];cancelled?:boolean};
export type RoundDeadline={unit:string;day:string;source:string;confirmed:boolean;updatedAt:string};
export type EventCalendar={schemaVersion:'learning-events/1';calendarId:string;revision:number;generatedAt:string;events:StudyEvent[];deadlines:RoundDeadline[]};
export type DeadlineResult={unit:string;day:string|null;confirmed:boolean;basis:string;eventId?:string;review?:string};
export type DeadlineChange={unit:string;before:DeadlineResult;after:DeadlineResult;changedAt:string};
export type EventStore={calendar:EventCalendar;history:DeadlineChange[];ledger:Record<string,{revision:number;content:string}>};
// Only facts explicitly confirmed in the user's release requirements are bundled.
// Full local timetables and evidence files stay private and are imported per account.
const checkedAt='2026-11-14T00:00:00+09:00',confirmedSource='v1.89.19依頼で確認済みの予定表・期限';
export const DEFAULT_CALENDAR:EventCalendar={schemaVersion:'learning-events/1',calendarId:'confirmed-calendar-2026',revision:1,generatedAt:checkedAt,events:[{eventId:'karite-20261121-11-12',kind:'karite',name:'カリキュラムテスト 第11回・第12回',label:'カリテ11・12回',day:'2026-11-21',rounds:['第11回','第12回'],source:confirmedSource,confirmed:true,updatedAt:checkedAt}],deadlines:[{unit:'第11回',day:'2026-11-12',source:confirmedSource,confirmed:true,updatedAt:checkedAt},{unit:'第12回',day:'2026-11-19',source:confirmedSource,confirmed:true,updatedAt:checkedAt}]};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max=300):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const date=(v:unknown):v is string=>typeof v==='string'&&validDay(v);
const time=(v:unknown):v is string=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v));
const units=(v:unknown):v is string[]=>Array.isArray(v)&&v.length<=30&&new Set(v).size===v.length&&v.every(s=>text(s,30)&&/^第[0-9０-９]+回$/.test(s));
const id=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
const keys=(v:Record<string,unknown>,allowed:string[])=>Object.keys(v).every(k=>allowed.includes(k));
const canonical=(value:unknown):string=>JSON.stringify(value,(_k,v)=>object(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const naturalKey=(e:StudyEvent)=>[e.kind,e.day,[...e.rounds].sort().join(','),e.kind==='lesson'||e.kind==='special'?e.name:''].join('|');
export function parseEventCalendar(raw:string):EventCalendar{
 if(new TextEncoder().encode(raw).length>150000)throw Error('イベントファイルは150KBまでです。');
 let p:unknown;try{p=JSON.parse(raw);}catch{throw Error('イベントJSONの構文を確認してください。');}
 if(!object(p)||!keys(p,['schemaVersion','calendarId','revision','generatedAt','events','deadlines'])||p.schemaVersion!=='learning-events/1'||!id(p.calendarId)||!Number.isSafeInteger(p.revision)||Number(p.revision)<1||Number(p.revision)>1000000||!time(p.generatedAt)||!Array.isArray(p.events)||p.events.length>300||!Array.isArray(p.deadlines)||p.deadlines.length>30)throw Error('イベントの形式・revisionを確認してください。');
 const ids=new Set<string>(),natural=new Set<string>();
 for(const e of p.events){
  if(!object(e)||!keys(e,['eventId','kind','name','label','day','rounds','source','confirmed','updatedAt','nextLessonFor','cancelled'])||!id(e.eventId)||!['karite','placement','lesson','special','other','closure'].includes(String(e.kind))||!text(e.name)||!text(e.label,60)||!date(e.day)||!units(e.rounds)||!text(e.source,600)||e.confirmed!==true||!time(e.updatedAt)||(e.cancelled!==undefined&&typeof e.cancelled!=='boolean')||(e.nextLessonFor!==undefined&&(!units(e.nextLessonFor)||e.kind!=='lesson')))throw Error('正式予定表で確認したイベント・日付・対象回・出典を指定してください。');
  const key=naturalKey(e as StudyEvent);if(ids.has(e.eventId)||natural.has(key))throw Error('イベントIDまたは日付・種別・対象回が重複しています。');ids.add(e.eventId);natural.add(key);
 }
 const rounds=new Set<string>();
 for(const d of p.deadlines){if(!object(d)||!keys(d,['unit','day','source','confirmed','updatedAt'])||!units([d.unit])||!date(d.day)||!text(d.source,600)||d.confirmed!==true||!time(d.updatedAt)||rounds.has(d.unit+'|'+d.day))throw Error('確認済み完了期限・出典・対象回を指定してください。');rounds.add(d.unit+'|'+d.day);}
 return p as EventCalendar;
}
export function visibleEvents(calendar:EventCalendar){return calendar.events.filter(e=>e.confirmed&&!e.cancelled).sort((a,b)=>a.day.localeCompare(b.day)||a.eventId.localeCompare(b.eventId));}
const weekday=(day:string)=>new Date(day+'T00:00:00Z').getUTCDay();
export function testStudyDeadline(event:StudyEvent){
 const day=weekday(event.day);
 return addDays(event.day,day===0?-3:day===6?-2:-1);
}
export function confirmedStudyTests(calendar:EventCalendar){
 return visibleEvents(calendar).filter(e=>e.kind==='karite'||e.kind==='placement');
}
export function roundStudyTests(unit:string,calendar:EventCalendar){
 return confirmedStudyTests(calendar).filter(e=>e.rounds.includes(unit));
}
export function roundStudyStart(unit:string,calendar:EventCalendar){
 if(studyCycles(calendar).filter(cycle=>cycle.unit===unit).length>1)return null;
 const events=visibleEvents(calendar);
 // Only a confirmed lesson linking the two rounds establishes a transition.
 const lesson=events.find(e=>e.kind==='lesson'&&e.rounds.includes(unit)&&e.nextLessonFor?.length);
 if(!lesson)return null;
 const linkedTests=confirmedStudyTests(calendar).filter(e=>[0,6].includes(weekday(e.day))&&
  lesson.nextLessonFor!.some(previous=>e.rounds.includes(previous))&&!e.rounds.includes(unit)&&
  lesson.day>=addDays(testStudyDeadline(e),-3)&&lesson.day<=addDays(testStudyDeadline(e),7));
 const linkedTest=linkedTests.find(e=>weekday(lesson.day)===5&&addDays(testStudyDeadline(e),1)===lesson.day)??linkedTests.at(-1);
 return linkedTest?addDays(testStudyDeadline(linkedTest),1):weekday(lesson.day)===5?lesson.day:null;
}
export function automaticDeadline(unit:string,calendar:EventCalendar,capacities?:Record<string,number>):DeadlineResult;
export function automaticDeadline(unit:string,calendar:EventCalendar):DeadlineResult{
 if(studyCycles(calendar).filter(cycle=>cycle.unit===unit).length>1)return{unit,day:null,confirmed:false,basis:'複数の実施時期あり・対象期間を確認'};
 const explicit=calendar.deadlines.find(d=>d.unit===unit&&d.confirmed);
 const events=visibleEvents(calendar),lesson=events.find(e=>e.kind==='lesson'&&e.nextLessonFor?.includes(unit));
 const test=roundStudyTests(unit,calendar)[0],testDay=test?testStudyDeadline(test):null;
 const candidates:{day:string;basis:string;eventId?:string}[]=[];
 if(explicit)candidates.push({day:explicit.day,basis:'明示完了期限：'+explicit.source});
 if(test&&testDay)candidates.push({day:testDay,basis:([0,6].includes(weekday(test.day))?'テスト週の木曜日：':'テスト前日：')+test.source,eventId:test.eventId});
 if(lesson)candidates.push({day:addDays(lesson.day,-1),basis:'確定した次回授業の前日：'+lesson.source,eventId:lesson.eventId});
 const earliest=candidates.sort((a,b)=>a.day.localeCompare(b.day))[0];
 if(!earliest)return{unit,day:null,confirmed:false,basis:'完了期限の根拠未確認'};
 const review=explicit&&testDay&&explicit.day>testDay?'明示期限 '+explicit.day+' とテストに基づく期限 '+testDay+' の相違を要確認':undefined;
 return{unit,confirmed:true,...earliest,...(review?{review}:{})};
}
export function emptyEventStore():EventStore{return{calendar:structuredClone(DEFAULT_CALENDAR),history:[],ledger:{}};}
export function parseEventStore(raw:string):EventStore{
 const p:unknown=JSON.parse(raw);
 const result=(d:unknown)=>object(d)&&units([d.unit])&&(d.day===null||date(d.day))&&typeof d.confirmed==='boolean'&&text(d.basis,1000);
 if(!object(p)||!Array.isArray(p.history)||p.history.length>1000||p.history.some(h=>!object(h)||!units([h.unit])||!result(h.before)||!result(h.after)||!time(h.changedAt))||!object(p.ledger)||Object.entries(p.ledger).some(([key,v])=>!id(key)||!object(v)||!Number.isSafeInteger(v.revision)||Number(v.revision)<1||typeof v.content!=='string'))throw Error('イベント履歴の形式を確認してください。');
 parseEventCalendar(JSON.stringify(p.calendar));return p as EventStore;
}
export function prepareEventImport(raw:string,store:EventStore,capacities:Record<string,number>,now:string){
 const incoming=parseEventCalendar(raw),content=canonical(incoming),old=store.ledger[incoming.calendarId];
 if(incoming.deadlines.some(d=>DEFAULT_CALENDAR.deadlines.some(fixed=>d.unit===fixed.unit&&d.day!==fixed.day)))throw Error('第11回11/12・第12回11/19の確定完了期限はイベント取込で延長できません。');
 if(old&&(incoming.revision<old.revision||incoming.revision===old.revision&&content!==old.content))throw Error('旧revisionまたは同じrevisionの内容変更です。revisionを更新してください。');
 const eventChanges:{name:string;before:string|null;after:string|null;rounds:string[]}[]=[];
 if(old?.content===content)return{store,changes:[] as DeadlineChange[],eventChanges,added:0,changed:0,duplicate:true};
 const events=[...store.calendar.events],deadlines=[...store.calendar.deadlines];let added=0,changed=0;
 for(const event of incoming.events){const index=events.findIndex(e=>e.eventId===event.eventId||naturalKey(e)===naturalKey(event));if(index<0){events.push(event);added++;eventChanges.push({name:event.name,before:null,after:event.cancelled?null:event.day,rounds:event.rounds});}else if(canonical(events[index])!==canonical({...event,eventId:events[index].eventId})){if(Date.parse(event.updatedAt)<Date.parse(events[index].updatedAt))throw Error('イベントの更新日時が既存より古いため停止しました。');eventChanges.push({name:event.name,before:events[index].cancelled?null:events[index].day,after:event.cancelled?null:event.day,rounds:event.rounds});events[index]={...event,eventId:events[index].eventId};changed++;}}
 for(const deadline of incoming.deadlines){const index=deadlines.findIndex(d=>d.unit===deadline.unit&&
  (d.day===deadline.day||incoming.deadlines.filter(entry=>entry.unit===deadline.unit).length===1&&
   Math.abs(Date.parse(d.day)-Date.parse(deadline.day))<=7*86400000));if(index<0)deadlines.push(deadline);else{if(Date.parse(deadline.updatedAt)<Date.parse(deadlines[index].updatedAt))throw Error('完了期限の更新日時が既存より古いため停止しました。');deadlines[index]=deadline;}}
 const calendar=parseEventCalendar(JSON.stringify({...incoming,events,deadlines}));
 const rounds=[...new Set([...deadlines.map(d=>d.unit),...events.flatMap(e=>[...e.rounds,...e.nextLessonFor??[]])])];
 const changes=rounds.flatMap(unit=>{const before=automaticDeadline(unit,store.calendar,capacities),after=automaticDeadline(unit,calendar,capacities);return canonical(before)===canonical(after)?[]:[{unit,before,after,changedAt:now}];});
 return{store:{calendar,history:[...store.history,...changes],ledger:{...store.ledger,[incoming.calendarId]:{revision:incoming.revision,content}}},changes,eventChanges,added,changed,duplicate:false};
}
export function automaticOverdue(tasks:PlanningTask[],calendar:EventCalendar,history:DeadlineChange[],today:string){
 return [...new Map(tasks.map(t=>[t.id,t])).values()].filter(t=>t.status!=='completed'&&[automaticDeadline(t.unit,calendar),...history.filter(h=>h.unit===t.unit).map(h=>h.before)].some(d=>d.confirmed&&d.day!==null&&d.day<today));
}

export type StudyCycle={id:string;unit:string;start:string|null;end:string;basis:string;test?:StudyEvent};

const cycleCache=new WeakMap<EventCalendar,StudyCycle[]>();
export function studyCycles(calendar:EventCalendar){
 const cached=cycleCache.get(calendar);
 if(cached)return cached;
 const events=visibleEvents(calendar),tests=confirmedStudyTests(calendar);
 const transitions=events.filter(event=>event.kind==='lesson'&&event.nextLessonFor?.length);
 const units=new Set([...tests.flatMap(event=>event.rounds),...transitions.flatMap(event=>[...event.rounds,...event.nextLessonFor!]),
  ...calendar.deadlines.filter(entry=>entry.confirmed).map(entry=>entry.unit)]);
 const cycles:StudyCycle[]=[];
 for(const unit of units){
  const ownTests=tests.filter(event=>event.rounds.includes(unit));
  const explicit=calendar.deadlines.filter(entry=>entry.unit===unit&&entry.confirmed);
  const entries=transitions.flatMap(event=>{
   if(!event.rounds.includes(unit))return [];
   const linked=tests.find(test=>!test.rounds.includes(unit)&&event.nextLessonFor!.some(previous=>test.rounds.includes(previous))&&
    event.day>=addDays(testStudyDeadline(test),1)&&event.day<=addDays(testStudyDeadline(test),4));
   const start=weekday(event.day)===5?event.day:linked?addDays(testStudyDeadline(linked),1):null;
   return start?[{event,start}]:[];
  });
  const found:StudyCycle[]=[];
  for(const [index,{event,start}] of entries.entries()){
   const before=entries[index+1]?.start??'9999';
   const inPeriod=(day:string)=>day>=start&&day<before;
   const test=ownTests.find(entry=>inPeriod(testStudyDeadline(entry)));
   const next=transitions.find(entry=>entry.day>start&&entry.nextLessonFor?.includes(unit));
   const bounds=[
    ...explicit.filter(entry=>inPeriod(entry.day)).map(entry=>({day:entry.day,basis:'明示完了期限：'+entry.source})),
    ...(test?[{day:testStudyDeadline(test),basis:'確認済みテスト：'+test.source}]:[]),
    ...(next&&inPeriod(addDays(next.day,-1))?[{day:addDays(next.day,-1),basis:'確認済み次回授業：'+next.source}]:[]),
   ].sort((a,b)=>a.day.localeCompare(b.day));
   if(bounds[0])found.push({id:unit+'|'+event.eventId,unit,start,end:bounds[0].day,basis:bounds[0].basis,test});
  }
  for(const entry of explicit){
   if(found.some(c=>c.start&&entry.day>=c.start&&entry.day<=addDays(c.end,7)))continue;
   const test=ownTests.find(t=>t.day>=entry.day&&t.day<=addDays(entry.day,21));
   found.push({id:unit+'|'+entry.day,unit,start:null,end:entry.day,basis:'明示完了期限：'+entry.source,test});
  }
  for(const event of ownTests){
   const day=testStudyDeadline(event);
   if(found.some(c=>c.test?.eventId===event.eventId||c.start&&day>=c.start&&day<=c.end))continue;
   // A placement test can revisit several earlier units. A transition or a separate confirmed deadline
   // is needed to distinguish a second cycle for one of those units.
   if(event.kind==='placement'&&found.length)continue;
   found.push({id:unit+'|'+event.eventId,unit,start:null,end:day,basis:'確認済みテスト：'+event.source,test:event});
  }
  cycles.push(...found);
 }
 cycles.sort((a,b)=>(a.start??a.end).localeCompare(b.start??b.end)||a.id.localeCompare(b.id));
 cycleCache.set(calendar,cycles);
 return cycles;
}

export function cycleForEvent(event:StudyEvent,unit:string,calendar:EventCalendar){
 const cycles=studyCycles(calendar).filter(cycle=>cycle.unit===unit);
 return cycles.find(cycle=>cycle.test?.eventId===event.eventId||cycle.id===unit+'|'+event.eventId)??
  cycles.filter(cycle=>cycle.end<event.day&&event.day<=addDays(cycle.end,4)).at(-1)??null;
}

export function activeStudyCycles(calendar:EventCalendar,today:string){
 const cycles=studyCycles(calendar);
 const current=cycles.findLast(cycle=>cycle.start&&cycle.start<=today&&today<=cycle.end)??null;
 const next=cycles.find(cycle=>cycle.start&&cycle.start>today)??null;
 return {current,next};
}
