import {getSession,requireSessionMutationProof} from '@/lib/auth/session';
import {correctionJson} from '@/lib/time-corrections/http.server';
import {parseAbsenceSelection} from '@/lib/timecards/absence-check';
import {readAbsenceCheck} from '@/lib/timecards/absence-check.server';
import {isManagementAuthorizationError} from '@/lib/data/management-session';
import {isOperationalAuthorizationError} from '@/lib/company-access/operational-scope.server';
import {withServerErrorDiagnostics,reportHandledServerError} from '@/lib/server-error';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(request:Request):Promise<Response>{
 return withServerErrorDiagnostics('/api/timecards/absence-check',async()=>{
  if(request.headers.get('x-nevora-timecards')!=='1'||(request.headers.has('sec-fetch-site')&&request.headers.get('sec-fetch-site')!=='same-origin'))return correctionJson({state:'unavailable'},403);
  try{
   const session=await getSession();
   if(!session)return correctionJson({state:'unavailable'},401);
   if(!['OWNER','MANAGER'].includes(session.role)||request.headers.get('x-nevora-actor')!==session.id)return correctionJson({state:'unavailable'},403);
   let selection;
   try{const params=new URL(request.url).searchParams;if([...params.keys()].length!==5)throw Error('Invalid selection');selection=parseAbsenceSelection(Object.fromEntries(params));}catch{return correctionJson({state:'unavailable'},400);}
   const result=await readAbsenceCheck(await requireSessionMutationProof(),selection);
   return correctionJson(result,result.state==='unavailable'?503:200);
  }catch(error){
   if(isManagementAuthorizationError(error)||isOperationalAuthorizationError(error))return correctionJson({state:'unavailable'},403);
   reportHandledServerError(error,'/api/timecards/absence-check');return correctionJson({state:'unavailable'},503);
  }
 });
}
