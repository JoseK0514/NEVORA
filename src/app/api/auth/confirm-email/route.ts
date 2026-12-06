import {privateWorkspaceToken} from '@/lib/workspace-routing/token-envelope.server';
import {correctionBoundary,correctionJson,readCorrectionJson} from '@/lib/time-corrections/http.server';
import {isPublicAccountProof} from '@/lib/auth/public-proof';
import {confirmEmployeeContactEmail} from '@/lib/data/employee-profile.server';
import {EMPLOYEE_CONTACT_CONFIRM_INTENT} from '@/lib/employee-contact';
import {reportHandledServerError,withServerErrorDiagnostics} from '@/lib/server-error';
export const runtime='nodejs';
export const dynamic='force-dynamic';

/** The new contact address's link (Jose, Nov 30, 2026). Public: the link itself proves the mailbox. The confirm page
 * posts it only when the person presses Confirm, so a mail scanner that opens the link changes nothing. */
export async function POST(request:Request){return withServerErrorDiagnostics('/api/auth/confirm-email',async()=>{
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
    const result=await confirmEmployeeContactEmail(inner);
    return correctionJson(result,result.state==='confirmed'?200:result.state==='unavailable'?503:409);
  } catch (error) {
    reportHandledServerError(error,'/api/auth/confirm-email');
    return correctionJson({state:'unavailable'},503);
  }
});}
