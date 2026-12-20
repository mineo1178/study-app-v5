import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {writeJsonAtomic} from './manifest';

const pacificDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles',dateStyle:'short'});
const localLimit=19000;
const maxMetricsAge=30*60000;
export type ReadMode='normal'|'reduced'|'deferred'|'essential';
type Counter={day:string;reads:number};
type LocalCounter=Counter&{projectFloor?:number};
type ProjectCounter=Counter&{project:string;asOf:string;localAtSample:number};

async function localCounter<T>(path:string):Promise<T|null>{
 try{return JSON.parse(await readFile(path,'utf8')) as T;}
 catch(error){
  if(error instanceof SyntaxError||(error as NodeJS.ErrnoException).code==='ENOENT')return null;
  throw error;
 }
}

export async function readBudget(dir:string,project:string,now=Date.now()){
 const day=pacificDay.format(now);
 const path=resolve(dir,'READ_USAGE.json');
 const [local,remote]=await Promise.all([
  localCounter<LocalCounter>(path),localCounter<ProjectCounter>(resolve(dir,'PROJECT_READ_USAGE.json')),
 ]);
 let reads=local?.day===day&&Number.isSafeInteger(local.reads)&&local.reads>=0?local.reads:0;
 let writes=Promise.resolve();
 const remoteAge=remote?now-Date.parse(remote.asOf):Infinity;
 const sample=remote?.day===day&&remote.project===project&&Number.isSafeInteger(remote.reads)&&remote.reads>=0&&
  Number.isSafeInteger(remote.localAtSample)&&remote.localAtSample>=0&&remoteAge>=0?remote:null;
 const recordedFloor=local?.day===day && Number.isSafeInteger(local.projectFloor) && local.projectFloor!>=0?local.projectFloor!:0;
 const projectFloor=Math.max(recordedFloor,sample?.reads??0);
 return {
  mode(reserve=0):ReadMode{
   // A stale same-day cumulative sample remains a lower bound. A missing sample never authorizes optional full scans.
   const current=sample?sample.reads+Math.max(0,reads-sample.localAtSample):0;
   const projected=Math.max(projectFloor,current)+reserve;
   if(projected>=45000)return 'essential';
   if(projected>=37000||reads+reserve>=localLimit)return 'deferred';
   return projected>=30000||!sample||remoteAge>maxMetricsAge?'reduced':'normal';
  },
  async charge(count:number){
   reads+=count;
   const value={day,reads,projectFloor};
   writes=writes.then(()=>writeJsonAtomic(path,value));
   await writes;
  },
 };
}
