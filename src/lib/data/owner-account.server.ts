import 'server-only';
import {createHash,randomBytes} from 'node:crypto';
import type {SessionMutationProof} from '../shift-changes/types';
import type {SqlExecutor,SqlStatement} from '../notifications/types';
import {neonNotificationExecutor} from './notification-transactions';
import {isManagementAuthorizationError,managementSessionStatements} from './management-session';
import {getWorkspace,workspaceReadGuard} from './workspaces';
import {employeeReadLimits,readEmployeeWorkspace} from './employee-profile.server';
import {contactPhoneToStore,internationalEmail,parseEmployeeContactState,validEmployeeContactEmail} from '../employee-contact';
import {OWNER_EMAIL_DAILY_LIMIT,OWNER_EMAIL_LINK_LIFETIME_SECONDS,type OwnerAccountState,type OwnerEmailCancelResult,
  type OwnerEmailConfirmResult,type OwnerEmailResult,type OwnerPhoneResult} from '../owner-account';
import type {OwnerEmailDelivery} from '../owner-email-delivery.server';
import {admitLogin,releaseLoginAddress} from '../auth/login-limits.server';
import {verifyPassword} from '../auth/password';
import {reportHandledServerError} from '../server-error';
import {normalizePhoneNumber} from '../phone';

/** The Owner's own phone and sign-in email (Jose, Dec 6, 2026, option A; migration 0104). The phone saves at once, as
 * on the web. A new sign-in email needs the current password, counted like a sign-in attempt; a single-use link then
 * goes to the new address, and employees.email changes only when it is opened. The old address is told afterwards.
 * Every read and write proves the Owner's session in the same transaction. `executor` is for the integration tests. */

const hashToken=(token:string)=>createHash('sha256').update(token).digest('hex');
const OWNER=['OWNER'] as const;
const view=(id:string,workspace:string):SqlStatement=>({text:'SELECT nevora_owner_account_view($1,$2) AS account',values:[id,workspace]});
const parse=(row:unknown)=>parseEmployeeContactState((row as {account?:unknown}|undefined)?.account) as OwnerAccountState|null;

async function guarded(proof:SessionMutationProof,executor:SqlExecutor,lock:'SHARE'|'UPDATE'){
 const signal=AbortSignal.timeout(8000);
 const workspace=await readEmployeeWorkspace(executor,signal);
 const id=proof.employee.id;
 const guards=[...employeeReadLimits,...workspaceReadGuard(workspace),
  {text:`SELECT id FROM employees WHERE id=$1 FOR ${lock}`,values:[id]},...managementSessionStatements(proof,id,OWNER)];
 return {signal,workspace,id,guards,verify:managementSessionStatements(proof,id,OWNER)};
}

/** The Owner's phone, sign-in email, version and open email change, and the time zone the link's deadline is told in. */
export async function readOwnerAccount(proof:SessionMutationProof,executor:SqlExecutor=neonNotificationExecutor()):
 Promise<{account:OwnerAccountState;timeZone:string}|null>{
 if(proof.employee.role!=='OWNER')return null;
 try{
  const {signal,workspace,id,guards,verify}=await guarded(proof,executor,'SHARE');
  const results=await executor.transaction([...guards,view(id,workspace.id),...verify],signal);
  const account=parse(results[guards.length]?.[0]);
  return account?{account,timeZone:workspace.timeZone}:null;
 }catch{
  return null;
 }
}

/** Saves the Owner's phone against the version they were shown. */
export async function saveOwnerPhone(proof:SessionMutationProof,typed:{phone:string;version:string},
 executor:SqlExecutor=neonNotificationExecutor()):Promise<OwnerPhoneResult>{
 if(proof.employee.role!=='OWNER')return {state:'unavailable'};
 try{
  const {signal,workspace,id,guards,verify}=await guarded(proof,executor,'UPDATE');
  const results=await executor.transaction([...guards,{
   text:'SELECT nevora_owner_phone_save($1,$2,$3,$4,$5) AS result',
   values:[id,workspace.id,typed.version,typed.phone,contactPhoneToStore(typed.phone,normalizePhoneNumber)],
  },...verify],signal);
  const result=(results[guards.length]?.[0] as {result?:{state?:string;account?:unknown}}|undefined)?.result;
  const account=parse(result);
  if(result?.state==='saved'&&account)return {state:'saved',account};
  if(result?.state==='conflict')return account?{state:'conflict',account}:{state:'conflict'};
  return result?.state==='invalid_phone'?{state:'invalid_phone'}:{state:'unavailable'};
 }catch{
  return {state:'unavailable'};
 }
}

export type OwnerEmailOptions={
 /** Sends the link; null when this company can't send account email. */
 delivery:OwnerEmailDelivery|null;
 /** The caller's network address, for the sign-in attempt limits. */
 address:string|null;
 /** The link's secret; tests pass a known one. */
 token?:string;
};

/** Asks to change the Owner's sign-in email, or (`resend`) sends the open request's link again. A new address needs the
 * current password first; a wrong one is counted like a failed sign-in. The request is stored before its link goes
 * out; if the link can't be sent, the request is withdrawn and the answer says so. */
