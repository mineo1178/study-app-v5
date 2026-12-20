import {Bytes,doc,GeoPoint,Timestamp,type Firestore} from 'firebase/firestore';
import type {ObservedTasks} from './task-observations';

type Value = {
 nullValue?:null|'NULL_VALUE'; booleanValue?:boolean; integerValue?:string; doubleValue?:number|string;
 timestampValue?:string; stringValue?:string; bytesValue?:string; referenceValue?:string;
 geoPointValue?:{latitude:number;longitude:number}; arrayValue?:{values?:Value[]}; mapValue?:{fields?:Fields};
};
type Fields = Record<string,Value>;
export type TaskDocument = {name:string;createTime:string;updateTime:string;fields?:Fields};
type Row = {readTime?:string;document?:TaskDocument};
type Scope = {project:string;family:string;uid:string};
export type TaskCache = {readTime:string;documents:TaskDocument[]};
type BatchRow = {found?:TaskDocument;missing?:string;readTime?:string};
const oneDay = 86400000;

function preciseTime(value:string){
 const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/.exec(value);
 if (!match || !Number.isFinite(Date.parse(value))) throw Error('Firestoreの取得時刻が不正です。');
 return match[1]+'.'+(match[2]??'').padEnd(9,'0')+'Z';
}
function unpack(db:Firestore,value:Value):unknown{
 if ('nullValue' in value) return null;
 if ('booleanValue' in value) return value.booleanValue;
 if ('integerValue' in value) return Number(value.integerValue);
 if ('doubleValue' in value) return Number(value.doubleValue);
 if ('timestampValue' in value) {
  const time=preciseTime(value.timestampValue!);
  return new Timestamp(Date.parse(time.slice(0,19)+'Z')/1000,Number(time.slice(20,-1)));
 }
 if ('stringValue' in value) return value.stringValue;
 if ('bytesValue' in value) return Bytes.fromBase64String(value.bytesValue!);
 if (value.referenceValue) {
  const prefix='projects/'+db.app.options.projectId+'/databases/(default)/documents/';
  if(!value.referenceValue.startsWith(prefix))throw Error('別のFirestoreへの参照を確認してください。');
  return doc(db,value.referenceValue.slice(prefix.length));
 }
 if (value.geoPointValue) return new GeoPoint(value.geoPointValue.latitude,value.geoPointValue.longitude);
 if (value.arrayValue) return (value.arrayValue.values??[]).map(item=>unpack(db,item));
 if (value.mapValue) return unpackFields(db,value.mapValue.fields);
 throw Error('課題データに未対応のFirestore型があります。');
}
export const unpackFields=(db:Firestore,fields?:Fields)=>Object.fromEntries(Object.entries(fields??{}).map(([key,value])=>[key,unpack(db,value)]));
export const documentId=(document:TaskDocument)=>document.name.split('/').at(-1)!;

const quotaError=(status:number,headers:Headers)=>Object.assign(
 Error('Firestoreの読み取りに失敗しました。HTTP '+status),
 {code:status===429?'resource-exhausted':'firestore-http-'+status,retryAfter:headers.get('Retry-After')},
);
async function firestoreRead<T>(scope:Scope,token:string,suffix:string,body:unknown){
 const base='https://firestore.googleapis.com/v1/projects/'+scope.project+'/databases/(default)/documents';
 const response=await fetch(base+suffix,{
  method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:JSON.stringify(body),signal:AbortSignal.timeout(25000),
 });
 if(!response.ok)throw quotaError(response.status,response.headers);
 return await response.json() as T;
}
const documentsPath=(scope:Scope)=>'projects/'+scope.project+'/databases/(default)/documents/';
const collectionPath=(scope:Scope)=>'families/'+scope.family+'/tasks/';
const batchGet=(scope:Scope,token:string,paths:string[])=>
 firestoreRead<BatchRow[]>(scope,token,':batchGet',{documents:paths.map(path=>documentsPath(scope)+path)});
