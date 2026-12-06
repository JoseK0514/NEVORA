import {createEmployeeViewGet} from '@/lib/employee-view-route.server';
import {readSessionMutationProof} from '@/lib/auth/session';
import {isSelfServiceRole} from '@/lib/auth/permissions';
import {cancelOwnEmployeeContactEmail,readEmployeeProfile,saveOwnEmployeeContact} from '@/lib/data/employee-profile.server';
import {contactEmailDelivery} from '@/lib/employee-contact-delivery.server';
import {EMPLOYEE_CONTACT_INTENT,parseEmployeeContact,type EmployeeContactResult} from '@/lib/employee-contact';
import {employeeViewAuthority} from '@/lib/employee-view-authority.server';
import {workspaceRuntimeEnvironment} from '@/lib/workspace-routing/runtime-config.server';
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

const saveStatus:Record<EmployeeContactResult['state'],number>={
  saved:200,conflict:409,invalid_phone:422,invalid_email:422,email_taken:422,email_limited:429,
  email_unsupported:422,email_not_sent:503,email_unavailable:503,unavailable:503,
};

/** Employee contact details (Jose, Nov 30, 2026): POST saves the phone at once and, for a new contact email, sends a
 * confirmation link to that address (the email changes only when the link is opened). Sending the same pending address
 * again is the screen's Resend: a new link replaces the old one. DELETE withdraws the pending change. */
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
    const delivery=contactEmailDelivery(await workspaceRuntimeEnvironment(),request.headers);
    const result=await saveOwnEmployeeContact(proof,contact,undefined,{delivery});
    return correctionJson(result,saveStatus[result.state]);
  } catch {
    return correctionJson({state:'unavailable'},503);
  }
}

export async function DELETE(request:Request) {
  const refused=correctionBoundaryResponse(request,true,EMPLOYEE_CONTACT_INTENT,64,{state:'unavailable'});
  if (refused) return refused;
  try {
    const proof=await readSessionMutationProof();
    if (!proof) return correctionJson({state:'unavailable'},401);
    if (!isSelfServiceRole(proof.employee.role) || request.headers.get('x-nevora-actor')!==proof.employee.id) {
      return correctionJson({state:'unavailable'},403);
    }
    const result=await cancelOwnEmployeeContactEmail(proof);
    return correctionJson(result,result.state==='cancelled'?200:503);
  } catch {
    return correctionJson({state:'unavailable'},503);
  }
}
