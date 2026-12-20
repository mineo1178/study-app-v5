import {afterEach,expect,it} from 'vitest';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readBudget} from '../scripts/schedule-sync/read-budget';

let directory:string;
afterEach(async()=>{if(directory)await rm(directory,{recursive:true,force:true});});

it('reserves shared quota headroom with staged cutoffs and keeps stale same-day samples as lower bounds',async()=>{
 directory=await mkdtemp(join(tmpdir(),'study-read-budget-'));
 const now=Date.parse('2026-12-20T00:00:00Z');
 await writeFile(join(directory,'PROJECT_READ_USAGE.json'),JSON.stringify({
  project:'study-app-v5',day:'2026-12-19',asOf:new Date(now).toISOString(),reads:29900,localAtSample:0,
 }));
 let budget=await readBudget(directory,'study-app-v5',now);
 expect(budget.mode(99)).toBe('normal');
 expect(budget.mode(100)).toBe('reduced');
 expect(budget.mode(7100)).toBe('deferred');
 expect(budget.mode(15100)).toBe('essential');
 await budget.charge(7100);
 budget=await readBudget(directory,'study-app-v5',now+60*60000);
 expect(budget.mode()).toBe('deferred');
 budget=await readBudget(directory,'study-app-v5',now+8*3600000);
 expect(budget.mode()).toBe('reduced');
 expect(budget.mode(19000)).toBe('deferred');
});

it('treats an unavailable or invalid project sample as reduced operation',async()=>{
 directory=await mkdtemp(join(tmpdir(),'study-read-budget-'));
 const now=Date.parse('2026-12-20T00:00:00Z');
 expect((await readBudget(directory,'study-app-v5',now)).mode()).toBe('reduced');
 await writeFile(join(directory,'PROJECT_READ_USAGE.json'),'{not-json');
 expect((await readBudget(directory,'study-app-v5',now)).mode()).toBe('reduced');
});

it('keeps project deferral across a runner restart and a downward metric correction until the quota day changes',async()=>{
 const now=Date.parse('2026-12-20T07:55:00Z');
 directory=await mkdtemp(join(tmpdir(),'study-read-budget-'));
 const metrics=join(directory,'PROJECT_READ_USAGE.json');
 const sample=(date:string,time:number,reads:number)=>writeFile(metrics,JSON.stringify({project:'study-app-v5',day:date,asOf:new Date(time).toISOString(),reads,localAtSample:0}));
 await sample('2026-12-19',now,37500);
 const before=await readBudget(directory,'study-app-v5',now);
 expect(before.mode()).toBe('deferred');
 await before.charge(6);
 await sample('2026-12-19',now+1000,36000);
 expect((await readBudget(directory,'study-app-v5',now+1000)).mode()).toBe('deferred');
 await sample('2026-12-20',now+600000,40);
 expect((await readBudget(directory,'study-app-v5',now+600000)).mode()).toBe('normal');
});
