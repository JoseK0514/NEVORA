import 'server-only';
import type {SqlExecutor} from '@/lib/notifications/types';
import {neonNotificationExecutor} from '@/lib/data/notification-transactions';
import {qrActivationNoticeEmail, type AccountEmail} from '../account-email-copy';
import {validRegisteredEmail} from '../mail-transport.server';
import {accountEmailChannel} from '@/lib/employee-contact-delivery.server';
import {workspaceRuntimeEnvironment} from '@/lib/workspace-routing/runtime-config.server';

/** The notice after an account is set up from a QR code (Jose, Dec 7, 2026, "A, 15-minute QR"; migration 0105).
 * Using a QR invitation queues a row in company_invitation_qr_notices in the activation's transaction
 * (claim.server.ts). This sends
 * queued notices to each person's registered email: right after the activation, and again on later calls for any
 * that didn't go out (at most 5 attempts, one claim per 5 minutes). It never logs an address or the email. */
export type NoticeChannel = {origin:string;send:(email:string,message:AccountEmail)=>Promise<void>}|null;

type Claimed = {workspaceId:string;invitationId:string;email:string|null;firstName:string;companyName:string;timeZone:string};

export async function sendQrActivationNotices(options:{invitationId?:string;limit?:number;channel?:NoticeChannel;executor?:SqlExecutor}={}):Promise<number> {
 const executor=options.executor??neonNotificationExecutor();
 const channel=options.channel!==undefined?options.channel:accountEmailChannel(await workspaceRuntimeEnvironment());
 if(!channel) return 0;
 const claimed=await executor.query<Claimed>({text:`WITH due AS MATERIALIZED (
   SELECT workspace_id,invitation_id FROM company_invitation_qr_notices
    WHERE state='QUEUED' AND attempts<5 AND (claimed_at IS NULL OR claimed_at<clock_timestamp()-interval '5 minutes')
     AND ($1::uuid IS NULL OR invitation_id=$1::uuid)
    ORDER BY queued_at LIMIT $2 FOR UPDATE SKIP LOCKED)
  UPDATE company_invitation_qr_notices n SET claimed_at=clock_timestamp(),attempts=n.attempts+1
   FROM due, employees e, workspaces w
   WHERE n.workspace_id=due.workspace_id AND n.invitation_id=due.invitation_id AND e.id=n.employee_id AND w.id=n.workspace_id
   RETURNING n.workspace_id AS "workspaceId",n.invitation_id::text AS "invitationId",e.email,e.first_name AS "firstName",
    w.name AS "companyName",w.time_zone AS "timeZone"`,values:[options.invitationId??null,options.limit??5]});
 let sent=0;
 for(const notice of claimed) {
  let state:'PROVIDER_ACCEPTED'|'UNKNOWN'|'FAILED'='UNKNOWN';
  if(!notice.email||!validRegisteredEmail(notice.email)) state='FAILED';
  else {
   try {
    await channel.send(notice.email,qrActivationNoticeEmail(channel.origin,{companyName:notice.companyName,firstName:notice.firstName,timeZone:notice.timeZone}));
    state='PROVIDER_ACCEPTED';sent++;
   } catch {state='UNKNOWN';}
  }
  // UNKNOWN stays queued for another attempt; accepted and failed are final.
  await executor.query({text:`UPDATE company_invitation_qr_notices SET state=$3,completed_at=clock_timestamp()
    WHERE workspace_id=$1 AND invitation_id=$2::uuid AND state='QUEUED' AND $3<>'UNKNOWN'`,values:[notice.workspaceId,notice.invitationId,state]}).catch(()=>{});
 }
 return sent;
}
