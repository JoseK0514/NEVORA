import 'server-only';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import type {Workspace} from '@/lib/domain';
import type {SqlExecutor, SqlStatement} from '@/lib/notifications/types';
import type {SessionMutationProof} from '@/lib/shift-changes/types';
import {neonNotificationExecutor} from '@/lib/data/notification-transactions';
import {getWorkspace} from '@/lib/data/workspaces';
import {managementSessionStatements} from '@/lib/data/management-session';
import {publicWorkspaceToken} from '@/lib/workspace-routing/token-envelope.server';
import type {InvitationCommand, InvitationResult} from './model';
import {assertion, bucket, eligibility, invitationEmailFingerprint, invitationProofDigest, operationRead, ownerGuards, targetRead} from './service.server';

/** Invite by QR code (Jose, Dec 7, 2026: "A, 15-minute QR"; docs/native/phase-4-plan.md; migration 0105).
 *
 * The Owner's phone shows the invitation link as a QR code instead of emailing it. It is the same invitation the email
 * sends (company_invitations, single use, only the digest stored, the open invitation retired) under the same Owner
 * guards and issue limits (3 per person and 300 per company each 15 minutes, shared with email invitations), with two
 * differences: it works for 15 minutes, and it records a QR issue (company_invitation_qr_issues) instead of an email
 * delivery, so its status reads SHOWN_IN_PERSON. The bearer exists only in this
 * call's memory and in the reply; a replay of the same operation returns no link. Using it queues a notice to the
 * person's registered email (qr-notice.server.ts). */
export const QR_INVITATION_MINUTES = 15;

export type QrInvitationResult =
 |{state:'issued';link:string|null;expiresAt:string}
 |Exclude<InvitationResult,{state:'saved'}>;

/** Where the link points (the workspace's public origin, as in invitation emails). null: this company can't send
 * account email, so the activation notice couldn't go out and a QR isn't offered. */
export type QrChannel = {origin:string}|null;

// The same refusal as the email invitation's (service.server.ts `unavailable`).
const unavailable: QrInvitationResult = {state:'unavailable',reason:'source_unavailable'};
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
const iso = "to_char(expires_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')";

async function expiry(workspace: Workspace, invitationId: string, executor: SqlExecutor): Promise<string> {
 const [row]=await executor.query<{expiresAt:string}>({text:`SELECT ${iso} AS "expiresAt" FROM company_invitations WHERE workspace_id=$1 AND id=$2`,values:[workspace.id,invitationId]});
 if(!row)throw Error('company_access_qr_invitation_missing');
 return row.expiresAt;
}

