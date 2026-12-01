import {getSession,requireSessionMutationProof} from '@/lib/auth/session';
import {correctionBoundaryResponse,correctionJson,readCorrectionJson} from '@/lib/time-corrections/http.server';
import {parseTimecardHistoryRequest} from '@/lib/timecards/read-model';
import {readTimecardHistory} from '@/lib/timecards/history.server';
import {isOperationalAuthorizationError} from '@/lib/company-access/operational-scope.server';
import {isManagementAuthorizationError} from '@/lib/data/management-session';
import {reportHandledServerError} from '@/lib/server-error';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:Request) {
  const boundary=correctionBoundaryResponse(request,true,'x-nevora-timecards');
  if(boundary)return boundary;
  try {
    const session=await getSession();
    if(!session)return correctionJson({state:'unavailable'},401);
    if(request.headers.get('x-nevora-actor')!==session.id)return correctionJson({state:'unavailable'},403);
    let selection;
    try {selection=parseTimecardHistoryRequest(await readCorrectionJson(request));}
    catch {return correctionJson({state:'invalid'},400);}
    if(!['OWNER','MANAGER'].includes(session.role)&&selection.employeeId!==session.id)return correctionJson({state:'unavailable'},403);
    const result=await readTimecardHistory(await requireSessionMutationProof(),selection);
    return correctionJson(result,200);
  } catch(error) {
    if(isOperationalAuthorizationError(error)||isManagementAuthorizationError(error))return correctionJson({state:'unavailable'},403);
    reportHandledServerError(error,'/api/timecards/history');
    return correctionJson({state:'unavailable'},503);
  }
}