export async function requestOwnerEmailChange(proof:SessionMutationProof,typed:{currentPassword:string;email:string}|{resend:true},
 options:OwnerEmailOptions,executor:SqlExecutor=neonNotificationExecutor()):Promise<OwnerEmailResult>{
 if(proof.employee.role!=='OWNER')return {state:'session_ended'};
 const id=proof.employee.id;
 const token=options.token??randomBytes(32).toString('base64url');
 try{
  if(!('resend' in typed)){
   const workspace=await getWorkspace(executor);
   const [reviewed]=await executor.query<{hash:string}>({
    text:`SELECT c.password_hash AS hash
      FROM employee_sessions s JOIN employees e ON e.id=s.employee_id
      JOIN locations l ON l.id=e.primary_location_id JOIN employee_credentials c ON c.employee_id=e.id
      WHERE s.token_hash=$1 AND e.id=$2 AND l.workspace_id=$3 AND e.active AND e.role='OWNER'
        AND s.expires_at>clock_timestamp() AND NOT c.must_change_password`,
    values:[proof.sessionTokenHash,id,workspace.id],
   });
   if(!reviewed)return {state:'session_ended'};
   const admission=await admitLogin(id,options.address,executor);
   if(!admission.admitted)return {state:'limited'};
   if(!(await verifyPassword(typed.currentPassword,reviewed.hash)))return {state:'wrong_password'};
   await releaseLoginAddress(options.address,admission,executor).catch(()=>undefined);
  }
  const email='resend' in typed?null:typed.email;
  const {signal,workspace,guards,verify}=await guarded(proof,executor,'UPDATE');
  const results=await executor.transaction([...guards,{
   text:`SELECT nevora_owner_email_request($1,$2,$3,$4,$5,$6,$7,$8) AS result,(SELECT first_name FROM employees WHERE id=$1) AS "firstName"`,
   values:[id,workspace.id,email,email===null||(email!==''&&validEmployeeContactEmail(email)),!!options.delivery,hashToken(token),
    OWNER_EMAIL_LINK_LIFETIME_SECONDS,OWNER_EMAIL_DAILY_LIMIT],
  },...verify],signal);
  const row=results[guards.length]?.[0] as {result?:{state?:string;account?:unknown;request?:unknown};firstName?:string|null}|undefined;
  const state=row?.result?.state;
  if(state==='same_email'||state==='invalid_email'||state==='email_taken'||state==='email_limited'||state==='email_unavailable'||state==='no_request')return {state};
  const account=parse(row?.result);
  const request=row?.result?.request as {email?:unknown;expiresAt?:unknown}|null|undefined;
  if(state!=='requested'||!account||!request||typeof request.email!=='string'||typeof request.expiresAt!=='string')return {state:'unavailable'};
  try{
   if(!options.delivery)throw Error('Owner email delivery unavailable');
   await options.delivery.confirm(request.email,token,{companyName:workspace.name,firstName:row?.firstName??null,
    expiresAt:request.expiresAt,timeZone:workspace.timeZone});
   return {state:'sent',account,sentTo:request.email};
  }catch(error){
   // No link went out, or its outcome is unknown: withdraw the request so the screen never says a link was sent.
   reportHandledServerError(error,'owner-account:email-request');
   await executor.transaction([{text:`UPDATE owner_email_changes SET cancelled_at=clock_timestamp()
     WHERE token_hash=$1 AND confirmed_at IS NULL AND cancelled_at IS NULL`,values:[hashToken(token)]}]).catch(()=>undefined);
   return {state:internationalEmail(request.email)?'email_unsupported':'email_not_sent',account:{...account,pending:null}};
  }
 }catch(error){
  if(isManagementAuthorizationError(error))return {state:'session_ended'};
  return {state:'unavailable'};
 }
}

/** Withdraws the Owner's open email change; its link stops working. */
export async function cancelOwnerEmailChange(proof:SessionMutationProof,executor:SqlExecutor=neonNotificationExecutor()):Promise<OwnerEmailCancelResult>{
 if(proof.employee.role!=='OWNER')return {state:'unavailable'};
 try{
  const {signal,workspace,id,guards,verify}=await guarded(proof,executor,'UPDATE');
  const results=await executor.transaction([...guards,{text:'SELECT nevora_owner_email_cancel($1,$2) AS result',values:[id,workspace.id]},...verify],signal);
  const result=(results[guards.length]?.[0] as {result?:{state?:string;account?:unknown}}|undefined)?.result;
  const account=parse(result);
  return result?.state==='cancelled'&&account?{state:'cancelled',account}:{state:'unavailable'};
 }catch{
  return {state:'unavailable'};
 }
}

/** Opens the link from the email. No session: the link proves the mailbox. Once confirmed, the old address is told;
 * that notice never changes the answer. */
export async function confirmOwnerEmailChange(token:string,delivery:Pick<OwnerEmailDelivery,'notifyChanged'>|null,
 executor:SqlExecutor=neonNotificationExecutor()):Promise<OwnerEmailConfirmResult>{
 const results=await executor.transaction([...employeeReadLimits,
  {text:'SELECT nevora_owner_email_confirm($1) AS result',values:[hashToken(token)]}],AbortSignal.timeout(8000));
 const result=(results[employeeReadLimits.length]?.[0] as {result?:{state?:unknown;email?:unknown;previousEmail?:unknown;firstName?:unknown}}|undefined)?.result;
 if(result?.state==='confirmed'&&typeof result.email==='string'){
  if(typeof result.previousEmail==='string'&&result.previousEmail&&delivery){
   try{
    const workspace=await getWorkspace(executor);
    await delivery.notifyChanged(result.previousEmail,{companyName:workspace.name,timeZone:workspace.timeZone,newEmail:result.email,
     firstName:typeof result.firstName==='string'?result.firstName:null});
   }catch(error){
    reportHandledServerError(error,'owner-account:email-changed-notice');
   }
  }
  return {state:'confirmed',email:result.email};
 }
 return result?.state==='expired'||result?.state==='invalid'||result?.state==='taken'?{state:result.state}:{state:'unavailable'};
}
