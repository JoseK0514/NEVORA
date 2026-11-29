import {getSession,requireSessionMutationProof} from '@/lib/auth/session';
import {correctionBoundary,readCorrectionJson} from '@/lib/time-corrections/http.server';
import {handle,json,failure} from '@/lib/payroll/http';
import {listIssuedStatements,uploadIssuedStatement} from '@/lib/payroll/issued-statements';
import {moduleEnabled} from '@/lib/workspace-presentation/current.server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>handle(request,async proof=>{
 if(!(await moduleEnabled('payStatements')))throw Error('payroll_authorization');
 return listIssuedStatements(proof);
});
export async function POST(request:Request){
 const rejected=correctionBoundary(request,true,'x-nevora-payroll',3*1024*1024);
 if(rejected)return json({error:'REQUEST_REJECTED'},rejected);
 try{
  if(!(await getSession()))return json({error:'AUTHENTICATION_REQUIRED'},401);
  if(!(await moduleEnabled('payStatements')))return json({error:'MODULE_OFF'},404);
  const proof=await requireSessionMutationProof();
  if(proof.employee.role!=='OWNER')return json({error:'ACCESS_DENIED'},403);
  return json(await uploadIssuedStatement(proof,await readCorrectionJson(request,3*1024*1024)));
 }catch(error){return failure(error);}
}
