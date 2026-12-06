import 'server-only';
import {assertOperationalAccess,operationalScopeStatements} from '../company-access/operational-scope.server';
import {managementSessionCheck} from '../data/management-session';
import {readTransaction} from '../data/transaction-composition';
import {neonNotificationExecutor} from '../data/sql-executor';
import type {SqlExecutor} from '../notifications/types';
import type {SessionMutationProof,ShiftTerms} from '../shift-changes/types';
import {sameShiftTerms} from '../shift-changes/terms';
import {parseAbsenceSelection,type AbsenceSelection,type AbsenceCheck} from './absence-check';

// One statement binds the canonical unresolved outcome, current published row,
// live assignment and pending request. Never interpret an assignment ID as a shift ID.
export const absenceCheckSql=`WITH source AS MATERIALIZED (
 SELECT nevora_timecard_source($1,$2,$3::date,$4::date) AS value
 WHERE EXISTS(SELECT 1 FROM employees e JOIN locations l ON l.id=e.primary_location_id WHERE e.id=$2 AND l.workspace_id=$1)
 AND NOT EXISTS(SELECT 1 FROM nevora_timecard_latest t WHERE t.workspace_id=$1 AND t.employee_id=$2 AND t.start_date=$3::date AND t.end_date=$4::date AND t.action='FINALIZE')
), selected AS (
 SELECT o FROM source,jsonb_array_elements(value->'shiftOutcomes') o
 WHERE o->>'assignmentId'=$5 AND o->>'locationId'=$6 AND o->>'status'='UNRESOLVED'
), published AS (
 SELECT p.source_shift_id,p.schedule_id,p.location_id,p.employee_id,p.date,p.start_time,p.end_time,p.position_id,p.is_designated_lead FROM schedule_publication_revision_shifts p JOIN schedule_publication_revisions r ON r.id=p.revision_id
 JOIN locations l ON l.id=p.location_id AND l.workspace_id=$1
 WHERE p.id=$5 AND p.employee_id=$2 AND p.location_id=$6 AND EXISTS(SELECT 1 FROM selected)
 AND r.id=(SELECT n.id FROM schedule_publication_revisions n WHERE n.week_start=r.week_start ORDER BY n.revision_number DESC LIMIT 1)
 UNION ALL
 -- This is the canonical 0087 identity, after current-source membership above.
 -- Once any publication revision exists for the week, legacy rows cannot apply.
 SELECT s.id,s.schedule_id,sc.location_id,s.employee_id,s.date,s.start_time,s.end_time,s.position_id,s.is_designated_lead
 FROM shifts s JOIN schedules sc ON sc.id=s.schedule_id
 JOIN locations l ON l.id=sc.location_id AND l.workspace_id=$1
 WHERE 'legacy:'||s.id=$5 AND s.employee_id=$2 AND sc.location_id=$6 AND EXISTS(SELECT 1 FROM selected)
 AND s.legacy_is_published
 AND NOT EXISTS(SELECT 1 FROM schedule_pending_edits e
   WHERE e.shift_id=s.id AND e.week_start=sc.week_start AND e.published_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM schedule_publication_revisions r WHERE r.week_start=sc.week_start)
), matching AS (
 SELECT c.id,c.source_terms,jsonb_build_object('shiftId',s.id,'scheduleId',s.schedule_id,'workspaceId',$1::text,
 'timeZone',w.time_zone,'weekStart',sc.week_start::text,'date',s.date::text,
 'startTime',to_char(s.start_time,'HH24:MI'),'endTime',to_char(s.end_time,'HH24:MI'),
 'locationId',sc.location_id,'employeeId',s.employee_id,'assignmentEpisodeId',s.assignment_episode_id::text,
 'termsRevision',s.terms_revision,'positionId',s.position_id,'isDesignatedLead',s.is_designated_lead,'scheduledBreaks',jsonb_build_object('status','UNKNOWN')) AS live_terms
 FROM published p JOIN shifts s ON s.id=p.source_shift_id
 JOIN schedules sc ON sc.id=s.schedule_id AND sc.status='PUBLISHED'
 JOIN locations l ON l.id=sc.location_id AND l.workspace_id=$1 JOIN workspaces w ON w.id=l.workspace_id
 JOIN shift_callouts c ON c.shift_id=s.id AND c.employee_id=$2 AND c.status='PENDING' AND NOT c.legacy_manual
 AND c.assignment_episode_id=s.assignment_episode_id
 WHERE (s.schedule_id,sc.location_id,s.employee_id,s.date,s.start_time,s.end_time,s.position_id,s.is_designated_lead)
 IS NOT DISTINCT FROM (p.schedule_id,p.location_id,p.employee_id,p.date,p.start_time,p.end_time,p.position_id,p.is_designated_lead)
)
SELECT (EXISTS(SELECT 1 FROM selected) AND EXISTS(SELECT 1 FROM published)) AS selected,
 (left($5,7)='legacy:' AND EXISTS(SELECT 1 FROM published p JOIN shift_callouts c ON c.shift_id=p.source_shift_id AND c.employee_id=$2 AND c.status='PENDING')) AS older_pending,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'source',source_terms,'live',live_terms)) FROM matching),'[]'::jsonb) AS requests`;
export function resolveAbsenceRows(row:{selected:boolean;older_pending?:boolean;requests:{id:string;source:ShiftTerms;live:ShiftTerms}[]}):AbsenceCheck {
 if(!row.selected)return {state:'stale'};
 const matches=row.requests.filter(r=>{try{return sameShiftTerms(r.source,r.live);}catch{return false;}});
 // Ambiguous duplicate reports are not a safe destination.
 if(matches.length>1)return {state:'unavailable'};
 if(!matches.length&&row.older_pending)return {state:'older'};
 return {state:'ready',requestId:matches[0]?.id??null,validForMs:45000};
}
export async function readAbsenceCheck(proof:SessionMutationProof,input:AbsenceSelection,ex:SqlExecutor=neonNotificationExecutor()):Promise<AbsenceCheck> {
 const selection=parseAbsenceSelection(input);
 const access=await assertOperationalAccess(proof,{kind:'COMPANY'},ex);
 const guard=[managementSessionCheck(proof,proof.employee.id),...operationalScopeStatements(proof,access.workspace,{kind:'COMPANY'},access.authority)];
 const started=performance.now();
 const rows=await readTransaction(ex,[...guard,{text:absenceCheckSql,values:[access.workspace.id,selection.employeeId,selection.startDate,selection.endDate,selection.assignmentId,selection.locationId]},...guard]);
 const row=rows[guard.length][0] as unknown as Parameters<typeof resolveAbsenceRows>[0];
 if(!row)return {state:'unavailable'};
 const result=resolveAbsenceRows(row);
 const lease=await ex.query<{remaining:number}>({text:`SELECT floor(LEAST(45000,EXTRACT(epoch FROM(expires_at-clock_timestamp()))*1000))::integer AS remaining FROM employee_sessions WHERE token_hash=$1 AND expires_at>clock_timestamp()`,values:[proof.sessionTokenHash]});
 const remaining=Math.floor((lease[0]?.remaining??0)-(performance.now()-started));
 if(remaining<=0)return {state:'unavailable'};
 return result.state==='ready'?{...result,validForMs:remaining}:result;
}