export async function issueInvitationQr(proof: SessionMutationProof, employeeId: string, command: InvitationCommand,
 channel: QrChannel, executor: SqlExecutor=neonNotificationExecutor()): Promise<QrInvitationResult> {
 if(command.action!=='ISSUE') return {state:'invalid',fieldErrors:[{field:'invitation',message:'Invalid invitation command.'}]};
 let workspace:Workspace|undefined;
 let attemptedMutation=false;
 // Its own hash space: an operation ID used for an email invitation never replays as a QR, and the reverse.
 const hash=sha256(JSON.stringify({employeeId,command,channel:'QR'}));
 try {
  workspace=await getWorkspace(executor);
  const old=await operationRead(proof,workspace,command.operationId,executor);
  if(old) return old.commandHash===hash?{state:'issued',link:null,expiresAt:await expiry(workspace,old.receipt.invitationId,executor)}:{state:'conflict',reason:'changed_replay'};
  if(!channel) return {state:'unavailable',reason:'delivery_unavailable'};
  const target=await targetRead(proof,workspace,employeeId,executor);
  if(!target) return unavailable;
  const concurrent=await operationRead(proof,workspace,command.operationId,executor);
  if(concurrent) return concurrent.commandHash===hash?{state:'issued',link:null,expiresAt:await expiry(workspace,concurrent.receipt.invitationId,executor)}:{state:'conflict',reason:'changed_replay'};
  if(target.invitationRevision!==command.expectedInvitationRevision) return {state:'conflict',reason:'invitation_changed'};
  if(target.employeeVersion!==command.expectedEmployeeVersion) return {state:'conflict',reason:'employee_changed'};
  if(eligibility(target)!=='INVITABLE') return {state:'invalid',fieldErrors:[{field:'employee',message:'This employee cannot receive an invitation.'}]};
  const invitationId=randomUUID();
  const bearer=randomBytes(32).toString('base64url');
  const guards=ownerGuards(proof,workspace,[employeeId]);
  const statements:SqlStatement[]=[...guards,
   assertion('NOT EXISTS(SELECT 1 FROM company_access_operations WHERE workspace_id=$1 AND actor_employee_id=$2 AND operation_id=$3)',[workspace.id,proof.employee.id,command.operationId],'company_access_existing_operation'),
   assertion('COALESCE((SELECT max(revision) FROM company_invitations WHERE workspace_id=$1 AND employee_id=$2),0)=$3',[workspace.id,employeeId,command.expectedInvitationRevision],'company_access_invitation_changed'),
   assertion(`EXISTS(SELECT 1 FROM employees e JOIN locations l ON l.id=e.primary_location_id WHERE e.id=$1 AND e.active AND e.updated_at::text=$2
     AND l.workspace_id=$3 AND e.id<>$4 AND e.email=$5 AND NOT EXISTS(SELECT 1 FROM employee_credentials c WHERE c.employee_id=e.id))`,
     [employeeId,command.expectedEmployeeVersion,workspace.id,proof.employee.id,target.email],'company_access_employee_changed'),
   assertion(`COALESCE((SELECT attempts FROM company_invitation_issue_counters WHERE workspace_id=$1 AND bucket_start=${bucket} AND kind='TARGET' AND subject=$2),0)<3
    AND COALESCE((SELECT attempts FROM company_invitation_issue_counters WHERE workspace_id=$1 AND bucket_start=${bucket} AND kind='GLOBAL' AND subject=''),0)<300`,[workspace.id,employeeId],'company_access_issue_limited'),
   {text:`DELETE FROM company_invitation_issue_counters WHERE workspace_id=$1 AND bucket_start<${bucket}-interval '24 hours'`,values:[workspace.id]},
   {text:`INSERT INTO company_invitation_issue_counters VALUES($1,${bucket},'GLOBAL','',1) ON CONFLICT(workspace_id,bucket_start,kind,subject) DO UPDATE SET attempts=company_invitation_issue_counters.attempts+1`,values:[workspace.id]},
   {text:`INSERT INTO company_invitation_issue_counters VALUES($1,${bucket},'TARGET',$2,1) ON CONFLICT(workspace_id,bucket_start,kind,subject) DO UPDATE SET attempts=company_invitation_issue_counters.attempts+1`,values:[workspace.id,employeeId]},
   // Any earlier link for this person, emailed or QR, stops working.
   {text:"UPDATE company_invitations SET retired_at=clock_timestamp(),retired_reason='REISSUED' WHERE workspace_id=$1 AND employee_id=$2 AND consumed_at IS NULL AND retired_at IS NULL",values:[workspace.id,employeeId]},
   {text:`WITH now AS MATERIALIZED(SELECT clock_timestamp() AS value)
    INSERT INTO company_invitations(workspace_id,id,employee_id,revision,target_version,email_fingerprint,issuer_employee_id,issuer_generation,proof_digest,issued_at,expires_at)
    SELECT $1,$2,$3,company_access_next_revision($4),$5,$6,$7,v.generation,$8,now.value,now.value+interval '${QR_INVITATION_MINUTES} minutes'
     FROM operational_subject_versions v CROSS JOIN now WHERE v.workspace_id=$1 AND v.employee_id=$7`,
    values:[workspace.id,invitationId,employeeId,command.expectedInvitationRevision,command.expectedEmployeeVersion,invitationEmailFingerprint(target.email!),proof.employee.id,invitationProofDigest(bearer)]},
   // The truthful delivery state: this invitation went to the Owner's phone, not to an email (migration 0105).
   {text:"INSERT INTO company_invitation_qr_issues(workspace_id,invitation_id,employee_id,issuer_employee_id) VALUES($1,$2,$3,$4)",values:[workspace.id,invitationId,employeeId,proof.employee.id]},
   assertion(`EXISTS(SELECT 1 FROM company_invitations WHERE workspace_id=$1 AND id=$2 AND expires_at<=issued_at+interval '${QR_INVITATION_MINUTES} minutes')`,[workspace.id,invitationId],'company_access_qr_lifetime'),
   {text:"INSERT INTO company_invitation_events(workspace_id,id,invitation_id,action,actor_employee_id) VALUES($1,$2,$3,'ISSUE',$4)",values:[workspace.id,randomUUID(),invitationId,proof.employee.id]},
   {text:`INSERT INTO company_access_operations(workspace_id,actor_employee_id,operation_id,employee_id,kind,command_hash,receipt)
    SELECT $1::text,$2::text,$3::uuid,$4::text,'INVITATION',$5::text,jsonb_build_object('operationId',$3::uuid::text,'invitationId',i.id::text,'revision',i.revision,'employeeId',$4::text,
    'action','ISSUE','committedAt',clock_timestamp()::text,'expiresAt',i.expires_at::text,'delivery','SHOWN_IN_PERSON')
    FROM company_invitations i WHERE i.workspace_id=$1 AND i.id=$6 RETURNING receipt`,values:[workspace.id,proof.employee.id,command.operationId,employeeId,hash,invitationId]},
   {text:`SELECT ${iso} AS "expiresAt" FROM company_invitations WHERE workspace_id=$1 AND id=$2`,values:[workspace.id,invitationId]},
  ];
  const expiryIndex=statements.length-1;
  statements.push(...managementSessionStatements(proof,proof.employee.id,['OWNER']));
  attemptedMutation=true;
  const result=await executor.transaction(statements);
  const expiresAt=(result[expiryIndex]?.[0] as {expiresAt?:string}|undefined)?.expiresAt;
  if(!expiresAt) return {state:'outcome_unknown',operationId:command.operationId};
  // The link exists only in this reply. If it can't be built, the invitation stays unused and a new QR replaces it.
  try {
   const sealed=await publicWorkspaceToken('INVITATION',bearer,Date.parse(expiresAt));
   return {state:'issued',link:`${channel.origin}/activate#proof=${sealed}`,expiresAt};
  } catch {return {state:'issued',link:null,expiresAt};}
 } catch(error) {
  const message=error instanceof Error?error.message:'';
  if(message.includes('company_access_existing_operation')&&workspace) {
   try {const row=await operationRead(proof,workspace,command.operationId,executor);if(row)return row.commandHash===hash?{state:'issued',link:null,expiresAt:await expiry(workspace,row.receipt.invitationId,executor)}:{state:'conflict',reason:'changed_replay'};}catch{}
  }
  if(message.includes('company_access_employee_changed'))return {state:'conflict',reason:'employee_changed'};
  if(message.includes('company_access_invitation_changed'))return {state:'conflict',reason:'invitation_changed'};
  if(message.includes('company_access_issue_limited')) {
   try {const [r]=await executor.query<{retryAfterMs:number}>({text:`SELECT ceil(EXTRACT(epoch FROM(${bucket}+interval '15 minutes'-clock_timestamp()))*1000)::integer AS "retryAfterMs"`,values:[]});return {state:'limited',retryAfterMs:Math.max(1,r.retryAfterMs)};}catch{}
  }
  const code=error&&typeof error==='object'&&'code' in error?String(error.code):'';
  const knownRollback=/^[0-9A-Z]{5}$/.test(code)&&!code.startsWith('08');
  return attemptedMutation&&!knownRollback?{state:'outcome_unknown',operationId:command.operationId}:unavailable;
 }
}