export async function readDocuments(db:Firestore,scope:Scope,token:string,paths:string[]){
 const rows=await batchGet(scope,token,paths);
 const byPath=new Map(rows.map(row=>[row.found?.name??row.missing,row.found]));
 return paths.map(path=>{
  const reference=documentsPath(scope)+path;
  if(!byPath.has(reference))throw Error('Firestoreの同期設定または採用状態を確認できません。');
  const found=byPath.get(reference);
  return found?unpackFields(db,found.fields):undefined;
 });
}
function validatedTasks(scope:Scope,rows:Row[]):TaskCache{
 const readTime=rows.flatMap(row=>row.readTime?[preciseTime(row.readTime)]:[]).sort().at(-1);
 if(!readTime)throw Error('Firestoreの取得時点を確認できません。');
 const prefix=documentsPath(scope)+collectionPath(scope);
 const documents=rows.flatMap(row=>row.document?[row.document]:[]);
 for(const item of documents){
  const id=item.name.slice(prefix.length);
  if(!item.name.startsWith(prefix)||!id||id.includes('/')||preciseTime(item.updateTime)>readTime||preciseTime(item.createTime)>preciseTime(item.updateTime))
   throw Error('Firestoreの課題取得範囲を確認してください。');
 }
 return {readTime,documents:documents.sort((a,b)=>a.name.localeCompare(b.name))};
}
export async function readTaskCount(scope:Scope,token:string){
 const rows=await firestoreRead<{result?:{aggregateFields?:{taskCount?:Value}}}[]>(scope,token,'/families/'+scope.family+':runAggregationQuery',{
  structuredAggregationQuery:{structuredQuery:{from:[{collectionId:'tasks'}]},aggregations:[{alias:'taskCount',count:{}}]},
 });
 const value=rows.find(row=>row.result)?.result?.aggregateFields?.taskCount?.integerValue;
 const total=value===undefined?NaN:Number(value);
 if(!Number.isSafeInteger(total)||total<0)throw Error('Firestoreの課題総数を確認できません。');
 return total;
}
export async function readFullTaskSet(scope:Scope,token:string){
 const rows=await firestoreRead<Row[]>(scope,token,'/families/'+scope.family+':runQuery',{structuredQuery:{from:[{collectionId:'tasks'}]}});
 return validatedTasks(scope,rows);
}
export async function readObservedTaskSet(scope:Scope,token:string,prior:TaskCache|null,observed:ObservedTasks|null,count:(reads:number)=>void,allowFull=true){
 if(prior&&observed){
  const docs=new Map(prior.documents.map(row=>[documentId(row),row]));
  const ids=new Set(observed.ids);
  const changed=[...observed.changes.keys()].filter(id=>ids.has(id));
  if(observed.ids.every(id=>docs.has(id)||observed.changes.has(id))){
   try{
    let readTime=prior.readTime;
    for(let offset=0;offset<changed.length;offset+=100){
     const batch=changed.slice(offset,offset+100);
     count(batch.length);
     const rows=await batchGet(scope,token,batch.map(id=>collectionPath(scope)+id));
     const fresh=validatedTasks(scope,rows.map(row=>({document:row.found,readTime:row.readTime})));
     if(fresh.documents.length!==batch.length||new Set(fresh.documents.map(documentId)).size!==batch.length||
        fresh.documents.some(row=>!batch.includes(documentId(row))))throw Error('監視と課題の取得結果が一致しません。');
     for(const row of fresh.documents)docs.set(documentId(row),row);
     if(fresh.readTime>readTime)readTime=fresh.readTime;
    }
    for(const id of observed.changes.keys())if(!ids.has(id))docs.delete(id);
    return {readTime,documents:[...docs.values()].sort((a,b)=>a.name.localeCompare(b.name))};
   }catch(error){
    if(quotaPause(error,0,Date.now()))throw error;
   }
  }
 }
 if(!allowFull)throw Object.assign(Error('読み取り予算のため全件照合を保留しました。'),{code:'task-reconcile-deferred'});
 const full=await readFullTaskSet(scope,token);
 count(Math.max(1,full.documents.length));
 return full;
}
export const documentVersions=(cache:TaskCache)=>cache.documents.map(item=>[item.name,item.updateTime]);

export function quotaPause(error:unknown,previousFailures:number,now:number){
 const {code,retryAfter}=(error??{}) as {code?:unknown;retryAfter?:string|null};
 if(code!=='resource-exhausted'&&code!=='firestore/resource-exhausted')return null;
 const failures=Math.min(previousFailures+1,8);
 const remote=retryAfter?.trim();
 const requested=remote && /^\d+$/.test(remote)?Number(remote)*1000:(remote?Date.parse(remote)-now:0);
 const delay=Math.max(Math.min(oneDay,requested||0),Math.min(4*3600000,900000*2**(failures-1)));
 return {failures,until:now+delay};
}
