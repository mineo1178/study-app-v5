import {afterAll,beforeAll,expect,it} from 'vitest';
import {deleteApp,initializeApp} from 'firebase/app';
import {connectFirestoreEmulator,disableNetwork,doc,enableNetwork,getFirestore,setDoc,terminate,updateDoc,writeBatch} from 'firebase/firestore';
import {archiveTasks,restoreTask} from '../src/task-safety';
import {taskObservations,type TaskObservations} from '../scripts/schedule-sync/task-observations';
import {seedFamily} from './emulator-admin';

const endpoint=process.env.FIRESTORE_EMULATOR_HOST;
if(!endpoint||!/^127\.0\.0\.1:\d+$/.test(endpoint))throw Error('Local emulator required');
const family='schedule-watch-'+Date.now();
const projectId='demo-study-v182';
const clients=['old-device','watch','second-device'].map(name=>{
 const app=initializeApp({projectId,apiKey:'emulator-only'},name);
 const db=getFirestore(app);
 connectFirestoreEmulator(db,'127.0.0.1',Number(endpoint.split(':')[1]),{mockUserToken:{sub:'alice'}});
 return {app,db};
});
const [old,listener,other]=clients;
const ref=(id:string,db=old.db)=>doc(db,'families',family,'tasks',id);
const task={unit:'第17回',subject:'math',category:'教材',materialName:'教材A',title:'問題',history:[],status:'not_started'};
let observer:TaskObservations;
beforeAll(async()=>{await seedFamily(family,['alice']);observer=taskObservations(listener.db,family);});
afterAll(async()=>{
 observer?.stop();
 await Promise.all(clients.map(async ({app,db})=>{await terminate(db);await deleteApp(app);}));
});

it('observes old and new devices, simultaneous unmarked writes, late delivery and physical deletion through reconnects',async()=>{
 const initial=await observer.read();
 expect(initial?.ids).toEqual([]);
 const first=writeBatch(old.db);
 first.set(ref('one'),task);
 first.set(ref('two'),task);
 await first.commit();
 await viWait(()=>observer.read(0),value=>value?.changes.has('one')&&value.changes.has('two'));
 const posted=await observer.read();
 expect(posted?.ids).toEqual(['one','two']);
 await Promise.all([
  updateDoc(ref('one'),{status:'completed',_writeVersion:1}),
  updateDoc(ref('two',other.db),{status:'in_progress',_writeVersion:1}),
 ]);
 const modified=await viWait(()=>observer.read(0),value=>Number(value?.changes.get('one'))>Number(posted?.changes.get('one'))&&Number(value?.changes.get('two'))>Number(posted?.changes.get('two')));
 observer.accept(posted!);
 expect((await observer.read())?.changes).toEqual(modified?.changes);
 observer.accept(modified!);
 await disableNetwork(listener.db);
 await setDoc(ref('late',other.db),task);
 await enableNetwork(listener.db);
 const received=await viWait(()=>observer.read(0),value=>value?.ids.includes('late')&&value.changes.has('late'));
 expect(received?.ids).toEqual(['late','one','two']);
 observer.accept(received!);
 const scope={db:old.db,family,uid:'alice',active:()=>true};
 await archiveTasks(scope,['two'],1,'watch-archive');
 const deleted=await viWait(()=>observer.read(0),value=>value?.changes.has('two'));
 expect(deleted?.ids).toContain('two');
 observer.accept(deleted!);
 await restoreTask({...scope,db:other.db},'two','watch-restore');
 const restored=await viWait(()=>observer.read(0),value=>value?.changes.has('two'));
 expect(restored?.ids).toContain('two');
 observer.accept(restored!);
 const response=await fetch('http://'+endpoint+'/v1/projects/'+projectId+'/databases/(default)/documents/'+ref('late').path,{
   method:'DELETE',headers:{Authorization:'Bearer owner'},
 });
 expect(response.ok).toBe(true);
 const removed=await viWait(()=>observer.read(0),value=>value?.changes.has('late')&&!value.ids.includes('late'));
 expect(removed?.ids).toEqual(['one','two']);
 observer.stop();
 observer=taskObservations(listener.db,family);
 expect((await observer.read())?.ids).toEqual(['one','two']);
});

async function viWait<T>(read:()=>Promise<T>,condition:(value:T)=>unknown){
 for(let attempt=0;attempt<60;attempt++){
  const value=await read();
  if(condition(value))return value;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('The emulator did not deliver the expected changes.');
}
