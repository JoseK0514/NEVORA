import 'server-only';
import {createHash,randomBytes} from 'node:crypto';
import type {SessionMutationProof} from '../shift-changes/types';
import type {SqlExecutor,SqlStatement} from '../notifications/types';
import type {Workspace} from '../domain';
import {parseEmployeeView,type EmployeeViewSnapshot} from '../employee-view';
import {neonNotificationExecutor} from './notification-transactions';
import {assertManagementProof,isManagementAuthorizationError,managementSessionStatements} from './management-session';
import {getWorkspace,workspaceReadSql,workspaceReadGuard} from './workspaces';
import {CONTACT_EMAIL_DAILY_LIMIT,CONTACT_EMAIL_LINK_LIFETIME_SECONDS,cleanContactEmail,cleanContactPhone,contactPhoneToStore,internationalEmail,
  parseEmployeeContactState,validEmployeeContactEmail,type EmployeeContact,type EmployeeContactCancelResult,type EmployeeContactConfirmResult,
  type EmployeeContactResult,type EmployeeContactState} from '../employee-contact';
import type {ContactEmailDelivery} from '../employee-contact-delivery.server';
import {reportHandledServerError} from '../server-error';
import {isSelfServiceRole} from '../auth/permissions';
import {normalizePhoneNumber} from '../phone';

export const employeeReadLimits:SqlStatement[]=[{text:"SET LOCAL lock_timeout='1500ms'",values:[]},{text:"SET LOCAL statement_timeout='2500ms'",values:[]}];
/** Only the canonical workspace read is accepted here; even bootstrap is
 * bounded, before any private/source observation begins. */
export function readEmployeeWorkspace(executor:SqlExecutor,signal:AbortSignal){
 return getWorkspace({transaction:async()=>{throw Error('Unexpected workspace transaction');},query:async<T>(statement:SqlStatement)=>{
  if(statement.text!==workspaceReadSql()||statement.values.length)throw Error('Unexpected workspace query');
  const results=await executor.transaction([...employeeReadLimits,statement],signal);
  return results[employeeReadLimits.length] as T[];
 }});
}

export function assertEmployeeViewProof(proof:SessionMutationProof){
 assertManagementProof(proof,proof?.employee?.id);
 if(!['EMPLOYEE','LEAD'].includes(proof.employee.role))throw Error('employee_view_access');
}
/** Workspace → employee → configured locations/eligibility → actual session.
 * The fresh guard follows blocking locks and binds the exact current role. */
