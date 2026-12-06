import {after} from 'next/server';
import {cookies} from 'next/headers';
import {readSessionMutationProof} from '@/lib/auth/session';
import {SESSION_COOKIE} from '@/lib/auth/session-cookie';
import {clientAddress} from '@/lib/auth/login-limits.server';
import {canChangeOwnPassword,PASSWORD_CHANGE_API,PASSWORD_CHANGE_INTENT,PASSWORD_UPDATED_COOKIE,type PasswordChangeResult} from '@/lib/auth/password-change';
import {normalizePassword} from '@/lib/auth/password-requirements';
import {changeOwnPassword} from '@/lib/auth/recovery.server';
import {recoveryDelivery} from '@/lib/auth/recovery-delivery.server';
import {workspaceRuntimeEnvironment} from '@/lib/workspace-routing/runtime-config.server';
import {correctionBoundaryResponse,correctionJson,readCorrectionJson} from '@/lib/time-corrections/http.server';
import {reportHandledServerError,withServerErrorDiagnostics} from '@/lib/server-error';

export const runtime='nodejs';
const MAX_BYTES=40_000;
const status:Record<PasswordChangeResult['state'],number>={
 changed:200,session_ended:401,wrong_password:422,same_password:422,policy:422,
 limited:429,mismatch:422,invalid:400,unavailable:503,
};

export async function POST(request:Request){
 return withServerErrorDiagnostics(PASSWORD_CHANGE_API,async()=>{
  const refused=correctionBoundaryResponse(request,true,PASSWORD_CHANGE_INTENT,MAX_BYTES);
  if(refused)return refused;
  try{
   const proof=await readSessionMutationProof();
   if(!proof||!canChangeOwnPassword(proof.employee.role)||request.headers.get('x-nevora-actor')!==proof.employee.id){
    return correctionJson({state:'session_ended'},401);
   }
   const body=await readCorrectionJson(request,MAX_BYTES).catch(()=>null);
   if(!body||typeof body!=='object'||Array.isArray(body)||
      Object.keys(body).sort().join(',')!=='confirmation,currentPassword,newPassword'||
      !('currentPassword' in body)||!('newPassword' in body)||!('confirmation' in body)||
      typeof body.currentPassword!=='string'||typeof body.newPassword!=='string'||typeof body.confirmation!=='string'){
    return correctionJson({state:'invalid'},400);
   }
   if(normalizePassword(body.newPassword)!==normalizePassword(body.confirmation))return correctionJson({state:'mismatch'},422);
   const delivery=recoveryDelivery(await workspaceRuntimeEnvironment(),request.headers);
   const result=await changeOwnPassword(proof,body.currentPassword,body.newPassword,
    clientAddress(request.headers.get('x-forwarded-for')),undefined,
    delivery?.notifyReset?{async notifyReset(email,context){
     after(async()=>{await delivery.notifyReset?.(email,context).catch(()=>undefined);});
    }}:null);
   if(result.state==='changed'){
    // Credential and session changes have already committed. A stale browser
    // cookie has no authority even if its cleanup fails.
    try{
     const store=await cookies();
     store.set(PASSWORD_UPDATED_COOKIE,'1',{
      httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/login',maxAge:300,
     });
     store.delete(SESSION_COOKIE);
    }catch(error){reportHandledServerError(error,PASSWORD_CHANGE_API);}
   }
   return correctionJson(result,status[result.state]);
  }catch(error){
   reportHandledServerError(error,PASSWORD_CHANGE_API);
   return correctionJson({state:'unavailable'},503);
  }
 });
}
