import {createHash} from 'node:crypto';
import {access,mkdir,readFile} from 'node:fs/promises';
import {isAbsolute,resolve} from 'node:path';
import {deleteApp,initializeApp} from 'firebase/app';
import {doc,getDocFromServer,getFirestore,terminate,type Firestore} from 'firebase/firestore';
import {DEFAULT_CALENDAR,parseEventCalendar} from '../../src/planning/events';
import {validDay,type PlanningTask} from '../../src/planning/model';
import {getJstDay} from '../../src/review/model';
import {accountKey,canonical,parseSchedule,scheduleDigest} from '../../src/planning/schedule';
import {importSchedule,saveScheduleSyncState,scheduleCapacityRef,scheduleRoot,scheduleSyncRef,type SchedulePointer,type ScheduleSyncFence} from '../../src/planning/schedule-repository';
import {AUTO_SCHEDULE_ID,isScheduleSyncState} from '../../src/planning/schedule-sync-state';
import {mergeTutorSchedule,type SyncTask} from '../../src/planning/schedule-sync';
import {openScheduleAuth} from './auth';
import {publishReady,readReady,writeJsonAtomic} from './manifest';
import {detectReplan,handleReplan,replanSnapshot,trackedReplanRounds,tutorInput,validateTutorPlan,type PriorReport} from './replan';
import {reconcileWbs} from './wbs';
import {taskRegistryGeneration,taskRegistryRef} from '../../src/task-safety';
import {documentId,documentVersions,quotaPause,readDocuments,readFullTaskSet,readObservedTaskSet,readTaskCount,unpackFields,type TaskCache} from './task-reads';
import {taskObservations,type TaskObservations} from './task-observations';
import {readBudget} from './read-budget';
import {recordSyncMetrics} from './sync-metrics';
import {setTimeout as delay} from 'node:timers/promises';

type Config={project:string;family:string;uid:string;apiKey:string;integrationRoot:string;calendarFile?:string;wbsFile?:string;wbsObservedAt?:string};
type LiveTask=PlanningTask&{_writeVersion?:number;_deletion?:unknown};
const bindingPart=(v:unknown)=>typeof v==='string'&&/^[\w-]{1,128}$/.test(v);
const hash=(x:unknown)=>createHash('sha256').update(canonical(x)).digest('hex');
const reason=(error:unknown)=>error instanceof Error&&error.message.length<=160&&!/[\r\n]/.test(error.message)&&/[ぁ-龯]/.test(error.message)?error.message:'認証・通信または設定を確認してください。';
const errorCode=(error:unknown)=>{
 const code=(error as {code?:unknown}|null)?.code;
 return typeof code==='string'&&/^[\w/-]{1,80}$/.test(code)?code:null;
};

async function localJson<T>(path:string):Promise<T|null>{
 try{return JSON.parse(await readFile(path,'utf8')) as T;}
 catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw error;}
}

function confirmedCapacities(raw:unknown){
 if(raw===undefined)return {};
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('本番の日別学習枠の形式を確認してください。');
 const out:Record<string,number>={};
 for(const [day,minutes]of Object.entries(raw)){
  if(!validDay(day)||!Number.isInteger(minutes)||minutes<0||minutes>1440)throw Error('本番の日別学習枠の形式を確認してください。');
  out[day]=minutes;
 }
 return out;
}

async function readCalendar(config:Config){
 return config.calendarFile?parseEventCalendar((await readFile(config.calendarFile,'utf8')).replace(/^\uFEFF/,'')):DEFAULT_CALENDAR;
}

