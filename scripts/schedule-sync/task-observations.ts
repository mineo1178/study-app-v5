import {collection,onSnapshot,type Firestore} from 'firebase/firestore';

export type ObservedTasks = {
 generation:number;
 ids:string[];
 changes:ReadonlyMap<string,number>;
};

export function taskObservations(db:Firestore,family:string){
 let generation=0;
 let ids:string[]|null=null;
 let error:unknown;
 let serverCurrent=false;
 const pending=new Map<string,number>();
 const stop=onSnapshot(collection(db,'families',family,'tasks'),{includeMetadataChanges:true},snapshot=>{
  if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){
   serverCurrent=false;
   return;
  }
  serverCurrent=true;
  ids=snapshot.docs.map(row=>row.id).sort();
  for(const {doc} of snapshot.docChanges())pending.set(doc.id,++generation);
 },failure=>{
  error=failure;
  serverCurrent=false;
 });
 return {
  async read(waitMs=12000):Promise<ObservedTasks|null>{
   const end=Date.now()+waitMs;
   while(!serverCurrent&&!error&&Date.now()<end)await new Promise(resolve=>setTimeout(resolve,100));
   if(error)throw error;
   if(!serverCurrent||!ids)return null;
   return {generation,ids,changes:new Map(pending)};
  },
  accept(observed:ObservedTasks){
   for(const [id,version] of observed.changes)if(pending.get(id)===version)pending.delete(id);
  },
  stop,
 };
}
export type TaskObservations=ReturnType<typeof taskObservations>;
