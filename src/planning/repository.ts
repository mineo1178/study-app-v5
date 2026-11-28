import { doc, runTransaction, type Firestore } from "firebase/firestore";
import { taskWriteVersion, retryTaskWrite } from '../task-write';
import { emptyPlan, rangeComplete, validatePlan, validatePlanTransition, type PlanningTask, type TaskPlan } from "./model";
import { recordTutorAction, tutorWorkflow, type TutorRecordAction } from './tutor-workflow';
import { materialTaskIdentity } from './material-binding';
import { canConfirmWorkload } from './workload';
export async function saveTaskPlan(db: Firestore, family: string, taskId: string, expectedRevision: number, plan: TaskPlan, active: () => boolean, complete = false, scheduleContext?:{uid:string;versionId:string|null;workloadIdentity?:string}, tutorRecord?:{action:TutorRecordAction;at:number}) {
  validatePlan(plan);
  if(plan.wbs && plan.wbs.taskId!==taskId)throw Error("WBSの対象課題を確認してください。");
  return retryTaskWrite(() => runTransaction(db, async tx => {
    const ref = doc(db, "families", family, "tasks", taskId);
    const snapshot = await tx.get(ref);
    if(scheduleContext){const pointer=await tx.get(doc(db,'families',family,'learningSchedules',scheduleContext.uid));if((pointer.data()?.versionId??null)!==scheduleContext.versionId)throw Error('採用計画が更新されました。目標を開き直してください。');}
    if (!active()) throw new Error("利用者が切り替わりました。");
    if (!snapshot.exists() || snapshot.data()._deletion) throw new Error("タスクが削除されています。");
    const task = snapshot.data();
    if(scheduleContext?.workloadIdentity){
      const live={...task,id:taskId} as PlanningTask;
      if(materialTaskIdentity(live)!==scheduleContext.workloadIdentity||!canConfirmWorkload(live))throw Error('課題・教材または学習状態が変わりました。');
    }
    const old = task.planning ?? emptyPlan();
    if (old.revision !== expectedRevision) throw new Error("別の端末で計画が更新されました。最新の計画を開き直してください。");
    if(tutorRecord){
      const latest={...task,id:taskId,history:task.history??[]} as PlanningTask;
      recordTutorAction(latest,old,tutorRecord.action,tutorRecord.at);
    }
    validatePlanTransition(old, plan);
    if(JSON.stringify(old.tutorProgress)!==JSON.stringify(plan.tutorProgress)&&(task.isRunning||task.currentDuration>0||task.status==='completed')){
      throw Error("課題の状態が変わりました。最新の記録を確認してください。");
    }
    if(complete&&plan.tutorProgress&&tutorWorkflow({...task,id:taskId,planning:plan} as PlanningTask).phases.length){
      throw Error("家庭教師の指示に沿って、残りの工程を終えてください。");
    }
    if (complete && (task.isRunning || task.currentDuration > 0 || !plan.ranges.length || !plan.ranges.every(rangeComplete))) throw new Error("すべての範囲の採点・直しを終え、タイマーを保存してください。");
    tx.update(ref, { planning: { ...plan, revision: expectedRevision + 1 }, ...(complete ? { status: "completed" } : {}), _writeVersion: taskWriteVersion(task) });
  }));
}
