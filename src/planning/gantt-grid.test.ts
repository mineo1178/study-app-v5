import {describe,it,expect} from 'vitest';
import {ganttRows,contiguousRuns,gridDay,gridSummary,taskCounts,compareRounds} from './gantt-grid';
import {scheduleTask,scheduleFixture} from '../../tests/schedule-fixture';
import {emptyPlan} from './model';
import {adoptedDay,previewScheduleRanges} from './schedule-layers';
describe('expanded factual Gantt grid',()=>{
 it('shows every hierarchy and task initially; collapse is explicit and reversible',()=>{const tasks=[scheduleTask,{...scheduleTask,id:'next',unit:'第12回',subject:'japanese'}],all=ganttRows(tasks,null);expect(all.filter(r=>r.kind==='task').map(r=>r.task?.id)).toEqual(['next','normal']);expect(all.filter(r=>r.kind!=='task')).toHaveLength(6);const folded=ganttRows(tasks,null,new Set(all.filter(r=>r.kind==='unit').map(r=>r.key)));expect(folded).toHaveLength(2);expect(ganttRows(tasks,null)).toHaveLength(all.length);});
 it('does not leave scope-only empty rounds after task removal',()=>{const p=scheduleFixture();p.scope.push({unit:'第12回',subjects:['math'],deadline:null});const rows=ganttRows([scheduleTask],p);expect(rows.find(r=>r.label==='第12回')).toBeUndefined();expect(rows.filter(r=>r.kind==='task')).toHaveLength(1);});
 it('joins only adjacent registered dates and never fills a missing date',()=>{expect(contiguousRuns([true,true,false,true,false])).toEqual([{start:0,end:1},{start:3,end:3}]);expect(contiguousRuns([false,false])).toEqual([]);});
 it('does not generate bars or percentages for absent planning',()=>{expect(gridDay([scheduleTask],null,'2026-11-12')).toMatchObject({planned:false,actual:false});expect(gridSummary([scheduleTask],null,'2026-11-12')).toMatchObject({progress:null,end:null,target:null});});
 it('uses factual plan dates and independent history dates',()=>{const p=scheduleFixture(),task={...scheduleTask,history:[{duration:120,endAt:Date.parse('2026-11-13T03:00:00Z')}]};expect(gridDay([task],p,'2026-11-12')).toMatchObject({planned:true,actual:false,knownMinutes:15});expect(gridDay([task],p,'2026-11-13')).toMatchObject({planned:false,actual:true,seconds:120});expect(gridDay([task],p,'2026-11-14')).toMatchObject({planned:false,actual:false});});
 it('does not invent group work progress or dates without weights and complete settings',()=>{expect(gridSummary([{...scheduleTask,status:'completed'}],null,'2026-11-12').progress).toBeNull();const t={...scheduleTask,planning:{...emptyPlan(),endDay:'2026-11-15'}};expect(gridSummary([t,{...scheduleTask,id:'unknown'}],null,'2026-11-12').end).toBeNull();});
});

describe('native plan ranges in the Gantt',()=>{
 const withGaps=()=>{
  const plan=scheduleFixture(),item=plan.items[0];
  item.endDay='2026-11-14';
  item.ranges.push(
   {id:'second',label:'直し',units:1,minutes:8,day:'2026-11-14'},
   {id:'unplaced',label:'残り',units:1,minutes:30,day:null},
  );
  item.dailyWork['2026-11-14']={units:1,minutes:8};
  return plan;
 };
 it('previews only dated ranges of matching, open tasks without adopting them',()=>{
  const candidate=withGaps();
  expect(previewScheduleRanges([scheduleTask],null,candidate)).toMatchObject([
   {taskId:'normal',day:'2026-11-12',minutes:15},
   {taskId:'normal',day:'2026-11-14',minutes:8},
  ]);
  expect(previewScheduleRanges([scheduleTask],candidate,candidate)).toEqual([]);
  expect(previewScheduleRanges([{...scheduleTask,status:'completed'}],null,candidate)).toEqual([]);
  expect(previewScheduleRanges([],null,candidate)).toEqual([]);
  expect(adoptedDay(scheduleTask,null,'2026-11-12')).toBe(false);
 });
 it('keeps gaps after adoption and preserves explicit manual intervals',()=>{
  const plan=withGaps(),days=['2026-11-12','2026-11-13','2026-11-14'];
  expect(days.map(day=>adoptedDay(scheduleTask,plan,day))).toEqual([true,false,true]);
  const manual={...scheduleTask,planning:{...emptyPlan(),wbs:{
   taskId:scheduleTask.id,startDay:days[0],endDay:days[2],progress:null,updatedBy:'test',updatedAt:1,
  }}};
  expect(days.map(day=>adoptedDay(manual,plan,day))).toEqual([true,true,true]);
 });
});