export function employeeViewGuards(proof:SessionMutationProof,workspace:Workspace,requireLocation=true):SqlStatement[]{
 return [...workspaceReadGuard(workspace),
  {text:'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE',values:[proof.employee.id]},
  {text:'SELECT id FROM locations WHERE workspace_id=$1 ORDER BY id FOR SHARE',values:[workspace.id]},
  {text:'LOCK TABLE employee_location_eligibility IN SHARE MODE',values:[]},
  ...managementSessionStatements(proof,proof.employee.id,[proof.employee.role]),
  ...(requireLocation ? [{text:`SELECT (CASE WHEN EXISTS(SELECT 1 FROM employees e JOIN locations l ON l.active AND l.workspace_id=$2
    WHERE e.id=$1 AND (l.id=e.primary_location_id OR EXISTS(SELECT 1 FROM employee_location_eligibility el WHERE el.employee_id=e.id AND el.location_id=l.id)))
    THEN '1' ELSE 'management_authorization' END)::integer AS employee_context_guard`,values:[proof.employee.id,workspace.id]}] : []),
 ];
}
const contactEmailSql = "regexp_replace(COALESCE(e.contact_email,e.email,''), '^[[:space:]]+|[[:space:]]+$', '', 'g')";
const contactPhoneSql = "regexp_replace(e.phone, '^[[:space:]]+|[[:space:]]+$', '', 'g')";
export async function readEmployeeProfile(proof:SessionMutationProof,executor:SqlExecutor=neonNotificationExecutor()):Promise<EmployeeViewSnapshot>{
 try{assertEmployeeViewProof(proof);}catch{return {state:'unavailable',reason:'access_denied'};}
 try{
  const signal=AbortSignal.timeout(8000),workspace=await readEmployeeWorkspace(executor,signal),guards=[...employeeReadLimits,...employeeViewGuards(proof,workspace,false)];
  const results=await executor.transaction([...guards,{text:`SELECT jsonb_build_object('state','ready','kind','profile','observedAt',clock_timestamp(),
    'validForMs',LEAST(45000,FLOOR(EXTRACT(EPOCH FROM (s.expires_at-clock_timestamp()))*1000)),
    'profile',jsonb_build_object('email',NULLIF(${contactEmailSql},''),'phone',NULLIF(${contactPhoneSql},''),'name',trim(e.first_name||' '||e.last_name),'role',CASE e.role WHEN 'LEAD' THEN 'Lead' ELSE 'Employee' END,
      'workspace',w.name,'timeZone',w.time_zone,'locations',COALESCE((SELECT jsonb_agg(l.short_name ORDER BY l.id)
        FROM locations l WHERE l.workspace_id=w.id AND l.active AND (l.id=e.primary_location_id OR EXISTS(SELECT 1 FROM employee_location_eligibility el WHERE el.employee_id=e.id AND el.location_id=l.id))),'[]'::jsonb))) AS snapshot
    FROM employees e JOIN employee_sessions s ON s.employee_id=e.id JOIN workspaces w ON w.id=$3
    WHERE e.id=$1 AND s.token_hash=$2 AND EXISTS(SELECT 1 FROM locations home WHERE home.id=e.primary_location_id AND home.workspace_id=w.id)`,values:[proof.employee.id,proof.sessionTokenHash,workspace.id]},
    ...managementSessionStatements(proof,proof.employee.id,[proof.employee.role])],signal);
  return parseEmployeeView((results[guards.length]?.[0] as {snapshot:unknown})?.snapshot,'profile');
 }catch(error){return {state:'unavailable',reason:isManagementAuthorizationError(error)?'access_denied':'read_failed'};}
}

/** Employee contact details (Jose, Nov 30, 2026): the phone saves at once; a new contact email is stored as a request
 * and changes only when its owner opens the link sent to it (nevora_employee_contact_save, migration 0099). */
const contactView = (employee:string,workspace:string):SqlStatement => ({
  text:'SELECT nevora_employee_contact_view($1,$2) AS contact',values:[employee,workspace],
});
// Read the 0098 shape during a rolling upgrade. Never write a new unconfirmed email on that schema.
const contactVersionSql='GREATEST(e.updated_at,e.contact_updated_at)';
const contactScopeSql='e.id=$1 AND EXISTS(SELECT 1 FROM locations l WHERE l.id=e.primary_location_id AND l.workspace_id=$2)';
const contactPhoneOrEmptySql=`COALESCE(${contactPhoneSql},'')`;
const legacyContactView=(employee:string,workspace:string):SqlStatement=>({
  text:`SELECT jsonb_build_object('phone',${contactPhoneOrEmptySql},'email',${contactEmailSql},
    'version',${contactVersionSql}::text,'pending',NULL) AS contact
    FROM employees e WHERE ${contactScopeSql}`,
  values:[employee,workspace],
});
function missingContactFunction(error:unknown,name:string):boolean {
  return error instanceof Error && 'code' in error && error.code==='42883' &&
    error.message.startsWith(`function ${name}(`);
}
const hashToken = (token:string) => createHash('sha256').update(token).digest('hex');