type Auth=Awaited<ReturnType<typeof openScheduleAuth>>;
type ObservedState={observer:TaskObservations; cache:TaskCache|null;lastFull:number;plan?:{versionId:string;digest:string;value:ReturnType<typeof parseSchedule>}};
async function synchronize(config:Config,stateDir:string,mode:string,db:Firestore,auth:Auth,tutorCli?:string,watch?:ObservedState){
  const {project,family,uid}=config;
  const {user,active}=auth;
  const owner={uid,active,binding:await accountKey(project,family,uid)};
  const root=scheduleRoot(db,family,uid);
  if(mode==='connect'){
   await getDocFromServer(root);
   console.log('対象アカウントで接続しました。採用状態を読めることを確認しました。');
   return true;
  }
  const scope={project,family,uid};
  const capacityRef=scheduleCapacityRef(db,family,uid);
  const budget=await readBudget(stateDir,project);
  const readMeta=async(...paths:string[])=>{
   await budget.charge(paths.length+1);
   return readDocuments(db,scope,await user.getIdToken(),paths);
  };
  const [head,rawState,capacity,ledger,registry]=await readMeta(
   root.path,scheduleSyncRef(db,family,uid).path,capacityRef.path,doc(root,'ledgers',AUTO_SCHEDULE_ID).path,
   taskRegistryRef(db,family).path,
  );
  const pointer=head as SchedulePointer|undefined;
  if(rawState&&!isScheduleSyncState(rawState))throw Error('本番同期状態の形式が不正です。');
  const previous=rawState??null;
  const observed=watch?await watch.observer.read():null;
  const hadCache=!!watch?.cache;
  const deferralPath=resolve(stateDir,'REPLAN_DEFERRAL.json');
  const deferral=await localJson<{since:number}>(deferralPath);
  const deferredSince=Number.isFinite(deferral?.since)&&deferral!.since>0?deferral!.since:null;
  let queryReads=0;
  const count=(reads:number)=>{queryReads+=reads;};
  async function monitorOnly(reason:string, waitingForReplan=false){
   const now=Date.now();
   const since=waitingForReplan?(deferredSince??now):null;
   if(since!==null&&deferredSince===null)await writeJsonAtomic(deferralPath,{since});
   const report={status:'monitoring',mode,at:new Date(now).toISOString(),productionWrites:0,versionId:pointer?.versionId??null,
    reason,taskQueryReads:queryReads,replanDeferredMs:since===null?null:Math.max(0,now-since)};
   await writeJsonAtomic(resolve(stateDir,'LAST_RUN.json'),report);
   return true;
  }
  const readMode=budget.mode();
  if(mode==='apply'&&(readMode==='essential'||readMode==='deferred'&&(!watch?.cache||!observed)))return monitorOnly('read-budget-'+readMode);
  const jstHour=(new Date().getUTCHours()+9)%24;
  const auditDue=!!watch&&jstHour>=6&&jstHour<22&&Date.now()-watch.lastFull>=7*86400000&&
   budget.mode(2*(watch.cache?.documents.length??0))==='normal';
  const loadedCache=await readObservedTaskSet(scope,await user.getIdToken(),auditDue?null:watch?.cache??null,observed,count,
   !watch||readMode==='normal'||readMode==='reduced'&&!watch.cache).catch(error=>{
    if(errorCode(error)==='task-reconcile-deferred')return null;
    throw error;
   });
  if(!loadedCache){
   if(queryReads)await budget.charge(queryReads+1);
   return monitorOnly('reconciliation-deferred');
  }
  const cache=loadedCache;
  const watchReads=observed?.changes.size??0;
  if(queryReads||watchReads)await budget.charge(queryReads+watchReads+1);
  if(watch){
   if(auditDue||!watch.cache)watch.lastFull=Date.now();
   watch.cache=cache;
   if(observed)watch.observer.accept(observed);
  }
  const now=Math.max(Date.now(),Date.parse(cache.readTime)),today=getJstDay(now);
  const affected=observed?.changes;
  const lags=cache.documents.filter(row=>affected?.has(documentId(row))).map(row=>Math.max(0,Math.floor((now-Date.parse(row.updateTime))/1000)));
  const observedTaskChanges=watchReads;
  const maxTaskLagSeconds=lags.length&&hadCache?Math.max(...lags):null;
  const asRows=(snapshot:TaskCache)=>snapshot.documents.map(row=>({id:documentId(row),raw:unpackFields(db,row.fields) as LiveTask,row}));
  const stamps=hash(documentVersions(cache));
  async function verifiedTasks(){
   await budget.charge(cache.documents.length+1);
   const full=await readFullTaskSet(scope,await user.getIdToken());
   count(Math.max(1,full.documents.length));
   return full;
  }
  async function tasksStillCurrent(){
   if(watch){
    const latest=await watch.observer.read(0);
    if(!observed||!latest||latest.generation!==observed.generation||
       canonical(latest.ids)!==canonical(cache.documents.map(documentId).sort()))return false;
    // Check authoritative membership cheaply before acting. The adoption transaction still verifies task contents and registry generation.
    const aggregateReads=Math.max(1,Math.ceil(cache.documents.length/1000));
    await budget.charge(1+aggregateReads);
    count(aggregateReads);
    return await readTaskCount(scope,await user.getIdToken())===cache.documents.length;
   }
   return hash(documentVersions(await verifiedTasks()))===stamps;
  }
  const [calendar,wbsRaw]=await Promise.all([readCalendar(config),config.wbsFile?readFile(config.wbsFile,'utf8'):null]);
  const apply=mode==='apply';
  const reportPath=resolve(stateDir,'LATEST_DIFF.json');
  const priorReport=await localJson<PriorReport&{source?:{sha256:string};inputKey?:string;planningKey?:string}>(reportPath);
  let manifestError:unknown;
  const ready=await readReady(config.integrationRoot,now).catch(error=>{manifestError=error;return null;});
  const planningKey=hash({scope,today,tutorCli,pointer,previous,ledger,registry,capacity,calendar,wbsRaw,source:ready?.manifest});
  const inputKey=hash({planningKey,stamps});
  if(apply&&!manifestError&&priorReport?.inputKey===inputKey){
   const report={status:'ok',mode,at:new Date(now).toISOString(),productionWrites:0,versionId:pointer?.versionId??null,
    replanSkipped:true,taskQueryReads:queryReads,observedTaskChanges,maxTaskLagSeconds};
   if(deferredSince!==null)await writeJsonAtomic(deferralPath,{since:0});
   await writeJsonAtomic(resolve(stateDir,'LAST_RUN.json'),report);
   console.log(JSON.stringify(report));
   return;
  }
  const planCache=watch?.plan;
  const planMatches=!!pointer&&planCache?.versionId===pointer.versionId&&planCache?.digest===pointer.digest;
  const projectedMode=budget.mode(50);
  if(apply&&(projectedMode==='deferred'||projectedMode==='essential'))return monitorOnly('replan-deferred',true);
  const [saved]=pointer&&!planMatches?await readMeta(doc(root,'plans',pointer.versionId).path):[];
  const current=planMatches?planCache!.value:saved?parseSchedule(JSON.stringify(saved.plan)):null;
  if(pointer&&(!current||current.accountBinding!==owner.binding||current.planId!==pointer.planId||
     current.revision!==pointer.revision||!planMatches&&await scheduleDigest(current)!==pointer.digest)){
   throw Error('現在の採用計画・digest・認証アカウントが一致しません。');
  }
  if(watch)watch.plan=pointer&&current?{versionId:pointer.versionId,digest:pointer.digest,value:current}:undefined;
  const allRows=asRows(cache);
  const rows=allRows.filter(row=>!row.raw._deletion),deletedRows=new Map(allRows.filter(row=>row.raw._deletion).map(row=>[row.id,row.raw]));
  const deletedTasks=new Map([...deletedRows].map(([id,raw])=>[id,{...raw,id,history:raw.history??[]}]));
  const tasks=rows.map(({id,raw,row}):SyncTask=>({task:{...raw,id,history:raw.history??[]},updatedAt:Date.parse(row.updateTime),createdAt:Date.parse(row.createTime)}));
  const rawTasks=new Map(rows.map(r=>[r.id,r.raw]));
  const wbs=wbsRaw===null?undefined:reconcileWbs(wbsRaw,tasks,Date.parse(config.wbsObservedAt!));
  const fence:ScheduleSyncFence={
   pointer:pointer??null,previous,next:{
    schemaVersion:1,status:'pending',syncedAt:previous?.syncedAt??null,versionId:pointer?.versionId??null,
    unplaced:previous?.unplaced??0,waiting:0,conflicts:0,reasons:['公開済み計画の更新待ち'],
    source:null,appliedTaskIds:[],waitingTaskIds:[],
   },capacities:capacity??null,taskDigests:new Map(),taskGeneration:taskRegistryGeneration(registry),
  };
  let result:ReturnType<typeof mergeTutorSchedule>|undefined;
  let mergedPointer=pointer??null;
  try{
   if(manifestError)throw manifestError;
   if(ready){
    result=mergeTutorSchedule({...ready,current,previous,tasks,deletedTasks,binding:owner.binding,now,today,
     calendar,confirmedCapacities:confirmedCapacities(capacity?.capacities),autoRevision:Number(ledger?.revision??0),
     targetRounds:ready.manifest.rounds});
   }
  }catch(error){
   manifestError=error;
   fence.next={...previous??fence.next,status:'error',versionId:pointer?.versionId??null,reasons:[reason(error)]};
  }
  const currentItems=new Map(current?.items.map(item=>[item.taskId,item]));
  const snapshot=tasks.map(({task,createdAt,updatedAt})=>({taskId:task.id,unit:task.unit,subject:task.subject,category:task.category,materialName:task.materialName,title:task.title,status:task.status,createdAt,updatedAt,
   ...replanSnapshot(task,current,currentItems.get(task.id),today,calendar)}));
  const oldSnapshots=new Map(priorReport?.snapshot?.map(r=>[r.taskId,r]));
  const changedTasks=snapshot.filter(r=>{const old=oldSnapshots.get(r.taskId);return old&&(old.updatedAt!==r.updatedAt||old.status!==r.status);});
  const newlyRegistered=snapshot.filter(r=>priorReport?.snapshot?!oldSnapshots.has(r.taskId):r.createdAt>(ready?.observedAt??now));
  const previousRounds=new Set(priorReport?.snapshot?.map(r=>r.unit)??snapshot.filter(r=>!newlyRegistered.includes(r)).map(r=>r.unit));
  const newRounds=[...new Set(newlyRegistered.map(r=>r.unit))].filter(unit=>!previousRounds.has(unit));
  const replanEvents=detectReplan(snapshot,priorReport,newlyRegistered,newRounds,now);
  const taskHashes=()=>Object.fromEntries(rows.map(r=>[r.id,hash(r.raw)]));
  let productionWrites=0;
  if(result){
   fence.next=result.state;
   if(result.plan&&apply){
    const projected=budget.mode(2*(rows.length+result.archived.length)+30);
    if(projected==='deferred'||projected==='essential')return monitorOnly('adoption-deferred',true);
    const auditId=result.plan.planId+'--r'+result.plan.revision+'-'+now;
    const before={at:new Date(now).toISOString(),pointer:pointer??null,taskHashes:taskHashes()};
    await writeJsonAtomic(resolve(stateDir,auditId+'.before.json'),before);
    fence.taskDigests=new Map([...rawTasks].map(([id,task])=>[id,canonical(task)]));
    fence.archivedTaskDigests=new Map(result.archived.map(id=>[id,canonical(deletedRows.get(id))]));
    try{
     const [tasksUnchanged,freshReady,freshCalendar,freshWbs]=await Promise.all([
      tasksStillCurrent(),readReady(config.integrationRoot),readCalendar(config),
      config.wbsFile?readFile(config.wbsFile,'utf8'):null,
     ]);
     if(getJstDay(Date.now())!==today||!tasksUnchanged||
        canonical(freshReady?.manifest)!==canonical(ready?.manifest)||canonical(calendar)!==canonical(freshCalendar)||wbsRaw!==freshWbs){
      throw Error('同期中に課題またはWBSが更新されました。最新状態から再照合してください。');
     }
     await budget.charge(2*(fence.taskDigests.size+(fence.archivedTaskDigests?.size??0))+12);
     await importSchedule(db,family,owner,result.plan,fence);
    }
    catch(error){
     const details=error instanceof Error?error.message.replace(/[\r\n]+/g,' ').replace(/[A-Za-z0-9_-]{70,}/g,'[ID]').slice(0,220):'';
     await writeJsonAtomic(resolve(stateDir,'LAST_TRANSACTION_ERROR.json'),{at:new Date().toISOString(),code:errorCode(error),details});
     throw error;
    }
    productionWrites=4;
    const afterRead=await readMeta(root.path);
    const [after]=afterRead;
    const updatedPointer=after as SchedulePointer|undefined;
    const [version]=updatedPointer?await readMeta(doc(root,'plans',updatedPointer.versionId).path):[];
    const stored=version?parseSchedule(JSON.stringify(version.plan)):null;
    const matches=!!stored&&updatedPointer?.versionId===result.state.versionId&&
     await scheduleDigest(stored)===await scheduleDigest(result.plan)&&updatedPointer?.digest===await scheduleDigest(stored);
    await writeJsonAtomic(resolve(stateDir,auditId+'.after.json'),{at:new Date().toISOString(),updatedPointer,
     checkedTaskCount:fence.taskDigests.size+(fence.archivedTaskDigests?.size??0),taskCollectionWritten:false,matches});
    if(!matches)throw Error('保存後の本番revisionの照合が必要です。');
    mergedPointer=updatedPointer??null;
    if(watch&&updatedPointer&&stored)watch.plan={versionId:updatedPointer.versionId,digest:updatedPointer.digest,value:stored};
   }else if(!result.plan&&apply&&await saveScheduleSyncState(db,family,owner,fence))productionWrites=1;
  }else if(apply&&!manifestError&&!previous&&await saveScheduleSyncState(db,family,owner,fence))productionWrites=1;
  if(apply&&!productionWrites&&budget.mode()==='reduced'&&priorReport?.planningKey===planningKey&&!replanEvents.length)return monitorOnly('optional-replan-deferred',true);
  const tracked=await trackedReplanRounds(stateDir,priorReport,replanEvents);
  const replanRounds=[...new Set([...tracked,...tasks.flatMap(({task})=>
   task.status!=='completed'||currentItems.get(task.id)?.tutor?.steps.length||currentItems.get(task.id)?.tutor?.remaining?.length?[task.unit]:[])])].sort();
  const replanInput={current:productionWrites===4?result!.plan:current,previous:result?.state??previous,
    tasks,deletedTasks,calendar,wbs:wbs?.plans,binding:owner.binding,today,observedAt:now,confirmedCapacities:confirmedCapacities(capacity?.capacities),
    autoRevision:Math.max(Number(ledger?.revision??0),productionWrites===4?result?.plan?.revision??0:0)};
  const evaluation=tutorInput(replanInput,replanRounds);
  const checkedWbs=!apply&&wbs&&(evaluation.placements.length>0||evaluation.calendarChanged)
   ?validateTutorPlan(replanInput,evaluation,evaluation.placements,ready?.source.planId??current?.planId??AUTO_SCHEDULE_ID,
    Math.max(ready?.source.revision??0,previous?.source?.revision??0,current?.revision??0)+1,now)
   :null;
  const request=apply?await handleReplan({root:config.integrationRoot,stateDir,executable:tutorCli,events:replanEvents,
   rounds:replanRounds,source:ready?.source,input:replanInput,available:evaluation,
   stillCurrent:async()=>{
    const [[freshHead,freshCapacity],tasksUnchanged,latestReady,freshCalendar,freshWbs]=await Promise.all([
     readMeta(root.path,capacityRef.path),
     tasksStillCurrent(),readReady(config.integrationRoot),readCalendar(config),
     config.wbsFile?readFile(config.wbsFile,'utf8'):null,
    ]);
    return getJstDay(Date.now())===today&&canonical(freshHead??null)===canonical(mergedPointer)&&
     canonical(freshCapacity)===canonical(capacity)&&canonical(latestReady?.manifest)===canonical(ready?.manifest)&&
     tasksUnchanged&&canonical(calendar)===canonical(freshCalendar)&&wbsRaw===freshWbs;
   },
  }):null;
  const replanRequest=request&&'duplicate' in request?null:request;
  const report={checkedAt:new Date(now).toISOString(),mode,productionWrites,taskQueryReads:queryReads,
   ...(!manifestError&&!productionWrites?{inputKey,planningKey}:{}),
   currentVersionId:productionWrites===4?result?.state.versionId:pointer?.versionId??null,
   source:ready?.manifest??null,state:result?.state??(manifestError?fence.next:previous??fence.next),minutes:result?.minutes??{},
   newRounds,newlyRegistered,changedTasks,unplaced:result?.unplaced??[],classifications:result?.classifications??[],
   replan:result?.classifications.filter(r=>['unplaced','waiting','held'].includes(r.outcome))??[],snapshot,replanEvents,replanRequest,replanRounds,
   wbs:wbs?{...wbs.report,events:calendar.events.filter(event=>!event.cancelled).length,seedValidated:!!checkedWbs,
    plannedSteps:evaluation.placements.reduce((sum,placement)=>sum+placement.days.length,0)+evaluation.options.reduce((sum,option)=>sum+option.kept.length,0)}:null,
   replanEvaluation:{id:evaluation.fingerprint,capacities:evaluation.capacities,available:evaluation.data.available,
    eligibleTasks:evaluation.eligibleTasks,capacityDays:evaluation.capacityDays,placeable:evaluation.placements.length,tasks:evaluation.diagnostics,
    ...(!apply?{changes:checkedWbs?.candidate.items.map(item=>({
     taskId:item.taskId,unit:item.unit,before:currentItems.get(item.taskId)?.tutor?.steps??[],after:item.tutor?.steps??[],
    }))??[]}:{}),
   },
  };
  if(apply&&(!priorReport||productionWrites>0||newlyRegistered.length||changedTasks.length||replanEvents.length||replanRequest||priorReport.source?.sha256!==ready?.manifest.sha256)){
   const history=resolve(stateDir,'reports');
   await mkdir(history,{recursive:true});
   await writeJsonAtomic(resolve(history,report.checkedAt.replace(/[:.]/g,'-')+'.json'),report);
  }
  await writeJsonAtomic(apply?reportPath:resolve(stateDir,'LATEST_CHECK.json'),report);
  if(apply&&!manifestError&&deferredSince!==null)await writeJsonAtomic(deferralPath,{since:0});
  await writeJsonAtomic(resolve(stateDir,apply?'LAST_RUN.json':'LAST_CHECK.json'),{status:manifestError?'error':'ok',at:report.checkedAt,mode,
   replanDeferredMs:apply&&!manifestError&&deferredSince!==null?Math.max(0,now-deferredSince):null,
   productionWrites,taskQueryReads:queryReads,observedTaskChanges,maxTaskLagSeconds,versionId:report.currentVersionId,replanRequest,...(manifestError?{reason:reason(manifestError)}:{})});
  console.log(JSON.stringify({status:report.state.status,version:report.currentVersionId,productionWrites,
   applied:result?.changed.length??0,unplaced:report.state.unplaced,waiting:report.state.waiting,conflicts:report.state.conflicts,replanRequest}));
  if(manifestError)process.exitCode=1;
  return !manifestError;
}

