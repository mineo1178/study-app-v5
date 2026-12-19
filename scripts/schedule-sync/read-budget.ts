import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {writeJsonAtomic} from './manifest';

const pacificDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles',dateStyle:'short'});
const localLimit=19000;
const projectLimit=37000;
const maxMetricsAge=45*60000;
type Counter={day:string;reads:number};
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
  localCounter<Counter>(path),localCounter<ProjectCounter>(resolve(dir,'PROJECT_READ_USAGE.json')),
 ]);
 let reads=local?.day===day&&Number.isSafeInteger(local.reads)&&local.reads>=0?local.reads:0;
 let writes=Promise.resolve();
 const remoteAge=remote?now-Date.parse(remote.asOf):Infinity;
 const validRemote=remote?.day===day&&remote.project===project&&Number.isSafeInteger(remote.reads)&&remote.reads>=0&&
  Number.isSafeInteger(remote.localAtSample)&&remote.localAtSample>=0&&remoteAge>=0&&remoteAge<=maxMetricsAge;
 return {
  restrict(reserve=0){
   return reads+reserve>=localLimit||!!validRemote&&remote!.reads+Math.max(0,reads-remote!.localAtSample)+reserve>=projectLimit;
  },
  async charge(count:number){
   reads+=count;
   const value={day,reads};
   writes=writes.then(()=>writeJsonAtomic(path,value));
   await writes;
  },
 };
}