/** The caller's own contact details with the open email change, and the workspace's time zone for the link's deadline. */
export async function readOwnEmployeeContactForEdit(
  proof:SessionMutationProof, executor:SqlExecutor=neonNotificationExecutor(),
):Promise<{contact:EmployeeContactState;timeZone:string}|null> {
  if (!isSelfServiceRole(proof.employee.role)) return null;
  try {
    const signal=AbortSignal.timeout(8000);
    const workspace=await readEmployeeWorkspace(executor,signal);
    const guards=[...employeeReadLimits,...workspaceReadGuard(workspace),
      {text:'SELECT id FROM employees WHERE id=$1 FOR SHARE',values:[proof.employee.id]},
      ...managementSessionStatements(proof,proof.employee.id,[proof.employee.role])];
    const {id,role}=proof.employee;
    const verify=managementSessionStatements(proof,id,[role]);
    const results=await executor.transaction([...guards,contactView(id,workspace.id),...verify],signal).catch(error=>{
      if (!missingContactFunction(error,'nevora_employee_contact_view')) throw error;
      return executor.transaction([...guards,legacyContactView(id,workspace.id),...verify],signal);
    });
    const contact=parseEmployeeContactState((results[guards.length]?.[0] as {contact?:unknown}|undefined)?.contact);
    return contact?{contact,timeZone:workspace.timeZone}:null;
  } catch {
    return null;
  }
}

export async function readOwnEmployeeContact(
  proof:SessionMutationProof, executor:SqlExecutor=neonNotificationExecutor(),
):Promise<EmployeeContactState|null> {
  return (await readOwnEmployeeContactForEdit(proof,executor))?.contact??null;
}

export type ContactSaveOptions = {
  /** Sends the confirmation link; null or absent when this company can't send account email. */
  delivery?: ContactEmailDelivery | null;
  /** The link's secret; tests pass a known one. */
  token?: string;
};

/** Saves the caller's own phone and asks for their contact email change against the version they were shown. A new
 * email is only stored as a request; its link goes to that address once the transaction commits. If the link can't be
 * sent, the request is withdrawn (a phone saved with it stays saved) and the answer says why. */
export async function saveOwnEmployeeContact(
  proof:SessionMutationProof, contact:EmployeeContact, executor:SqlExecutor=neonNotificationExecutor(), options:ContactSaveOptions={},
):Promise<EmployeeContactResult> {
  if (!isSelfServiceRole(proof.employee.role)) return {state:'unavailable'};
  const {id,role}=proof.employee;
  const phone=cleanContactPhone(contact.phone),email=cleanContactEmail(contact.email);
  const token=options.token??randomBytes(32).toString('base64url');
  try {
    const signal=AbortSignal.timeout(8000);
    const workspace=await readEmployeeWorkspace(executor,signal);
    const guards=[...employeeReadLimits,...workspaceReadGuard(workspace),
      {text:'SELECT id FROM employees WHERE id=$1 FOR UPDATE',values:[id]},
      ...managementSessionStatements(proof,id,[role])];
    const verify=managementSessionStatements(proof,id,[role]);
    const phoneToStore=contactPhoneToStore(phone,normalizePhoneNumber);
    const results=await executor.transaction([...guards,{
      text:`SELECT nevora_employee_contact_save($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS result,
        (SELECT first_name FROM employees WHERE id=$1) AS "firstName"`,
      values:[id,workspace.id,contact.version,phone,phoneToStore,email,
        validEmployeeContactEmail(email),!!options.delivery,hashToken(token),CONTACT_EMAIL_LINK_LIFETIME_SECONDS,CONTACT_EMAIL_DAILY_LIMIT],
    },...verify],signal).catch(error=>{
      if (!missingContactFunction(error,'nevora_employee_contact_save')) throw error;
      return null;
    });
    if (!results) {
      const legacy=await executor.transaction([...guards,{
        text:`UPDATE employees e SET phone=$5,
          contact_updated_at=GREATEST(clock_timestamp(),${contactVersionSql}+interval '1 microsecond')
          WHERE ${contactScopeSql} AND ${contactVersionSql}::text=$3 AND lower(${contactEmailSql})=lower($6)
            AND $5::text IS NOT NULL AND ${contactPhoneOrEmptySql} NOT IN ($4,$5)`,
        values:[id,workspace.id,contact.version,phone,phoneToStore,email],
      },legacyContactView(id,workspace.id),...verify],signal);
      const current=parseEmployeeContactState((legacy[guards.length+1]?.[0] as {contact?:unknown}|undefined)?.contact);
      if (!current) return {state:'unavailable'};
      if (current.email.toLowerCase()!==email.toLowerCase()) return {state:'email_unavailable'};
      if (current.phone===phone || current.phone===phoneToStore) return {state:'saved',contact:current};
      if (!phoneToStore) return {state:'invalid_phone'};
      return {state:'conflict',contact:current};
    }
    const row=results[guards.length]?.[0] as {result?:{state?:string;contact?:unknown;request?:unknown};firstName?:string|null}|undefined;
    const state=row?.result?.state;
    const current=parseEmployeeContactState(row?.result?.contact);
    if (state==='conflict') return current?{state,contact:current}:{state};
    if (state==='invalid_phone'||state==='invalid_email'||state==='email_taken'||state==='email_limited'||state==='email_unavailable') return {state};
    if (state!=='saved'||!current) return {state:'unavailable'};
    const request=row?.result?.request as {email?:unknown;expiresAt?:unknown}|null|undefined;
    if (!request||typeof request.email!=='string'||typeof request.expiresAt!=='string') return {state:'saved',contact:current};
    try {
      if (!options.delivery) throw Error('Contact email delivery unavailable');
      await options.delivery.confirm(request.email,token,{companyName:workspace.name,firstName:row?.firstName??null,
        expiresAt:request.expiresAt,timeZone:workspace.timeZone});
      return {state:'saved',contact:current,sentTo:request.email};
    } catch (error) {
      // No link went out, or its outcome is unknown: withdraw the request so the screen never says a link was sent.
      reportHandledServerError(error,'employee-profile:contact-email-request');
      await executor.transaction([{text:`UPDATE employee_contact_email_changes SET cancelled_at=clock_timestamp()
        WHERE token_hash=$1 AND confirmed_at IS NULL AND cancelled_at IS NULL`,values:[hashToken(token)]}]).catch(()=>undefined);
      return {state:internationalEmail(request.email)?'email_unsupported':'email_not_sent',contact:{...current,pending:null}};
    }
  } catch {
    return {state:'unavailable'};
  }
}

