import {createEmployeeViewGet} from '@/lib/employee-view-route.server';
import {readSessionMutationProof} from '@/lib/auth/session';
import {isSelfServiceRole} from '@/lib/auth/permissions';
import {readEmployeeProfile,saveOwnEmployeeContact} from '@/lib/data/employee-profile.server';
import {EMPLOYEE_CONTACT_INTENT,parseEmployeeContact} from '@/lib/employee-contact';
import {employeeViewAuthority} from '@/lib/employee-view-authority.server';
import {correctionBoundaryResponse,correctionJson,correctionResponseHeaders,readCorrectionJson} from '@/lib/time-corrections/http.server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=createEmployeeViewGet('profile',readEmployeeProfile);

export async function HEAD(request:Request) {
  const reply=(status:number)=>new Response(null,{status,headers:correctionResponseHeaders});
  if (request.headers.get('sec-fetch-site')==='cross-site') return reply(403);
  try {
    const proof=await readSessionMutationProof();
    if (!proof) return reply(401);
    if (!isSelfServiceRole(proof.employee.role) || request.headers.get('x-nevora-employee-view')!==employeeViewAuthority(proof,'profile')) return reply(403);
    return reply(204);
  } catch {
    return reply(503);
  }
}

export async function POST(request:Request) {
  const refused=correctionBoundaryResponse(request,true,EMPLOYEE_CONTACT_INTENT,12288,{state:'unavailable'});
  if (refused) return refused;
  try {
    const proof=await readSessionMutationProof();
    if (!proof) return correctionJson({state:'unavailable'},401);
    if (!isSelfServiceRole(proof.employee.role) || request.headers.get('x-nevora-actor')!==proof.employee.id) {
      return correctionJson({state:'unavailable'},403);
    }
    const contact=parseEmployeeContact(await readCorrectionJson(request,12288).catch(()=>null));
    if (!contact) return correctionJson({state:'unavailable'},400);
    const result=await saveOwnEmployeeContact(proof,contact);
    const status={saved:200,conflict:409,invalid_phone:422,invalid_email:422,unavailable:503};
    return correctionJson(result,status[result.state]);
  } catch {
    return correctionJson({state:'unavailable'},503);
  }
}
