import {getSession,requireSessionMutationProof} from '@/lib/auth/session';
import {boundary,json,failure,headers} from '@/lib/payroll/http';
import {issuedStatementDocument} from '@/lib/payroll/issued-statements';
import {moduleEnabled} from '@/lib/workspace-presentation/current.server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request,context:{params:Promise<{id:string}>}){
 const rejected=boundary(request,false,false,true);
 if(rejected)return json({error:'REQUEST_REJECTED'},rejected);
 try{
  if(!(await getSession()))return json({error:'AUTHENTICATION_REQUIRED'},401);
  if(!(await moduleEnabled('payStatements')))return json({error:'MODULE_OFF'},404);
  const file=await issuedStatementDocument(await requireSessionMutationProof(),(await context.params).id);
  return new Response(new Uint8Array(file.bytes),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${file.filename}"`,'X-Content-SHA256':file.sha256,'Content-Security-Policy':"sandbox; default-src 'none'; frame-ancestors 'none'"}});
 }catch(error){return failure(error);}
}