/** Withdraws the caller's open contact email change; its link stops working. */
export async function cancelOwnEmployeeContactEmail(
  proof:SessionMutationProof, executor:SqlExecutor=neonNotificationExecutor(),
):Promise<EmployeeContactCancelResult> {
  if (!isSelfServiceRole(proof.employee.role)) return {state:'unavailable'};
  const {id,role}=proof.employee;
  try {
    const signal=AbortSignal.timeout(8000);
    const workspace=await readEmployeeWorkspace(executor,signal);
    const guards=[...employeeReadLimits,...workspaceReadGuard(workspace),
      {text:'SELECT id FROM employees WHERE id=$1 FOR UPDATE',values:[id]},
      ...managementSessionStatements(proof,id,[role]),
      {text:`UPDATE employee_contact_email_changes SET cancelled_at=clock_timestamp()
        WHERE employee_id=$1 AND confirmed_at IS NULL AND cancelled_at IS NULL`,values:[id]}];
    const results=await executor.transaction([...guards,contactView(id,workspace.id),
      ...managementSessionStatements(proof,id,[role])],signal);
    const contact=parseEmployeeContactState((results[guards.length]?.[0] as {contact?:unknown}|undefined)?.contact);
    return contact?{state:'cancelled',contact}:{state:'unavailable'};
  } catch {
    return {state:'unavailable'};
  }
}

/** Opens the link from the confirmation email. No session: the link proves the mailbox. */
export async function confirmEmployeeContactEmail(
  token:string, executor:SqlExecutor=neonNotificationExecutor(),
):Promise<EmployeeContactConfirmResult> {
  const results=await executor.transaction([...employeeReadLimits,
    {text:'SELECT nevora_employee_contact_email_confirm($1) AS result',values:[hashToken(token)]}],AbortSignal.timeout(8000));
  const result=(results[employeeReadLimits.length]?.[0] as {result?:{state?:unknown;email?:unknown}}|undefined)?.result;
  if (result?.state==='confirmed'&&typeof result.email==='string') return {state:'confirmed',email:result.email};
  return result?.state==='expired'||result?.state==='invalid'||result?.state==='taken'?{state:result.state}:{state:'unavailable'};
}
