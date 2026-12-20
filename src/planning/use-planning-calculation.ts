import {useEffect,useMemo,useState} from 'react';
import {onSnapshot,type Firestore} from 'firebase/firestore';
import {getCalculationAttempts,type CalculationAttempt} from '../daily-calculation';
import {loadCalculationHistory} from './calculation-history';

export function usePlanningCalculation(db:Firestore|null,family:string,uid:string,day:string,
 sample:CalculationAttempt[]|null,active:()=>boolean){
 const [past,setPast]=useState<{scope:string;attempts:CalculationAttempt[]}|null>(null);
 const [current,setCurrent]=useState<{key:string;attempts:CalculationAttempt[]}|null>(null);
 const [pastError,setPastError]=useState(false),[currentError,setCurrentError]=useState(false);
 const scope=JSON.stringify([db?.app.options.projectId,family,uid]),key=JSON.stringify([scope,day]);
 const isSample=sample!==null;
 useEffect(()=>{
  if(!db||isSample)return;
  let live=true;
  void loadCalculationHistory(db,family,uid,day).then(attempts=>{
   if(live&&active()){setPast({scope,attempts});setPastError(false);}
  },()=>{if(live&&active())setPastError(true);});
  const stop=onSnapshot(getCalculationAttempts(db,family,uid,day),{includeMetadataChanges:true},snapshot=>{
   if(!live||!active()||snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
   setCurrent({key,attempts:snapshot.docs.map(doc=>doc.data() as CalculationAttempt)});
   setCurrentError(false);
  },()=>{if(live&&active())setCurrentError(true);});
  return()=>{live=false;stop();};
 },[db,family,uid,day,isSample,scope,key,active]);
 const attempts=useMemo(()=>sample??[...(past?.scope===scope?past.attempts.filter(attempt=>attempt.dateKey!==day):[]),
  ...(current?.key===key?current.attempts:[])],[sample,past,scope,day,current,key]);
 return {attempts, loading:!isSample&&!!db&&current?.key!==key&&!currentError, error:pastError||currentError};
}
