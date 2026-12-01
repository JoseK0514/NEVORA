import 'server-only';
import type {SessionMutationProof} from '../shift-changes/types';
import type {SqlExecutor,SqlStatement} from '../notifications/types';
import type {Workspace} from '../domain';
import {parseEmployeeView,type EmployeeViewSnapshot} from '../employee-view';
import {neonNotificationExecutor} from './notification-transactions';
import {assertManagementProof,isManagementAuthorizationError,managementSessionStatements} from './management-session';
import {getWorkspace,workspaceReadSql,workspaceReadGuard} from './workspaces';
import {validEmployeeContactEmail,type EmployeeContact,type EmployeeContactResult} from '../employee-contact';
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
const contactVersionSql = 'GREATEST(e.updated_at,e.contact_updated_at)::text';
const contactScope = `e.id=$1 AND EXISTS(
  SELECT 1 FROM locations home WHERE home.id=e.primary_location_id AND home.workspace_id=$2
)`;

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

const contactFields = `${contactPhoneSql} AS phone, ${contactEmailSql} AS email, ${contactVersionSql} AS version`;

export async function readOwnEmployeeContact(
  proof:SessionMutationProof, executor:SqlExecutor=neonNotificationExecutor(),
):Promise<EmployeeContact|null> {
  if (!isSelfServiceRole(proof.employee.role)) return null;
  try {
    const signal=AbortSignal.timeout(8000);
    const workspace=await readEmployeeWorkspace(executor,signal);
    const guards=[...employeeReadLimits,...workspaceReadGuard(workspace),
      {text:'SELECT id FROM employees WHERE id=$1 FOR SHARE',values:[proof.employee.id]},
      ...managementSessionStatements(proof,proof.employee.id,[proof.employee.role])];
    const results=await executor.transaction([...guards,{
      text:`SELECT ${contactFields} FROM employees e WHERE ${contactScope}`,
      values:[proof.employee.id,workspace.id],
    },...managementSessionStatements(proof,proof.employee.id,[proof.employee.role])],signal);
    return (results[guards.length]?.[0] as EmployeeContact|undefined)??null;
  } catch {
    return null;
  }
}

export async function saveOwnEmployeeContact(
  proof:SessionMutationProof, contact:EmployeeContact, executor:SqlExecutor=neonNotificationExecutor(),
):Promise<EmployeeContactResult> {
  if (!isSelfServiceRole(proof.employee.role)) return {state:'unavailable'};
  const {id,role}=proof.employee;
  const normalizedPhone=contact.phone && (/^[+()\d .-]+$/.test(contact.phone) ? normalizePhoneNumber(contact.phone) : null);
  const emailValid=validEmployeeContactEmail(contact.email);
  try {
    const signal=AbortSignal.timeout(8000);
    const workspace=await readEmployeeWorkspace(executor,signal);
    const guards=[...employeeReadLimits,...workspaceReadGuard(workspace),
      {text:'SELECT id FROM employees WHERE id=$1 FOR UPDATE',values:[id]},
      ...managementSessionStatements(proof,id,[role])];
    const results=await executor.transaction([...guards,{
      // Update only a reviewed version. A repeated submission can confirm that
      // its requested values are already stored without advancing the version.
      // The contact revision advances independently of the passkey and sign-in revision.
      text:`UPDATE employees e SET
        phone=CASE WHEN ${contactPhoneSql}=$3 THEN e.phone ELSE $4 END,
        contact_email=CASE WHEN ${contactEmailSql}=$5 THEN e.contact_email ELSE $5 END,
        contact_updated_at=GREATEST(clock_timestamp(),GREATEST(e.updated_at,e.contact_updated_at)+interval '1 microsecond')
        WHERE ${contactScope} AND ${contactVersionSql}=$6
          AND ($4::text IS NOT NULL OR ${contactPhoneSql}=$3)
          AND ($7::boolean OR ${contactEmailSql}=$5)
          AND ((${contactPhoneSql}<>$3 AND ${contactPhoneSql} IS DISTINCT FROM $4) OR ${contactEmailSql}<>$5)
        RETURNING e.id`,
      values:[id,workspace.id,contact.phone,normalizedPhone,contact.email,contact.version,emailValid],
    },{
      text:`SELECT ${contactFields} FROM employees e WHERE ${contactScope}`,
      values:[id,workspace.id],
    },...managementSessionStatements(proof,id,[role])],signal);
    const saved=results[guards.length+1]?.[0] as EmployeeContact|undefined;
    if (!saved) return {state:'unavailable'};
    if ((saved.phone===contact.phone || saved.phone===normalizedPhone) && saved.email===contact.email) return {state:'saved',contact:saved};
    if (saved.version!==contact.version) return {state:'conflict'};
    if (normalizedPhone===null && saved.phone!==contact.phone) return {state:'invalid_phone'};
    if (!emailValid && saved.email!==contact.email) return {state:'invalid_email'};
    return {state:'unavailable'};
  } catch {
    return {state:'unavailable'};
  }
}
