import {afterEach,describe,expect,it,vi} from 'vitest';
import {documentId,readObservedTaskSet,readTaskCount,quotaPause,type TaskDocument} from '../scripts/schedule-sync/task-reads';

const scope={project:'demo-study-v182',family:'sandbox',uid:'member'};
const root='projects/demo-study-v182/databases/(default)/documents/families/sandbox/tasks/';
const first='2026-12-19T22:00:00.000001Z',second='2026-12-19T22:00:00.000002Z';
const readTime='2026-12-19T22:00:00.000009Z';
const row=(id:string,time:string,fields:TaskDocument['fields']={}):TaskDocument=>({
 name:root+id,createTime:first,updateTime:time,fields,
});
const reply=(data:unknown)=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
const changes=(...ids:string[])=>new Map(ids.map((id,i)=>[id,i+1]));
afterEach(()=>vi.unstubAllGlobals());

describe('Windows task read recovery',()=>{
 it('checks collection membership with a validated count response',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(reply([{result:{aggregateFields:{taskCount:{integerValue:'5000'}}}}]))
   .mockResolvedValueOnce(reply([{readTime}]));
  vi.stubGlobal('fetch',fetcher);
  await expect(readTaskCount(scope,'test')).resolves.toBe(5000);
  expect(String(fetcher.mock.calls[0][0])).toMatch(/:runAggregationQuery$/);
  await expect(readTaskCount(scope,'test')).rejects.toThrow(/課題総数/);
 });

 it('loads simultaneous and late old-client updates without relying on a timestamp field',async()=>{
  const fetcher=vi.fn(async()=>reply([
   {found:row('one',second),readTime},{found:row('two',second),readTime},
  ]));
  vi.stubGlobal('fetch',fetcher);
  const prior={readTime,documents:[row('one',first)]};
  const next=await readObservedTaskSet(scope,'test',prior,{generation:2,ids:['one','two'],changes:changes('one','two')},vi.fn());
  expect(next.documents.map(record=>[documentId(record),record.updateTime])).toEqual([['one',second],['two',second]]);
  expect(fetcher).toHaveBeenCalledTimes(1);
 });

 it('recovers once from an interrupted delta, retaining the previous snapshot until a full query succeeds',async()=>{
  const before={readTime,documents:[row('one',first),row('gone',first)]};
  const fetcher=vi.fn().mockRejectedValueOnce(Error('interrupted'))
   .mockResolvedValueOnce(reply([{document:row('one',second),readTime}]));
  vi.stubGlobal('fetch',fetcher);
  const next=await readObservedTaskSet(scope,'test',before,{generation:2,ids:['one'],changes:changes('gone','one')},vi.fn());
  expect(next.documents).toEqual([row('one',second)]);
  expect(before.documents).toHaveLength(2);
  expect(fetcher.mock.calls.map(([url])=>url.split(':').at(-1))).toEqual(['batchGet','runQuery']);
 });

 it('keeps the previous cache on a failed delta when the daily budget defers full scans',async()=>{
  const fetcher=vi.fn().mockRejectedValueOnce(Error('temporarily offline'));
  vi.stubGlobal('fetch',fetcher);
  const before={readTime,documents:[row('one',first)]};
  await expect(readObservedTaskSet(scope,'test',before,{generation:1,ids:['one'],changes:changes('one')},vi.fn(),false)).rejects.toMatchObject({code:'task-reconcile-deferred'});
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(before.documents).toEqual([row('one',first)]);
 });

 it('treats a missing snapshot after restart or corruption as a cold scan and avoids another read for no changes',async()=>{
  const fetcher=vi.fn(async()=>reply([{document:row('one',first),readTime}]));
  vi.stubGlobal('fetch',fetcher);
  const observer={generation:0,ids:['one'],changes:changes()};
  const restored=await readObservedTaskSet(scope,'test',null,observer,vi.fn());
  const repeat=await readObservedTaskSet(scope,'test',restored,observer,vi.fn());
  expect(repeat).toEqual(restored);
  expect(fetcher).toHaveBeenCalledTimes(1);
 });

 it('honors retry-after without attempting a second request on a 429',async()=>{
  const fetcher=vi.fn(async()=>new Response('{}',{status:429,headers:{'Retry-After':'1800'}}));
  vi.stubGlobal('fetch',fetcher);
  const before={readTime,documents:[row('one',first)]};
  const attempted=readObservedTaskSet(scope,'test',before,{generation:1,ids:['one'],changes:changes('one')},vi.fn());
  await expect(attempted).rejects.toMatchObject({code:'resource-exhausted',retryAfter:'1800'});
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(quotaPause({code:'resource-exhausted',retryAfter:'1800'},0,100)).toEqual({failures:1,until:1800100});
  expect(quotaPause({code:'resource-exhausted'},99,100)).toEqual({failures:8,until:14400100});
 });
});
