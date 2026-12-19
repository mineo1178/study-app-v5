import {afterEach,expect,it} from 'vitest';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readBudget} from '../scripts/schedule-sync/read-budget';

let directory:string;
afterEach(async()=>{if(directory)await rm(directory,{recursive:true,force:true});});

it('reserves shared project headroom and still limits background reads after a stale sample or the next Pacific day',async()=>{
 directory=await mkdtemp(join(tmpdir(),'study-read-budget-'));
 const now=Date.parse('2026-12-20T00:00:00Z');
 await writeFile(join(directory,'PROJECT_READ_USAGE.json'),JSON.stringify({
  project:'study-app-v5',day:'2026-12-19',asOf:new Date(now).toISOString(),reads:35000,localAtSample:0,
 }));
 let budget=await readBudget(directory,'study-app-v5',now);
 expect(budget.restrict(1900)).toBe(false);
 await budget.charge(100);
 expect(budget.restrict(1900)).toBe(true);
 budget=await readBudget(directory,'study-app-v5',now+60*60000);
 expect(budget.restrict(1900)).toBe(false);
 await budget.charge(18899);
 expect(budget.restrict(1)).toBe(true);
 budget=await readBudget(directory,'study-app-v5',now+8*3600000);
 expect(budget.restrict(1)).toBe(false);
});
