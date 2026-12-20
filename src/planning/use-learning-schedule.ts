import { useEffect, useState } from 'react';
import { doc, getDocFromServer, onSnapshot, type Firestore } from 'firebase/firestore';
import { normalizeCapacities } from './model';
import { parseSchedule, scheduleDigest, type LearningSchedule } from './schedule';
import { scheduleCapacityRef,scheduleRoot,scheduleSyncRef } from './schedule-repository';
import {isScheduleSyncState,type ScheduleSyncState} from './schedule-sync-state';
function cachedPlan(key:string){
 try{const raw=localStorage.getItem(key);return raw?parseSchedule(raw):null;}catch{return null;}
}
function cachedCapacities(family:string,uid:string,sample:boolean){
 if(!sample)return null;
 try{return normalizeCapacities(JSON.parse(localStorage.getItem(`study-planning-sample:${family}:${uid}`)??'{}'));}
 catch{return {};}
}
export function useLearningSchedule(db:Firestore|null,family:string,uid:string,sample:boolean,active:()=>boolean,enabled=true,showSync=true){
 const key=JSON.stringify(['learning-schedule-v1',db?.app.options.projectId??'sample',family,uid,sample]);
 const [scope,setScope]=useState(key);
 const [plan,setPlan]=useState<LearningSchedule|null>(()=>enabled?cachedPlan(key):null),[loading,setLoading]=useState(!sample),[error,setError]=useState('');
 const [syncState,setSyncState]=useState<ScheduleSyncState|null>(null),[syncError,setSyncError]=useState(false);
 const [confirmedCapacities,setConfirmedCapacities]=useState<Record<string,number>|null>(()=>enabled?cachedCapacities(family,uid,sample):null),[capacityError,setCapacityError]=useState(false);
 if(scope!==key){
  setScope(key);setPlan(enabled?cachedPlan(key):null);setLoading(!sample);setError('');
  setSyncState(null);setSyncError(false);setConfirmedCapacities(enabled?cachedCapacities(family,uid,sample):null);setCapacityError(false);
 }
 useEffect(()=>{
  if(!enabled||sample||!db)return;let generation=0,live=true,requestedVersion:string|null=null;
  const stop=onSnapshot(scheduleRoot(db,family,uid),{includeMetadataChanges:true},snapshot=>{
   if(!live||!active()||snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
   if(!snapshot.exists()){requestedVersion=null;++generation;if(live&&active()){setPlan(null);setLoading(false);setError('');try{localStorage.removeItem(key);}catch{/* Cloud remains authoritative. */}}return;}
   const p=snapshot.data();
   const identity=JSON.stringify([p.versionId,p.digest]);
   if(requestedVersion===identity)return;
   requestedVersion=identity;
   const request=++generation;
   void getDocFromServer(doc(scheduleRoot(db,family,uid),'plans',p.versionId)).then(async saved=>{
    if(!saved.exists())throw new Error('保存済み計画が見つかりません。');const next=parseSchedule(JSON.stringify(saved.data().plan));
    if(next.planId!==p.planId||next.revision!==p.revision||await scheduleDigest(next)!==p.digest)throw new Error('保存済み計画の識別情報が一致しません。');
    if(live&&active()&&request===generation){setPlan(next);setError('');try{localStorage.setItem(key,JSON.stringify(next));}catch{/* The server copy still loads next time. */}}
   }).catch(e=>{if(live&&active()&&request===generation){requestedVersion=null;setError((e as Error).message);}}).finally(()=>{if(live&&active()&&request===generation)setLoading(false);});
  },()=>{if(live&&active()){setLoading(false);setError('計画を読み込めません。保存済みの端末表示があっても同期は未確認です。');}});
  const stopCapacity=onSnapshot(scheduleCapacityRef(db,family,uid),{includeMetadataChanges:true},snapshot=>{
   if(!live||!active()||snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
   setConfirmedCapacities(normalizeCapacities(snapshot.data()?.capacities));setCapacityError(false);
  },()=>{if(live&&active()){setConfirmedCapacities(null);setCapacityError(true);}});
  return()=>{live=false;++generation;stop();stopCapacity();};
 },[db,family,uid,sample,active,key,enabled]);
 useEffect(()=>{
  if(!enabled||!showSync||sample||!db)return;
  let live=true;
  const stopSync=onSnapshot(scheduleSyncRef(db,family,uid),{includeMetadataChanges:true},snapshot=>{
   if(!live||!active()||snapshot.metadata.fromCache)return;
   const value=snapshot.data();
   setSyncError(snapshot.exists()&&!isScheduleSyncState(value));
   setSyncState(isScheduleSyncState(value)?value:null);
  },()=>{if(live&&active())setSyncError(true);});
  return()=>{live=false;stopSync();};
 },[db,family,uid,sample,active,enabled,showSync]);
 function adopt(next:LearningSchedule){if(!active())throw new Error('利用者が切り替わりました。');setPlan(next);try{localStorage.setItem(key,JSON.stringify(next));setError('');}catch{setError('計画の取込は完了しましたが、端末へのキャッシュ保存はできませんでした。');}}
 return{plan,loading,error,adopt,syncState,syncError,confirmedCapacities,capacityError};
}
