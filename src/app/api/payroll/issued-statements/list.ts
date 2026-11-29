import {handle,json,failure} from '@/lib/payroll/http';
import {PayrollError} from '@/lib/payroll/model';
import {issuedCursor,listIssuedStatements} from '@/lib/payroll/issued-statements';
import {moduleEnabled} from '@/lib/workspace-presentation/current.server';
export async function issuedList(request:Request,company=false){
 try{
  const url=new URL(request.url);
  if([...url.searchParams.keys()].some(key=>key!=='before')||url.searchParams.getAll('before').length>1)return json({error:'INVALID_INPUT'},400);
  const before=issuedCursor(url.searchParams.get('before'));url.search='';
  return handle(new Request(url,{method:'GET',headers:request.headers}),async proof=>{
   if((company&&proof.employee.role!=='OWNER')||!(await moduleEnabled('payStatements')))throw new PayrollError('ACCESS_DENIED',403);
   return listIssuedStatements(proof,undefined,company,before);
  });
 }catch(error){return failure(error);}
}
