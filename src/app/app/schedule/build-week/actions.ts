'use server';

import {revalidatePath} from 'next/cache';
import {firstReleaseEnabled} from '@/lib/first-release';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {isManagementAuthorizationError} from '@/lib/data/management-session';
import {isOperationalAuthorizationError} from '@/lib/company-access/operational-scope.server';
import {movePlanOpening,previewBuildWeek,saveBuildWeek,type BuildReviewResult} from '@/lib/data/build-week.server';
import {assignPlanOpening,changeOwnPlanRequest,PlanAssignmentError} from '@/lib/data/schedule-plan-requests.server';
import {ManualAssignmentConflictError} from '@/lib/data/manual-assignment-validation';

type Failure = {status:'error'; code:'changed'|'limit'|'denied'|'invalid'|'duplicate'|'disabled'|'unavailable'; message?:string;issue?:string;details?:Record<string,string|number|boolean>};

function failure(error:unknown):Failure {
  const message=error instanceof Error ? error.message : '';
  if (isOperationalAuthorizationError(error)||isManagementAuthorizationError(error)||message==='BUILD_WEEK_DENIED')
    return {status:'error',code:'denied'};
  if (/BUILD_WEEK_CHANGED|build_week_changed/.test(message)) return {status:'error',code:'changed'};
  if (/feature_intake_closed:marketplace/.test(message)) return {status:'error',code:'disabled'};
  if (message==='BUILD_WEEK_LIMIT') return {status:'error',code:'limit'};
  if (message==='INVALID_WEEK_PLAN') return {status:'error',code:'invalid'};
  if (message==='DUPLICATE_WEEK_ROW') return {status:'error',code:'duplicate'};
  if (error instanceof ManualAssignmentConflictError)
    return {status:'error',code:'invalid',message,issue:error.code,details:error.details};
  if (error instanceof PlanAssignmentError) return {status:'error',code:'invalid',message};
  return {status:'error',code:'unavailable'};
}

export async function reviewBuildWeekAction(week:string,rows:unknown,editRevision?:string):Promise<{status:'ready';value:BuildReviewResult}|Failure> {
  const proof=await requireSessionMutationProof();
  try {return {status:'ready',value:await previewBuildWeek(proof,week,rows,undefined,editRevision)};}
  catch(error){return failure(error);}
}

export async function saveBuildWeekAction(week:string,rows:unknown,version:string,operationId:string,editRevision?:string) {
  const proof=await requireSessionMutationProof();
  try {
    const saved=await saveBuildWeek(proof,week,rows,version,operationId,undefined,'reconcile',editRevision);
    revalidatePath('/app/schedule');
    return {status:'saved' as const,...saved};
  } catch(error){return failure(error);}
}

export async function movePlanOpeningAction(id:string,state:'REQUESTS'|'CLOSED') {
  const proof=await requireSessionMutationProof();
  if (firstReleaseEnabled() && state === 'REQUESTS') return {status:'error',code:'disabled'} satisfies Failure;
  if (state!=='REQUESTS'&&state!=='CLOSED') return failure(new Error('INVALID_WEEK_PLAN'));
  try {
    await movePlanOpening(proof,id,state);
    revalidatePath('/app/schedule');
    return {status:'saved' as const};
  } catch(error){return failure(error);}
}

export async function assignPlanOpeningAction(id:string,employeeId:string,operationId:string,request:boolean,confirmWarnings:boolean) {
  const proof=await requireSessionMutationProof();
  if (typeof request!=='boolean'||typeof confirmWarnings!=='boolean') return failure(new Error('INVALID_WEEK_PLAN'));
  try {
    const result=await assignPlanOpening(proof,{openingId:id,employeeId,operationId,request,confirmWarnings});
    if (result.status==='saved') revalidatePath('/app/schedule');
    return result;
  } catch(error){return failure(error);}
}

export async function changePlanRequestAction(openingId:string,action:'REQUEST'|'WITHDRAW') {
  const proof=await requireSessionMutationProof();
  if (firstReleaseEnabled() && action === 'REQUEST') return {status:'error',code:'disabled'} satisfies Failure;
  if (action!=='REQUEST'&&action!=='WITHDRAW') return failure(new Error('INVALID_WEEK_PLAN'));
  try {
    await changeOwnPlanRequest(proof,openingId,action);
    revalidatePath('/app/schedule/shift-requests');
    return {status:'saved' as const};
  } catch(error){return failure(error);}
}
