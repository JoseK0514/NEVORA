'use server';
import {getSession,requireSessionMutationProof} from '@/lib/auth/session';
import {mutateEmployeePlanning,reconcileEmployeePlanning} from '@/lib/data/employee-planning-write.server';
import type {PlanningResult} from '@/lib/employee-planning';
import {planningId, type LeaveReadReceipt} from '@/lib/employee-planning';
import {recordEmployeeAttentionReceipt} from '@/lib/data/employee-attention-receipts.server';
import {revalidatePath} from 'next/cache';
export async function saveEmployeePlanningAction(command:unknown):Promise<PlanningResult>{
 const session=await getSession();if(!session||!['EMPLOYEE','LEAD'].includes(session.role))return {state:'denied',requestId:null};
 const proof=await requireSessionMutationProof();
 const result=await mutateEmployeePlanning(proof,command);
 if(result.state==='complete'){revalidatePath('/app/requests');revalidatePath('/app/availability');revalidatePath('/app/requests/hub');}
 return result;
}
export async function checkEmployeePlanningAction(command:unknown):Promise<PlanningResult>{
 const session=await getSession();if(!session||!['EMPLOYEE','LEAD'].includes(session.role))return {state:'denied',requestId:null};
 return reconcileEmployeePlanning(await requireSessionMutationProof(),command);
}

export async function markLeaveOutcomeRead(requestId:string,receipt:Extract<LeaveReadReceipt,{state:'unread'}>):Promise<boolean>{
 if(!planningId(requestId)||!receipt||receipt.state!=='unread')return false;
 const proof=await requireSessionMutationProof();
 if(proof.employee.role!=='EMPLOYEE'&&proof.employee.role!=='LEAD')return false;
 const result=await recordEmployeeAttentionReceipt(proof,{kind:'MARK_READ',ref:{kind:'TIME_OFF',id:requestId,version:receipt.version},
  authority:receipt.authority,operationId:receipt.operationId});
 if(result.status!=='committed')return false;
 revalidatePath('/app/notifications');
 return true;
}