async function main(){
 const [mode,path,...args]=process.argv.slice(2);
 if(mode==='publish'&&path&&args.length>=3){
  const [candidate,observedAt,...rounds]=args;
  const manifest=await publishReady(path,candidate,observedAt,rounds);
  console.log(JSON.stringify({status:manifest.status,planId:manifest.planId,revision:manifest.revision,sha256:manifest.sha256}));
  return;
 }
 if(!path||!['connect','check','apply','watch'].includes(mode)||process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST){
  throw Error('同期には設定ファイルと connect・check・apply・watch のいずれかを指定してください。');
 }
 const config=await localJson<Config>(path);
 if(!config||config.project!=='study-app-v5'||!bindingPart(config.family)||!bindingPart(config.uid)||
    !/^AIza[\w-]{30,}$/.test(config.apiKey)||!isAbsolute(config.integrationRoot)||config.calendarFile!==undefined&&(typeof config.calendarFile!=='string'||!isAbsolute(config.calendarFile))){
  throw Error('本番project・対象家族・既存利用者の同期設定を確認してください。');
 }
 if(config.wbsFile!==undefined&&(!isAbsolute(config.wbsFile)||typeof config.wbsObservedAt!=='string'||
   !Number.isFinite(Date.parse(config.wbsObservedAt))||Date.parse(config.wbsObservedAt)>Date.now())){
  throw Error('家庭教師WBSの絶対パスと、根拠にした本番読取時刻を確認してください。');
 }
 const stateDir=resolve(config.integrationRoot,'04_private','schedule-sync');
 const tutorCli=args[0];
 if(tutorCli&&(!isAbsolute(tutorCli)||!/\.exe$/i.test(tutorCli)))throw Error('家庭教師CLIは実行ファイルの絶対パスを指定してください。');
 const quotaPath=resolve(stateDir,'READ_BACKOFF.json');
 const scope=config.project+'/'+config.family+'/'+config.uid;
 const persistent=mode==='watch';
 const stopFile=resolve(stateDir,'SYNC_STOP');
 const stopRequested=()=>access(stopFile).then(()=>true,error=>{
  if((error as NodeJS.ErrnoException).code==='ENOENT')return false;
  throw error;
 });
 async function waitForNext(at:number){
  while(at>Date.now()&&!await stopRequested())await delay(Math.min(at-Date.now(),10000));
 }
 const record=(at:number,result:Parameters<typeof recordSyncMetrics>[2])=>recordSyncMetrics(stateDir,at,result).catch(error=>{
  console.error(errorCode(error)??'',reason(error));
 });
 const operation=persistent?'apply':mode;
 const app=initializeApp({apiKey:config.apiKey,projectId:config.project},'study-schedule-sync');
 const db=getFirestore(app);
 let watching:ObservedState|undefined;
 let quotaUntil=0;
 let previousStart=0;
 try{
  const auth=await openScheduleAuth(app,resolve(stateDir,'auth.dpapi'),config.uid,mode==='connect');
  do{
   const started=Date.now();
   if(persistent&&await stopRequested())return;
   const backoff=await localJson<{failures:number;until:number;scope:string}>(quotaPath);
   const previousFailures=backoff?.scope===scope&&Number.isInteger(backoff.failures)&&backoff.failures>=0?backoff.failures:0;
   quotaUntil=Math.max(quotaUntil,previousFailures?backoff!.until:0);
   if(mode!=='connect'&&quotaUntil>started){
    if(!persistent)return;
    await record(started,{status:'deferred',reason:'quota-backoff'});
    // An OS resume can wake this timer early. Recheck the persisted deadline before reading.
    await waitForNext(Math.min(quotaUntil,started+900000));
    continue;
   }
   try{
    if(watching&&started-previousStart>1800000){watching.observer.stop();watching=undefined;}
    if(persistent&&!watching){
     const bootMode=(await readBudget(stateDir,config.project)).mode();
     if(bootMode==='deferred'||bootMode==='essential'){
      const status={status:'monitoring',mode:operation,at:new Date(started).toISOString(),productionWrites:0,reason:'watch-start-deferred-'+bootMode};
      await writeJsonAtomic(resolve(stateDir,'LAST_RUN.json'),status);
      await record(started,status);
      await waitForNext(started+900000);
      continue;
     }
     watching={observer:taskObservations(db,config.family),cache:null,lastFull:0};
    }
    previousStart=started;
    const ok=await synchronize(config,stateDir,operation,db,auth,tutorCli,watching);
    if(ok&&previousFailures)await writeJsonAtomic(quotaPath,{scope,failures:0,until:0});
    if(operation==='apply'){
     const last=await localJson<Parameters<typeof recordSyncMetrics>[2]>(resolve(stateDir,'LAST_RUN.json'));
     if(last)await recordSyncMetrics(stateDir,started,last);
    }
   }catch(error){
    watching?.observer.stop();
    watching=undefined;
    const paused=quotaPause(error,previousFailures,Date.now());
    if(paused){
     quotaUntil=paused.until;
     await writeJsonAtomic(quotaPath,{scope,...paused});
    }
    const failure={status:'error',at:new Date().toISOString(),mode,code:errorCode(error),reason:reason(error)};
    await writeJsonAtomic(resolve(stateDir,mode==='check'?'LAST_CHECK.json':'LAST_RUN.json'),failure);
    if(operation==='apply')await recordSyncMetrics(stateDir,started,failure);
    if(!persistent)throw error;
    console.error(errorCode(error)??'',reason(error));
   }
   if(persistent)await waitForNext(started+900000);
  }while(persistent);
 }finally{watching?.observer.stop();await terminate(db);await deleteApp(app);}
}

void main().catch(error=>{console.error(errorCode(error)??'',reason(error));process.exitCode=1;});
