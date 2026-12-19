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
 headers:{Authorization:'Bearer '+await getAccessToken()},signal:AbortSignal.timeout(25000),
});
if(!response.ok)throw Error('Cloud Monitoring HTTP '+response.status);
const payload=await response.json();
if(payload.nextPageToken)throw Error('読み取りメトリクスが分割されました。');
const points=(payload.timeSeries??[]).flatMap(series=>series.points??[]).filter(point=>Date.parse(point.interval.endTime)>start);
const reads=points.reduce((sum,point)=>sum+Number(point.value.int64Value??point.value.doubleValue??0),0);
if(!Number.isSafeInteger(reads)||reads<0)throw Error('読取り集計値が不正です。');
const local=await readFile(join(stateDir,'READ_USAGE.json'),'utf8').then(JSON.parse).catch(()=>null);
const report={project,day,reads,asOf:new Date(now).toISOString(),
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
