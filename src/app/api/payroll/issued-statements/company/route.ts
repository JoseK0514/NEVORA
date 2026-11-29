import {handle} from '@/lib/payroll/http';
import {PayrollError} from '@/lib/payroll/model';
import {listIssuedStatements} from '@/lib/payroll/issued-statements';
import {moduleEnabled} from '@/lib/workspace-presentation/current.server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>handle(request,async proof=>{
 if(proof.employee.role!=='OWNER'||!(await moduleEnabled('payStatements')))throw new PayrollError('ACCESS_DENIED',403);
 return listIssuedStatements(proof,undefined,true);
});