it('sorts round numbers descending and subjects in fixed order without reordering materials/tasks',()=>{const tasks=[{...scheduleTask,id:'s',unit:'第12回',subject:'social'},{...scheduleTask,id:'m1',unit:'第12回',subject:'math',materialName:'後からの名称'},{...scheduleTask,id:'m2',unit:'第12回',subject:'math',materialName:'先に並ばない名称'},{...scheduleTask,id:'j',unit:'第12回',subject:'japanese'},{...scheduleTask,id:'c',unit:'第12回',subject:'science'},{...scheduleTask,id:'nine',unit:'第9回'},{...scheduleTask,id:'ten',unit:'第10回'}];const rows=ganttRows(tasks,null);expect(rows.filter(r=>r.kind==='unit').map(r=>r.label)).toEqual(['第12回','第10回','第9回']);expect(rows.filter(r=>r.kind==='subject'&&r.key.includes('第12回')).map(r=>r.label)).toEqual(['math','japanese','science','social']);expect(rows.filter(r=>r.kind==='task'&&r.task?.subject==='math'&&r.task.unit==='第12回').map(r=>r.task?.id)).toEqual(['m1','m2']);expect(['第９回','第１２回','第10回'].sort(compareRounds)).toEqual(['第１２回','第10回','第９回']);});
it('counts task statuses separately from measured work progress',()=>{const tasks=[{...scheduleTask,status:'completed' as const},{...scheduleTask,id:'b',status:'in_progress' as const},{...scheduleTask,id:'c',status:'not_started' as const}];expect(taskCounts(tasks)).toEqual({total:3,completed:1,inProgress:1,notStarted:1});expect(gridSummary(tasks,null,'2026-11-12').progress).toBeNull();});

it('aggregates completed tasks at100 only when saved work weights exist',()=>{const t={...scheduleTask,status:'completed' as const,planning:{...emptyPlan(),ranges:[{id:'r',label:'範囲',units:10,minutes:20,day:'2026-11-12',done:false,graded:false,corrected:false,actualDay:null,actualSeconds:null}]}};expect(gridSummary([t],null,'2026-11-12').progress).toBe(100);expect(taskCounts([t]).completed).toBe(1);});

it('uses measured adopted ranges with the same minute weights and keeps task counts separate',()=>{const plan=scheduleFixture(),item=plan.items[0],task={...scheduleTask,scheduleActuals:Object.fromEntries(item.ranges.map(r=>[r.id,{label:r.label,units:r.units,done:true,graded:true,corrected:true,actualDay:'2026-11-12',recordedAt:1}]))};expect(gridSummary([task],plan,'2026-11-12').progress).toBe(100);expect(taskCounts([task]).completed).toBe(0);expect(gridSummary([task,{...scheduleTask,id:'unknown'}],plan,'2026-11-12').progress).toBeNull();});

it('keeps registered round totals and exactly one original path with either task filter',()=>{
 const specs=[['第11回',46,1],['第12回',47,3],['第13回',49,4],['第14回',49,19]] as const;
 const tasks=specs.flatMap(([unit,total,open])=>Array.from({length:total},(_,i)=>{
  const title=i%2===0?'確認テストA':'練習問題';
  const category=i%2===0?'プリント':'予習シリーズ';
  return {...scheduleTask,unit,id:unit+'-'+i,category,title,materialName:category+' - '+title,
   status:i<open?'not_started' as const:'completed' as const};
 }));
 const priority=['第14回','第15回'],all=ganttRows(tasks,null,undefined,false,priority);
 const unfinished=ganttRows(tasks,null,undefined,true,priority);
 for(const [unit,total,open] of specs){
  for(const rows of [all,unfinished]){
   const group=rows.find(row=>row.kind==='unit'&&row.label===unit)!;
   expect(taskCounts(group.tasks)).toMatchObject({total,completed:total-open});
  }
  expect(all.filter(row=>row.task?.unit===unit)).toHaveLength(total);
  expect(unfinished.filter(row=>row.task?.unit===unit)).toHaveLength(open);
 }
 expect(all.filter(row=>row.kind==='unit').map(row=>row.label)).toEqual(['第14回','第15回','第13回','第12回','第11回']);
 expect(all.find(row=>row.kind==='unit'&&row.label==='第15回')?.tasks).toEqual([]);
 const displayed=all.filter(row=>row.task);
 expect(displayed.map(row=>row.task!.id).sort()).toEqual(tasks.map(task=>task.id).sort());
 for(const {task,depth} of displayed){
  expect(depth).toBe(3);
  const belonging=all.filter(row=>row.kind==='material'&&row.tasks.some(member=>member.id===task!.id));
  expect(belonging).toHaveLength(1);
  expect(JSON.parse(belonging[0].key).slice(1,3)).toEqual([task!.unit,task!.subject]);
 }
});
