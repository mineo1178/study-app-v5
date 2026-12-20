import {appendFile,mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {isAbsolute,join} from 'node:path';

const stateDir=process.argv[2];
if(!stateDir||!isAbsolute(stateDir)||process.platform!=='win32')throw Error('Windows同期の非公開状態ディレクトリを指定してください。');
const project='study-app-v5';
const cli=createRequire(join(process.env.APPDATA,'npm/node_modules/firebase-tools/package.json'));
const account=cli('./lib/auth').getGlobalDefaultAccount();
if(!account?.tokens?.refresh_token)throw Error('Cloud Monitoringを閲覧できるFirebase CLIアカウントが必要です。');
const {setRefreshToken,getAccessToken}=cli('./lib/apiv2');
setRefreshToken(account.tokens.refresh_token);
const now=Date.now();
const token=await getAccessToken();
const metricsHeaders={Authorization:'Bearer '+token};
const timeZone='America/Los_Angeles';
const format=new Intl.DateTimeFormat('sv-SE',{timeZone,dateStyle:'short'});
const day=format.format(now);
let start=Math.floor(now/3600000)*3600000;
while(format.format(start-3600000)===day)start-=3600000;
const params=new URLSearchParams({
 filter:'metric.type="firestore.googleapis.com/document/read_count"',
 'interval.startTime':new Date(start).toISOString(),
 'interval.endTime':new Date(now).toISOString(),
 'aggregation.alignmentPeriod':'300s','aggregation.perSeriesAligner':'ALIGN_SUM',
 'aggregation.crossSeriesReducer':'REDUCE_SUM',pageSize:'1000',
});
const response=await fetch('https://monitoring.googleapis.com/v3/projects/'+project+'/timeSeries?'+params,{
 headers:metricsHeaders,signal:AbortSignal.timeout(25000),
});
if(!response.ok)throw Error('Cloud Monitoring HTTP '+response.status);
const payload=await response.json();
if(payload.nextPageToken)throw Error('読み取りメトリクスが分割されました。');
const points=(payload.timeSeries??[]).flatMap(series=>series.points??[]).filter(point=>Date.parse(point.interval.endTime)>start);
const reads=points.reduce((sum,point)=>sum+Number(point.value.int64Value??point.value.doubleValue??0),0);
if(!Number.isSafeInteger(reads)||reads<0)throw Error('読取り集計値が不正です。');
const local=await readFile(join(stateDir,'READ_USAGE.json'),'utf8').then(JSON.parse).catch(()=>null);
const report={appVersion:'v1.89.58',project,day,reads,asOf:new Date(now).toISOString(),
 through:points.length?new Date(Math.max(...points.map(point=>Date.parse(point.interval.endTime)))).toISOString():null,
 localAtSample:local?.day===day?local.reads:0};
const file=join(stateDir,'PROJECT_READ_USAGE.json');
const temp=file+'.'+process.pid+'.tmp';
await writeFile(temp,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
await rename(temp,file);
const folder=join(stateDir,'metrics');
await mkdir(folder,{recursive:true});
await appendFile(join(folder,'project-'+day+'.jsonl'),JSON.stringify(report)+'\n');
console.log(JSON.stringify(report));

const quotaFile=join(stateDir,'PROJECT_QUOTA_USAGE.json');
const previous=await readFile(quotaFile,'utf8').then(JSON.parse).catch(()=>null);
if(previous?.day!==day||now-Date.parse(previous.asOf)>=3600000){
 const definitions=[
  {key:'writes',filter:'metric.type="firestore.googleapis.com/document/write_count"',from:start},
  {key:'deletes',filter:'metric.type="firestore.googleapis.com/document/delete_count"',from:start},
  {key:'storageBytes',filter:'metric.type="firestore.googleapis.com/storage/data_and_index_storage_bytes"',from:now-2*86400000,gauge:true},
  {key:'apiResponseBytes30d',filter:'metric.type="serviceruntime.googleapis.com/api/response_sizes" AND resource.type="consumed_api" AND resource.labels.service="firestore.googleapis.com"',from:now-30*86400000,distribution:true},
 ];
 const settled=await Promise.allSettled(definitions.map(async ({key,filter,from,gauge,distribution})=>{
  const query=new URLSearchParams({filter,'interval.startTime':new Date(from).toISOString(),'interval.endTime':new Date(now).toISOString(),
   'aggregation.alignmentPeriod':distribution?'86400s':'3600s','aggregation.perSeriesAligner':gauge?'ALIGN_MAX':'ALIGN_SUM',
   'aggregation.crossSeriesReducer':'REDUCE_SUM',pageSize:'1000'});
  const res=await fetch('https://monitoring.googleapis.com/v3/projects/'+project+'/timeSeries?'+query,{
   headers:metricsHeaders,signal:AbortSignal.timeout(25000),
  });
  if(!res.ok)throw Error(key+': HTTP '+res.status);
  const data=await res.json();
  if(data.nextPageToken)throw Error(key+': incomplete result');
  const rows=(data.timeSeries??[]).flatMap(series=>series.points??[]);
  const values=rows.map(p=>distribution?Number(p.value.distributionValue?.count??0)*Number(p.value.distributionValue?.mean??0):Number(p.value.int64Value??p.value.doubleValue??0));
  const value=values.length?(gauge?Math.max(...values):Math.round(values.reduce((sum,n)=>sum+n,0))):null;
  return {value,points:rows.length,from:new Date(from).toISOString()};
 }));
 const additional={appVersion:'v1.89.58',project,day,asOf:report.asOf,
  metrics:Object.fromEntries(settled.map((entry,i)=>[definitions[i].key,entry.status==='fulfilled'?entry.value:{value:null,error:String(entry.reason.message??entry.reason)}]))};
 const stage=quotaFile+'.'+process.pid+'.tmp';
 await writeFile(stage,JSON.stringify(additional,null,2)+'\n',{flag:'wx'});
 await rename(stage,quotaFile);
 await appendFile(join(folder,'quota-'+day+'.jsonl'),JSON.stringify(additional)+'\n');
}
