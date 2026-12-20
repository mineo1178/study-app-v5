import {appendFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';

type Metrics = {
 status?:unknown; code?:unknown; versionId?:unknown; productionWrites?:unknown;
 taskQueryReads?:unknown; observedTaskChanges?:unknown; maxTaskLagSeconds?:unknown;
 reason?:unknown; replanDeferredMs?:unknown; replanRequest?:{status?:unknown}|null;
};

export async function recordSyncMetrics(dir:string,started:number,metrics:Metrics){
 const folder=resolve(dir,'metrics');
 await mkdir(folder,{recursive:true});
 const at=new Date(started).toISOString();
 const row={at,appVersion:"v1.89.58",durationMs:Date.now()-started,status:metrics.status,code:metrics.code,
  versionId:metrics.versionId,productionWrites:metrics.productionWrites??0,taskQueryReads:metrics.taskQueryReads??0,
  observedTaskChanges:metrics.observedTaskChanges??0,maxTaskLagSeconds:metrics.maxTaskLagSeconds??null,
  reason:metrics.reason,replanDeferredMs:metrics.replanDeferredMs,replanStatus:metrics.replanRequest?.status};
 await appendFile(resolve(folder,at.slice(0,10)+'.jsonl'),JSON.stringify(row)+'\n',{encoding:'utf8'});
}
