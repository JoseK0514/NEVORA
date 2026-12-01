import 'server-only';
import type {SessionMutationProof} from '../shift-changes/types';
import type {SqlExecutor,SqlStatement} from '../notifications/types';
import type {Workspace} from '../domain';
import {parseEmployeeView,type EmployeeViewSnapshot} from '../employee-view';
import {neonNotificationExecutor} from './notification-transactions';
import {assertManagementProof,isManagementAuthorizationError,managementSessionStatements} from './management-session';
import {getWorkspace,workspaceReadSql,workspaceReadGuard} from './workspaces';
import type {EmployeeContact,EmployeeContactResult} from '../employee-contact';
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
export async function readEmployeeProfile(proof:SessionMutationProof,executor:SqlExecutor=neonNotificationExecutor()):Promise<EmployeeViewSnapshot>{
 try{assertEmployeeViewProof(proof);}catch{return {state:'unavailable',reason:'access_denied'};}
 try{
  const signal=AbortSignal.timeout(8000),workspace=await readEmployeeWorkspace(executor,signal),guards=[...employeeReadLimits,...employeeViewGuards(proof,workspace)];
  const results=await executor.transaction([...guards,{text:`SELECT jsonb_build_object('state','ready','kind','profile','observedAt',clock_timestamp(),
    'validForMs',LEAST(45000,FLOOR(EXTRACT(EPOCH FROM (s.expires_at-clock_timestamp()))*1000)),
    'profile',jsonb_build_object('email',NULLIF(trim(COALESCE(e.contact_email,e.email)),''),'phone',NULLIF(trim(e.phone),''),'name',trim(e.first_name||' '||e.last_name),'role',CASE e.role WHEN 'LEAD' THEN 'Lead' ELSE 'Employee' END,
      'workspace',w.name,'timeZone',w.time_zone,'locations',COALESCE((SELECT jsonb_agg(l.short_name ORDER BY l.id)
        FROM locations l WHERE l.workspace_id=w.id AND l.active AND (l.id=e.primary_location_id OR EXISTS(SELECT 1 FROM employee_location_eligibility el WHERE el.employee_id=e.id AND el.location_id=l.id))),'[]'::jsonb))) AS snapshot
    FROM employees e JOIN employee_sessions s ON s.employee_id=e.id JOIN workspaces w ON w.id=$3
    WHERE e.id=$1 AND s.token_hash=$2`,values:[proof.employee.id,proof.sessionTokenHash,workspace.id]},
    ...managementSessionStatements(proof,proof.employee.id,[proof.employee.role])],signal);
  return parseEmployeeView((results[guards.length]?.[0] as {snapshot:unknown})?.snapshot,'profile');
 }catch(error){return {state:'unavailable',reason:isManagementAuthorizationError(error)?'access_denied':'read_failed'};}
}

const contactFields = `trim(e.phone) AS phone, trim(COALESCE(e.contact_email,e.email,'')) AS email,
  e.updated_at::text AS version`;
const contactScope = `e.id=$1 AND EXISTS(
  SELECT 1 FROM locations home WHERE home.id=e.primary_location_id AND home.workspace_id=$2
)`;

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
  const emailValid=!contact.email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email);
  try {
    const signal=AbortSignal.timeout(8000);
    const workspace=await readEmployeeWorkspace(executor,signal);
    const guards=[...employeeReadLimits,...workspaceReadGuard(workspace),
      {text:'SELECT id FROM employees WHERE id=$1 FOR UPDATE',values:[id]},
      ...managementSessionStatements(proof,id,[role])];
    const results=await executor.transaction([...guards,{
      // Update only a reviewed version. A repeated submission can confirm that
      // its requested values are already stored without advancing the version.
      // Advance only pending registrations tied to the immediately preceding
      // version. A contact edit cannot revive a challenge made stale elsewhere.
      text:`WITH contact_update AS (UPDATE employees e SET
        phone=COALESCE($4,e.phone),
        contact_email=CASE WHEN trim(COALESCE(e.contact_email,e.email,''))=$5 THEN e.contact_email ELSE $5 END,
        updated_at=GREATEST(clock_timestamp(),e.updated_at+interval '1 microsecond')
        WHERE ${contactScope} AND e.updated_at::text=$6
          AND ($4::text IS NOT NULL OR trim(e.phone)=$3)
          AND ($7::boolean OR trim(COALESCE(e.contact_email,e.email,''))=$5)
          AND (trim(e.phone) IS DISTINCT FROM COALESCE($4,$3) OR trim(COALESCE(e.contact_email,e.email,''))<>$5)
        RETURNING e.id,e.updated_at)
        UPDATE auth_passkey_challenges p SET employee_updated_at=contact_update.updated_at
        FROM contact_update WHERE p.employee_id=contact_update.id AND p.purpose='register'
          AND p.employee_updated_at=$6::timestamptz AND p.expires_at>clock_timestamp()`,
      values:[id,workspace.id,contact.phone,normalizedPhone,contact.email,contact.version,emailValid],
    },{
      text:`SELECT ${contactFields} FROM employees e WHERE ${contactScope}`,
      values:[id,workspace.id],
    },...managementSessionStatements(proof,id,[role])],signal);
    const saved=results[guards.length+1]?.[0] as EmployeeContact|undefined;
    if (!saved) return {state:'unavailable'};
    if (saved.phone===(normalizedPhone??contact.phone) && saved.email===contact.email) return {state:'saved',contact:saved};
    if (saved.version!==contact.version) return {state:'conflict'};
    if (normalizedPhone===null && saved.phone!==contact.phone) return {state:'invalid_phone'};
    if (!emailValid && saved.email!==contact.email) return {state:'invalid_email'};
    return {state:'unavailable'};
  } catch {
    return {state:'unavailable'};
  }
}
