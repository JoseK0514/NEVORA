import {after} from 'next/server';
import {privateWorkspaceToken} from '@/lib/workspace-routing/token-envelope.server';
import {correctionBoundary,correctionJson,readCorrectionJson} from '@/lib/time-corrections/http.server';
import {isPublicAccountProof} from '@/lib/auth/public-proof';
import {confirmOwnerEmailChange} from '@/lib/data/owner-account.server';
import {EMPLOYEE_CONTACT_CONFIRM_INTENT} from '@/lib/employee-contact';
import {ownerEmailDelivery} from '@/lib/owner-email-delivery.server';
import {workspaceRuntimeEnvironment} from '@/lib/workspace-routing/runtime-config.server';
import {reportHandledServerError,withServerErrorDiagnostics} from '@/lib/server-error';
export const runtime='nodejs';
export const dynamic='force-dynamic';

/** The Owner's new sign-in address's link (Jose, Dec 6, 2026, option A). Public: the link itself proves the mailbox.
 * The confirm page posts it only when the person presses Confirm, so a mail scanner that opens the link changes
 * nothing. The notice to the old address goes after the reply. */
export async function POST(request:Request){return withServerErrorDiagnostics('/api/auth/confirm-sign-in-email',async()=>{
  const boundary=correctionBoundary(request,true,EMPLOYEE_CONTACT_CONFIRM_INTENT,4608);
  if (boundary) return correctionJson({state:'invalid'},boundary);
  let body:unknown;
  try {body=await readCorrectionJson(request,4608);} catch {return correctionJson({state:'invalid'},400);}
  if (!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).join(',')!=='proof'||!('proof' in body)||!isPublicAccountProof(body.proof)) {
    return correctionJson({state:'invalid'},400);
  }
  try {
    const inner=await privateWorkspaceToken('EMAIL_CHANGE',body.proof);
    if (!inner) return correctionJson({state:'invalid'},400);
    const delivery=ownerEmailDelivery(await workspaceRuntimeEnvironment(),request.headers);
    const notice=delivery?{async notifyChanged(...args:Parameters<typeof delivery.notifyChanged>){
      after(async()=>{await delivery.notifyChanged(...args).catch(error=>reportHandledServerError(error,'owner-account:email-changed-notice'));});
    }}:null;
    const result=await confirmOwnerEmailChange(inner,notice);
    return correctionJson(result,result.state==='confirmed'?200:result.state==='unavailable'?503:409);
  } catch (error) {
    reportHandledServerError(error,'/api/auth/confirm-sign-in-email');
    return correctionJson({state:'unavailable'},503);
  }
});}
