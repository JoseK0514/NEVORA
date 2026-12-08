import {randomUUID} from 'node:crypto';
import {nextRoutineTime} from './policy';
import type {NotificationConfig,NotificationIntent,RecipientAccess} from './types';

export const OPEN_SHIFT_CLAIM = 'OPEN_SHIFT_CLAIM';
export const OPEN_SHIFT_CLAIM_COPY = {title:'Open shift claimed',body:'Open NEVORA to review it.'};
/** Intent identity is the committed assignment, so a replay never creates another alert. */
export function openShiftClaimIntents(input:{id:string;assignmentId:string;startsAt:string;observedAt:string;recipients:readonly RecipientAccess[];config:Pick<NotificationConfig,'environment'|'policy'>}):NotificationIntent[]{
 const now=new Date(input.observedAt),expiry=Math.min(Date.parse(input.startsAt),now.getTime()+7*86400000);
 const due=nextRoutineTime(now,input.config.policy);
 if(!Number.isFinite(expiry)||due.getTime()>=expiry)return [];
 return input.recipients.filter(r=>r.active&&r.role==='OWNER').map(r=>({
  id:randomUUID(),employeeId:r.employeeId,type:OPEN_SHIFT_CLAIM,...OPEN_SHIFT_CLAIM_COPY,
  actionHref:'/app/exchange/open-shifts',environment:input.config.environment,
  source:{kind:OPEN_SHIFT_CLAIM,id:input.id,version:input.assignmentId},effectiveVersion:input.assignmentId,
  eventKey:[input.config.environment,OPEN_SHIFT_CLAIM,input.id,input.assignmentId,r.employeeId].map(encodeURIComponent).join(':'),
  purpose:'EVENT',urgency:'normal',dueAt:due.toISOString(),expiresAt:new Date(expiry).toISOString(),
 }));
}
/** Canonical current claim read shared by inbox snapshots and both delivery workers. */
export const openShiftClaimSourceSql=(id='$1')=>`SELECT o.id::text AS id,o.assignment_id AS version,o.claimed_at::text AS "updatedAt",
 o.location_id AS "locationId",o.date::text AS date,o.starts_at::text AS "startsAt",
 trim(concat_ws(' ',e.first_name,e.last_name)) AS "employeeName"
 FROM manager_open_shifts o JOIN workspaces w ON w.id=o.workspace_id AND w.singleton AND w.active
 JOIN locations l ON l.id=o.location_id AND l.workspace_id=w.id AND l.active
 JOIN shifts sh ON sh.id=o.assignment_id AND sh.employee_id=o.claimed_by AND sh.requires_owner_confirmation
 JOIN schedules sc ON sc.id=sh.schedule_id AND sc.location_id=o.location_id AND sc.status<>'ARCHIVED'
 JOIN employees e ON e.id=o.claimed_by AND e.active
 WHERE o.id::text=${id} AND o.assignment_visibility='pending' AND o.withdrawn_by IS NULL
 AND sh.date=o.date AND sh.start_time=o.start_time AND sh.end_time=o.end_time AND sh.position_id=o.position_id
 AND NOT EXISTS(SELECT 1 FROM schedule_publication_revision_shifts r WHERE r.source_shift_id=o.assignment_id)`;
