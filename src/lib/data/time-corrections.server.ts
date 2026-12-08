import {listCorrectionReviewPermissions,correctionReviewStatements} from '../time-corrections/review-authority.server';
import {delegatedReviewPreflightSql} from '../time-corrections/review-preflight.server';
import { EMPLOYEE_CORRECTIONS_PAGE_SIZE, type CorrectionHistoryPage } from '../employee-hours-identifiers';
import { correctionFootprintCtes, missingChain } from '../time-corrections/footprint.server';
import {assertOperationalAccess,operationalScopeStatements,isOperationalAuthorizationError} from '../company-access/operational-scope.server';
import {correctionAuthority} from '../time-corrections/authority.server';
import {delegatedRecoveryScope} from '../time-corrections/delegated-authority.server';
import { parsePeriod, type Period } from '../timecards/project';
import type {DelegatedTimeCorrections,DelegatedShiftContext} from '../time-corrections/delegated';
import 'server-only';
import { parseCorrectionActionCapture, type CorrectionActionCapture } from '../action-center/canonical-source';
import { assembleCompleteReadPages } from '../complete-read-pages';

import type { SqlExecutor } from '../notifications/types';
import type { SessionMutationProof } from '../shift-changes/types';
import {
  parseEmployeeTimeCorrections,
  parseManagerTimeCorrections,
  CORRECTION_READ_PAGE_SIZE,
  type EmployeeTimeCorrections,
  type ManagerTimeCorrections,
} from '../time-corrections/read-model';
import {
  assertManagementProof,
  isManagementAuthorizationError,
  managementSessionStatements,
} from './management-session';
import { neonNotificationExecutor } from './notification-transactions';
import { getWorkspace, workspaceReadGuard } from './workspaces';

const selfRoles = ['EMPLOYEE','LEAD'] as const;
const managerRoles = ['OWNER','MANAGER'] as const;

// Existing canonical views supply effective time. History is scoped to this
// employee/workspace/recorded target; limits are disclosed, never completeness.
const contextJoins=(workspace:string,employee:string,kind:string,entry:string,brk:string,request:string)=>`
LEFT JOIN LATERAL (
  SELECT v.start_at,v.end_at,v.adjustment_id,v.recorded_version,
    CASE WHEN v.adjustment_id IS NULL THEN 'RECORDED' ELSE 'ADJUSTMENT' END AS source_kind
  FROM nevora_effective_time_entries v JOIN locations scope ON scope.id=v.location_id
  WHERE ${kind}='ENTRY_BOUNDARY' AND v.time_entry_id=${entry}
    AND v.employee_id=${employee} AND scope.workspace_id=${workspace}
  UNION ALL
  SELECT v.start_at,v.end_at,v.adjustment_id,v.recorded_version,
    CASE WHEN v.adjustment_id IS NULL THEN 'RECORDED' ELSE 'ADJUSTMENT' END
  FROM nevora_effective_break_entries v
  JOIN time_entries raw_parent ON raw_parent.id=v.time_entry_id JOIN locations scope ON scope.id=raw_parent.location_id
  WHERE ${kind}='BREAK_BOUNDARY' AND v.break_entry_id=${brk} AND v.time_entry_id=${entry}
    AND v.employee_id=${employee} AND scope.workspace_id=${workspace}
  UNION ALL
  SELECT v.start_at,v.end_at,v.adjustment_id,v.recorded_version,v.source_kind
  FROM nevora_effective_time_entries v
  JOIN time_correction_adjustments a ON a.id=v.adjustment_id
  WHERE ${kind}='MISSING_ENTRY' AND a.id IN (${missingChain(workspace,employee,kind,request)} SELECT id FROM chain)
    AND a.workspace_id=${workspace} AND a.employee_id=${employee} AND v.employee_id=${employee}
) effective ON true
LEFT JOIN LATERAL (
  SELECT count(*)::integer AS total,
    COALESCE(jsonb_agg(value ORDER BY occurred_at DESC,id DESC) FILTER(WHERE rank<=5),'[]'::jsonb) AS decisions
  FROM (
    SELECT e.occurred_at,e.id,row_number() OVER(ORDER BY e.occurred_at DESC,e.id DESC) AS rank,
      jsonb_build_object('status',e.event_kind,'decidedAt',e.occurred_at::text,
        'startAt',h.proposal->>'startAt','endAt',h.proposal->>'endAt','note',e.decision_note) AS value
    FROM time_correction_requests h JOIN time_correction_events e ON e.request_id=h.id
    WHERE h.workspace_id=${workspace} AND h.employee_id=${employee} AND h.kind=${kind}
      AND h.time_entry_id IS NOT DISTINCT FROM ${entry}
      AND h.break_entry_id IS NOT DISTINCT FROM ${brk}
      AND (${kind}<>'MISSING_ENTRY' OR h.base_adjustment_id IN (${missingChain(workspace,employee,kind,request)} SELECT id FROM chain)
        OR h.id IN (${missingChain(workspace,employee,kind,request)} SELECT request_id FROM chain))
      AND (${request} IS NULL OR h.id<>${request})
      AND e.event_kind IN ('APPROVED','REJECTED')
  ) history
) prior ON true`;

const contextJson=(kind:string)=>`CASE
  WHEN effective.start_at IS NOT NULL AND effective.end_at IS NOT NULL THEN jsonb_build_object(
    'state','confirmed','sourceKind',effective.source_kind,
    'startAt',effective.start_at::text,'endAt',effective.end_at::text,
    'totalDecisions',prior.total,'decisions',prior.decisions)
  WHEN ${kind}='MISSING_ENTRY' THEN jsonb_build_object('state','none')
  ELSE jsonb_build_object('state','unavailable') END`;

const publicRequestJson = (alias: string) => `jsonb_build_object(
  'id',${alias}.id::text,
  'kind',${alias}.kind,
  'assignmentId',COALESCE((SELECT current.assignment_id FROM nevora_time_correction_assignment(${alias}.workspace_id,${alias}.employee_id,${alias}.source_snapshot) current LIMIT 1),${alias}.source_snapshot->>'assignmentId'),
  'status',CASE latest.event_kind WHEN 'APPROVED' THEN 'APPROVED' WHEN 'REJECTED' THEN 'REJECTED' ELSE 'PENDING' END,
  'revision',latest.revision,
  'currentAdjustmentId',CASE WHEN ${alias}.kind='MISSING_ENTRY' AND latest.event_kind='APPROVED'
    AND EXISTS (SELECT 1 FROM nevora_time_correction_leaf_adjustments leaf
      WHERE leaf.id=latest.adjustment_id AND leaf.request_id=${alias}.id
        AND leaf.employee_id=${alias}.employee_id AND leaf.workspace_id=${alias}.workspace_id)
    THEN latest.adjustment_id::text ELSE NULL END,
  'createdAt',${alias}.created_at::text,
  'ownChange',COALESCE(latest.result->'ownChange','false'::jsonb),
  'decidedBy',CASE WHEN latest.result->'ownChange'='true'::jsonb THEN
    (SELECT trim(concat_ws(' ',actor.first_name,actor.last_name)) FROM employees actor WHERE actor.id=latest.actor_employee_id)
    ELSE NULL END,
  'locationId',${alias}.location_id,
  'locationName',COALESCE(NULLIF(trim(loc.short_name),''),trim(loc.name)),
  'originalStartAt',CASE
    WHEN ${alias}.kind='ENTRY_BOUNDARY' THEN ${alias}.source_snapshot->>'clockInAt'
    WHEN ${alias}.kind='BREAK_BOUNDARY' THEN ${alias}.source_snapshot->>'startAt'
    WHEN ${alias}.kind='MISSING_ENTRY' THEN ${alias}.source_snapshot->>'startAt'
    ELSE NULL END,
  'originalEndAt',CASE
    WHEN ${alias}.kind='ENTRY_BOUNDARY' THEN ${alias}.source_snapshot->>'clockOutAt'
    WHEN ${alias}.kind='BREAK_BOUNDARY' THEN ${alias}.source_snapshot->>'endAt'
    WHEN ${alias}.kind='MISSING_ENTRY' THEN ${alias}.source_snapshot->>'endAt'
    ELSE NULL END,
  'proposedStartAt',${alias}.proposal->>'startAt',
  'proposedEndAt',${alias}.proposal->>'endAt',
  'breakName',CASE WHEN ${alias}.kind='BREAK_BOUNDARY'
    THEN ${alias}.source_snapshot #>> '{breakTypeSnapshot,name}' ELSE NULL END,
  'reason',${alias}.reason,
  'requestedByName',CASE WHEN ${alias}.requested_by_employee_id<>${alias}.employee_id
    THEN (SELECT trim(concat_ws(' ',requester.first_name,requester.last_name)) FROM employees requester WHERE requester.id=${alias}.requested_by_employee_id) ELSE NULL END,
  'baseChanged',effective.adjustment_id IS DISTINCT FROM
    CASE WHEN latest.event_kind='APPROVED' THEN latest.adjustment_id ELSE ${alias}.base_adjustment_id END
    OR (${alias}.kind<>'MISSING_ENTRY' AND effective.recorded_version::text IS DISTINCT FROM ${alias}.source_snapshot->>'sourceVersion'),
  'context',${contextJson(`${alias}.kind`)}
)`;

// Use the selected card's effective entries, including its frozen historical calendar.
const datedCardCtes = `selected_card AS MATERIALIZED (
  SELECT nevora_timecard_source($2,$1,$4::date,$5::date) AS card
  FROM employees e JOIN locations l ON l.id=e.primary_location_id
  WHERE e.id=$1 AND l.workspace_id=$2
), period_entries AS MATERIALIZED (
  SELECT entry->>'id' AS id, entry->>'sourceKind' AS kind
  FROM selected_card CROSS JOIN LATERAL jsonb_array_elements(card->'entries') AS entry
), period_requests AS MATERIALIZED (
  SELECT leaf.request_id FROM nevora_time_correction_leaf_adjustments leaf
  JOIN period_entries ON period_entries.kind='ADJUSTMENT' AND period_entries.id=leaf.id::text
  WHERE leaf.workspace_id=$2 AND leaf.employee_id=$1 AND leaf.kind='MISSING_ENTRY'
  UNION
  SELECT (item->>'id')::uuid FROM selected_card CROSS JOIN LATERAL jsonb_array_elements(card->'corrections') item
  WHERE item->>'status'='PENDING'
),`;

const employeeSqlFor = ({exact=false,target=false,history=false,dated=false,assigned=false}={}) => `WITH ${dated ? datedCardCtes : ''}${history ? `matching_history AS MATERIALIZED (
  SELECT req.id FROM time_correction_requests req
  JOIN LATERAL (
    SELECT event_kind FROM time_correction_events WHERE request_id=req.id ORDER BY revision DESC LIMIT 1
  ) last_event ON true
  WHERE req.employee_id=$1 AND req.workspace_id=$2
    AND (last_event.event_kind IN ('APPROVED','REJECTED')) = ($4::text='decided')
),` : ''} observed AS MATERIALIZED (
  SELECT clock_timestamp() AS at
), own_requests AS MATERIALIZED (
  SELECT r.*,loc.name,loc.short_name,
    latest.revision,latest.event_kind
  FROM time_correction_requests r
  JOIN locations loc ON loc.id=r.location_id
  JOIN LATERAL (
    SELECT e.revision,e.event_kind,e.adjustment_id,e.result,e.actor_employee_id
    FROM time_correction_events e
    WHERE e.request_id=r.id
    ORDER BY e.revision DESC
    LIMIT 1
  ) latest ON true
  WHERE r.employee_id=$1 AND r.workspace_id=$2${exact?" AND r.id=$4::uuid":""}
  ${history ? 'AND r.id IN (SELECT id FROM matching_history)' : ''}
  ${dated ? 'AND r.id IN (SELECT request_id FROM period_requests)' : ''}
  ORDER BY r.created_at DESC,r.id DESC
  LIMIT ${EMPLOYEE_CORRECTIONS_PAGE_SIZE} ${history ? 'OFFSET $5::integer' : ''}
), request_rows AS MATERIALIZED (
  SELECT ${publicRequestJson('r')} AS value,r.created_at,r.id
  FROM own_requests r
  JOIN locations loc ON loc.id=r.location_id
  JOIN LATERAL (
    SELECT e.revision,e.event_kind,e.adjustment_id,e.result,e.actor_employee_id
    FROM time_correction_events e
    WHERE e.request_id=r.id
    ORDER BY e.revision DESC
    LIMIT 1
  ) latest ON true
  ${contextJoins('r.workspace_id','r.employee_id','r.kind','r.time_entry_id','r.break_entry_id','r.id')}
), selected_entries AS MATERIALIZED (
  SELECT t.* FROM time_entries t JOIN locations l ON l.id=t.location_id
  WHERE t.employee_id=$1 AND l.workspace_id=$2 AND t.clock_out_at IS NOT NULL
    AND ${dated ? "t.id IN (SELECT id FROM period_entries WHERE kind='RECORDED')" : `(t.clock_out_at>((SELECT at FROM observed) AT TIME ZONE $3)::date::timestamp AT TIME ZONE $3
      OR t.id IN(SELECT old.id FROM time_entries old JOIN locations ol ON ol.id=old.location_id
        WHERE old.employee_id=$1 AND ol.workspace_id=$2 AND old.clock_out_at<=
          ((SELECT at FROM observed) AT TIME ZONE $3)::date::timestamp AT TIME ZONE $3
        ORDER BY old.clock_in_at DESC,old.id DESC LIMIT 20)${target?` OR t.id=$${exact?5:4}`:""})`}
), targets AS MATERIALIZED (
  SELECT 'ENTRY_BOUNDARY'::text AS kind,t.id AS time_entry_id,NULL::text AS break_entry_id,
    t.clock_in_at AS recorded_start_at,t.clock_out_at AS recorded_end_at
  FROM selected_entries t
  UNION ALL
  SELECT 'BREAK_BOUNDARY',t.id,b.id,b.break_start_at,b.break_end_at
  FROM selected_entries t JOIN break_entries b ON b.time_entry_id=t.id WHERE b.break_end_at IS NOT NULL
), target_rows AS MATERIALIZED (
  SELECT jsonb_build_object('kind',t.kind,'timeEntryId',t.time_entry_id,'breakEntryId',t.break_entry_id,
    'recordedStartAt',t.recorded_start_at::text,'recordedEndAt',t.recorded_end_at::text,
    'context',${contextJson('t.kind')}) AS value,t.time_entry_id,t.break_entry_id
  FROM (SELECT * FROM targets ORDER BY time_entry_id,break_entry_id NULLS FIRST LIMIT 100) t
  ${contextJoins('$2','$1','t.kind','t.time_entry_id','t.break_entry_id','NULL::uuid')}
), eligible_locations AS MATERIALIZED (
  SELECT l.id,COALESCE(NULLIF(trim(l.short_name),''),trim(l.name)) AS name
  FROM locations l
  WHERE l.workspace_id=$2 AND ((l.active AND EXISTS(SELECT 1 FROM employee_location_eligibility elig WHERE elig.employee_id=$1 AND elig.location_id=l.id))
    ${assigned ? `OR (NOT l.active AND EXISTS(SELECT 1 FROM selected_card CROSS JOIN LATERAL jsonb_array_elements(card->'shiftOutcomes') item
      CROSS JOIN LATERAL nevora_shift_absence_target($2,$1,item->>'assignmentId',l.id) target
      WHERE item->>'assignmentId'=$6 AND item->>'locationId'=l.id AND item->>'status'='UNRESOLVED' AND target.end_at<=clock_timestamp()))` : ''})
  ORDER BY l.id
)
SELECT
  ${dated ? '(SELECT count(*)::integer FROM period_requests)' : `(SELECT count(*)::integer FROM time_correction_requests r
    WHERE r.employee_id=$1 AND r.workspace_id=$2)`} AS "totalRequests",
  (SELECT count(*)::integer FROM eligible_locations) AS "locationCount",
  (SELECT count(*)::integer FROM targets) AS "targetCount",
  jsonb_build_object(
    'state','ready',
    'observedAt',o.at::text,
    'timeZone',${dated ? "COALESCE((SELECT card->>'timeZone' FROM selected_card),$3::text)" : '$3::text'},
    'totalRequests',${dated ? '(SELECT count(*)::integer FROM period_requests)' : history ? '(SELECT count(*)::integer FROM matching_history)' : `(SELECT count(*)::integer FROM time_correction_requests r
      WHERE r.employee_id=$1 AND r.workspace_id=$2)`},
    'locations',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY id)
      FROM eligible_locations),'[]'::jsonb),
    'targets',COALESCE((SELECT jsonb_agg(value ORDER BY time_entry_id,break_entry_id NULLS FIRST)
      FROM target_rows),'[]'::jsonb),
    'requests',COALESCE((SELECT jsonb_agg(value ORDER BY created_at DESC,id DESC)
      FROM request_rows),'[]'::jsonb)
  ) AS snapshot
FROM observed o`;

// Internal F1 source capture only. Reuse the canonical connected missing-time chain;
// capture every relevant location before the public last-five decision projection.
const internalCorrectionJoins = `
LEFT JOIN LATERAL (
  WITH ${correctionFootprintCtes}
  SELECT jsonb_build_object(
    'id',r.id::text,'workspaceId',r.workspace_id,'employeeId',r.employee_id,
    'kind',r.kind,'status',CASE latest.event_kind WHEN 'APPROVED' THEN 'APPROVED' WHEN 'REJECTED' THEN 'REJECTED' ELSE 'PENDING' END,
    'locationId',r.location_id,'timeEntryId',r.time_entry_id,'breakEntryId',r.break_entry_id,
    'sourceRevision',r.source_revision,'baseAdjustmentId',r.base_adjustment_id::text,
    'revision',latest.revision,'createdAt',r.created_at::text,
    'requests',COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id',h.id::text,'workspaceId',h.workspace_id,'employeeId',h.employee_id,
      'locationId',h.location_id,'snapshotLocationId',h.source_snapshot->>'locationId',
      'revision',e.revision,'occurredAt',e.occurred_at::text) ORDER BY h.id)
      FROM relevant_requests h LEFT JOIN LATERAL (
        SELECT revision,occurred_at FROM time_correction_events WHERE request_id=h.id ORDER BY revision DESC LIMIT 1
      ) e ON true),'[]'::jsonb),
    'adjustments',COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id',a.id::text,'requestId',a.request_id::text,'workspaceId',a.workspace_id,
      'employeeId',a.employee_id,'locationId',a.location_id,
      'snapshotLocationId',a.source_snapshot->>'locationId',
      'sourceRevision',a.source_revision,'supersedesId',a.supersedes_adjustment_id::text,
      'occurredAt',a.created_at::text) ORDER BY a.id) FROM relevant_adjustments a),'[]'::jsonb),
    'recordedTarget', (SELECT jsonb_build_object('id',t.id,'employeeId',t.employee_id,
      'locationId',t.location_id,'version',t.version) FROM time_entries t WHERE t.id=r.time_entry_id),
    'breakTarget', (SELECT jsonb_build_object('id',b.id,'timeEntryId',b.time_entry_id,'version',b.version)
      FROM break_entries b WHERE b.id=r.break_entry_id),
    'locations',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',ids.id,'workspaceId',l.workspace_id)
      ORDER BY ids.id COLLATE "C") FROM location_ids ids LEFT JOIN locations l ON l.id=ids.id
      WHERE ids.id IS NOT NULL),'[]'::jsonb)
  ) AS capture
) internal_source ON true`;

const managerSqlFor = (includeInternalCapture = false) => `WITH observed AS MATERIALIZED (
  SELECT clock_timestamp() AS at
), pending AS MATERIALIZED (
  SELECT r.*,trim(concat_ws(' ',emp.first_name,emp.last_name)) AS employee_name,
    COALESCE(NULLIF(trim(loc.short_name),''),trim(loc.name)) AS location_name,
    latest.revision,latest.event_kind,
    ((row_number() OVER (ORDER BY r.created_at,r.id)-1)/${CORRECTION_READ_PAGE_SIZE})::integer AS page_index
  FROM nevora_pending_time_corrections r
  JOIN employees emp ON emp.id=r.employee_id
  JOIN locations loc ON loc.id=r.location_id
  JOIN LATERAL (
    SELECT e.revision,e.event_kind,e.adjustment_id,e.result,e.actor_employee_id
    FROM time_correction_events e
    WHERE e.request_id=r.id
    ORDER BY e.revision DESC
    LIMIT 1
  ) latest ON true
  WHERE r.workspace_id=$1 AND ($4::text[] IS NULL OR (
    $4::text[] @> ARRAY(WITH ${correctionFootprintCtes} SELECT id FROM location_ids WHERE id IS NOT NULL)
    AND (loc.active OR EXISTS(SELECT 1 FROM nevora_time_correction_assignment(r.workspace_id,r.employee_id,r.source_snapshot) target
      WHERE r.kind='MISSING_ENTRY' AND target.end_at<=clock_timestamp()
        AND target.start_at=(r.source_snapshot->>'scheduledStartAt')::timestamptz
        AND target.end_at=(r.source_snapshot->>'scheduledEndAt')::timestamptz))
  ))
  ORDER BY r.created_at,r.id
), rows AS MATERIALIZED (
  SELECT (${publicRequestJson('r')} ||
    jsonb_build_object('employeeName',r.employee_name,'concernsActor',r.employee_id=$2,'isSelf',r.employee_id=$2 OR r.requested_by_employee_id=$2)) AS value,
    ${includeInternalCapture ? 'internal_source.capture,' : ''}r.created_at,r.id,r.page_index
  FROM pending r
  JOIN locations loc ON loc.id=r.location_id
  JOIN LATERAL (
    SELECT e.revision,e.event_kind,e.adjustment_id,e.result,e.actor_employee_id
    FROM time_correction_events e
    WHERE e.request_id=r.id
    ORDER BY e.revision DESC
    LIMIT 1
  ) latest ON true
  ${contextJoins('r.workspace_id','r.employee_id','r.kind','r.time_entry_id','r.break_entry_id','r.id')}
  ${includeInternalCapture ? internalCorrectionJoins : ''}
  ORDER BY r.created_at,r.id
), pages AS (
  SELECT page_index,jsonb_agg(value ORDER BY created_at,id) AS requests${includeInternalCapture ? `,
    jsonb_agg(capture ORDER BY created_at,id) AS "internalCapture"` : ''}
  FROM rows GROUP BY page_index
)
SELECT o.at::text AS "observedAt",$3::text AS "timeZone",(SELECT count(*)::integer FROM pending) AS "totalRows",
  COALESCE(p.page_index,0) AS "pageIndex",COALESCE(p.requests,'[]'::jsonb) AS requests${includeInternalCapture ? `,
  COALESCE(p."internalCapture",'[]'::jsonb) AS "internalCapture"` : ''}
FROM observed o LEFT JOIN pages p ON true ORDER BY p.page_index`;
const managerSql = managerSqlFor();

function schemaMissing(error: unknown) {
  return Boolean(error && typeof error === 'object' && 'code' in error &&
    ['42P01','42703','42883'].includes(String(error.code)));
}

/**
 * Read only the authenticated employee's bounded requests, eligible locations
 * and closed raw targets. Effective context comes from canonical adjustment views;
 * total counts disclose the recent-history window instead of implying completeness.
 */
export async function readEmployeeTimeCorrections(
  proof: SessionMutationProof,
  executor: SqlExecutor = neonNotificationExecutor(),
  requestId?: string,
  targetEntryId?: string,
  history: CorrectionHistoryPage | null = null,
): Promise<EmployeeTimeCorrections> {
  try { assertManagementProof(proof,proof?.employee?.id); }
  catch { return {state:'unavailable',reason:'access_denied'}; }
  if (!selfRoles.includes(proof.employee.role as 'EMPLOYEE'|'LEAD')) {
    return {state:'unavailable',reason:'access_denied'};
  }
  try {
    const workspace=await getWorkspace(executor);
    const guards=[
      ...workspaceReadGuard(workspace),
      {text:'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE',values:[proof.employee.id]},
      ...managementSessionStatements(proof,proof.employee.id,selfRoles),
    ];
    const result=await executor.transaction([
      ...guards,
      {text:employeeSqlFor({exact:!!requestId,target:!!targetEntryId,history:!!history}),
       values:[proof.employee.id,workspace.id,workspace.timeZone,...(requestId?[requestId]:[]),...(targetEntryId?[targetEntryId]:[]),
         ...(history?[history.filter,(history.page-1)*EMPLOYEE_CORRECTIONS_PAGE_SIZE]:[])]},
      ...managementSessionStatements(proof,proof.employee.id,selfRoles),
    ]);
    const row=result[guards.length]?.[0] as {totalRequests?:number;locationCount?:number;targetCount?:number;snapshot?:unknown}|undefined;
    if (!row || !Number.isSafeInteger(row.totalRequests) || !Number.isSafeInteger(row.locationCount) ||
        !Number.isSafeInteger(row.targetCount) || (row.totalRequests ?? 0)>10_000 || (row.locationCount ?? 0)>100 || (row.targetCount ?? 0)>100 || !row.snapshot) {
      return {state:'unavailable',reason:(row?.totalRequests ?? 0)>10_000 || (row?.locationCount ?? 0)>100 || (row?.targetCount ?? 0)>100 ? 'source_limit':'read_failed'};
    }
    const snapshot=parseEmployeeTimeCorrections(row.snapshot);
    return snapshot.state==='ready'?{...snapshot,authority:correctionAuthority(proof)}:snapshot;
  } catch (error) {
    if (isManagementAuthorizationError(error) || isOperationalAuthorizationError(error)) return {state:'unavailable',reason:'access_denied'};
    if (schemaMissing(error)) return {state:'unavailable',reason:'schema_missing'};
    return {state:'unavailable',reason:'read_failed'};
  }
}

/** Same bounded correction context under current Company management authority;
 * target identity is checked inside the locked transaction, never impersonated. */
export async function readDelegatedTimeCorrections(proof:SessionMutationProof,employeeId:string,executor:SqlExecutor=neonNotificationExecutor(),period?:Period,assignmentId?:string):Promise<DelegatedTimeCorrections>{
 try{
  assertManagementProof(proof,proof?.employee?.id);
  if(!['OWNER','MANAGER'].includes(proof.employee.role)||!employeeId||employeeId.length>200||employeeId!==employeeId.trim()||/[\p{Cc}\p{Cf}]/u.test(employeeId)||(employeeId===proof.employee.id&&proof.employee.role!=='OWNER'))return {state:'unavailable',reason:'access_denied'};
  if(period)parsePeriod(period.startDate,period.endDate);
  if(assignmentId!==undefined&&(!period||!assignmentId.trim()||assignmentId.length>300||/[\p{Cc}\p{Cf}]/u.test(assignmentId)))return {state:'unavailable',reason:'read_failed'};
  const access=await assertOperationalAccess(proof,{kind:'COMPANY'},executor),workspace=access.workspace;
  const guards=operationalScopeStatements(proof,workspace,{kind:'COMPANY'},access.authority);
  const prefix=[...workspaceReadGuard(workspace),{text:'SELECT id FROM employees WHERE id=ANY($1::text[]) ORDER BY id FOR SHARE',values:[[proof.employee.id,employeeId].sort()]},...guards];
  const result=await executor.transaction([...prefix,{text:"SELECT trim(concat_ws(' ',e.first_name,e.last_name)) AS name FROM employees e JOIN locations l ON l.id=e.primary_location_id WHERE e.id=$1 AND l.workspace_id=$2",values:[employeeId,workspace.id]},{text:employeeSqlFor({dated:!!period,assigned:!!assignmentId}),values:[employeeId,workspace.id,workspace.timeZone,...(period?[period.startDate,period.endDate]:[]),...(assignmentId?[assignmentId]:[])]},...(assignmentId&&period?[{text:"SELECT nevora_timecard_source($1,$2,$3::date,$4::date) AS source, (SELECT action FROM nevora_timecard_latest WHERE workspace_id=$1 AND employee_id=$2 AND start_date=$3::date AND end_date=$4::date) AS action",values:[workspace.id,employeeId,period.startDate,period.endDate]}]:[]),delegatedReviewPreflightSql(workspace.id,employeeId,proof.employee.id,assignmentId),...guards]);
  const target=result[prefix.length]?.[0] as {name?:string}|undefined,row=result[prefix.length+1]?.[0] as {totalRequests?:number;locationCount?:number;targetCount?:number;snapshot?:unknown}|undefined;
  if(!target?.name)return {state:'unavailable',reason:'access_denied'};
  if(!row||!Number.isSafeInteger(row.totalRequests)||!Number.isSafeInteger(row.locationCount)||!Number.isSafeInteger(row.targetCount)||!row.snapshot)return {state:'unavailable',reason:'read_failed'};
  if((row.totalRequests??0)>(period?EMPLOYEE_CORRECTIONS_PAGE_SIZE:10000)||(row.locationCount??0)>100||(row.targetCount??0)>100)return {state:'unavailable',reason:'source_limit'};
  const snapshot=parseEmployeeTimeCorrections(row.snapshot),validForMs=Math.floor(Math.min(15000,access.validForMs-(Date.now()-Date.parse(access.observedAt))));
  if(snapshot.state!=='ready'||validForMs<=0)return {state:'unavailable',reason:'read_failed'};
  let shiftContext:DelegatedShiftContext|undefined;
  if(assignmentId){
   const context=result[prefix.length+2]?.[0] as {source?:{shiftOutcomes?:Array<{assignmentId:string;date:string;locationId:string;status:string;scheduled?:{startAt:string;endAt:string}}>};action?:string}|undefined;
   const shift=context?.source?.shiftOutcomes?.find(s=>s.assignmentId===assignmentId&&s.status==='UNRESOLVED');
   if(!shift||!snapshot.locations.some(l=>l.id===shift.locationId))return {state:'unavailable',reason:'read_failed'};
   const pending=snapshot.requests.find(r=>r.status==='PENDING'&&r.kind==='MISSING_ENTRY'&&r.locationId===shift.locationId&&(r.assignmentId ? r.assignmentId===assignmentId : !!shift.scheduled&&Date.parse(r.proposedStartAt)<Date.parse(shift.scheduled.endAt)&&Date.parse(r.proposedEndAt)>Date.parse(shift.scheduled.startAt)));
   shiftContext={assignmentId,date:shift.date,locationId:shift.locationId,blocked:context?.action==='FINALIZE'?'finalized':pending?'pending':null,requestId:pending?.id??null};
  }
  const preflight=result[prefix.length+(assignmentId&&period?3:2)]?.[0] as {hasOtherReviewerInWorkspace?:unknown;independentlyReviewableLocationIds?:unknown;targetCanSelfRequest?:unknown}|undefined;
  if(!preflight||typeof preflight.hasOtherReviewerInWorkspace!=='boolean'||!Array.isArray(preflight.independentlyReviewableLocationIds)||preflight.independentlyReviewableLocationIds.some(id=>typeof id!=='string'||!snapshot.locations.some(l=>l.id===id))||typeof preflight.targetCanSelfRequest!=='boolean')return {state:'unavailable',reason:'read_failed'};
  const reviewPreflight={status:'ready' as const,scope:'new_missing_entry' as const,hasOtherReviewerInWorkspace:preflight.hasOtherReviewerInWorkspace,independentlyReviewableLocationIds:preflight.independentlyReviewableLocationIds as string[],targetCanSelfRequest:preflight.targetCanSelfRequest};
  return {...snapshot,reviewPreflight,...(shiftContext?{shiftContext}:{}),employeeId,employeeName:target.name,validForMs,authority:correctionAuthority(proof),recoveryScope:delegatedRecoveryScope(workspace.id)};
 }catch(error){return {state:'unavailable',reason:isManagementAuthorizationError(error)||isOperationalAuthorizationError(error)?'access_denied':schemaMissing(error)?'schema_missing':'read_failed'};}
}

/**
 * Produce an all-or-unavailable pending queue with a session/observation-bounded
 * lifetime. Internal capture retains full connected correction footprints for
 * protected consumers; the public rows expose only bounded decision context.
 */
type ExpectedCorrectionReview = { authority: string; locations: readonly string[] };

async function readManagerTimeCorrectionsCore(
  proof: SessionMutationProof,
  executor: SqlExecutor = neonNotificationExecutor(),
  capture?: (value: CorrectionActionCapture) => void,
  allowEmptyWithoutGrant = false,
  expectedReview?: ExpectedCorrectionReview,
): Promise<ManagerTimeCorrections> {
  try { assertManagementProof(proof,proof?.employee?.id); }
  catch { return {state:'unavailable',reason:'access_denied'}; }
  if (!managerRoles.includes(proof.employee.role as 'OWNER'|'MANAGER')) {
    return {state:'unavailable',reason:'access_denied'};
  }
  try {
    const {access, permissions, historical}=await listCorrectionReviewPermissions(proof,executor);
    const workspace=access.workspace;
    const permitted = proof.employee.role === 'OWNER' ? null : permissions
      .filter(grant => grant.permission === 'REVIEW_TIME_EXCEPTION').map(grant => grant.locationId);
    if (expectedReview && (
      access.authority !== expectedReview.authority || !permitted ||
      JSON.stringify([...permitted].sort()) !== JSON.stringify([...expectedReview.locations].sort())
    )) return {state:'unavailable',reason:'access_denied'};
    if (permitted?.length === 0) {
      if (!allowEmptyWithoutGrant) return {state:'unavailable',reason:'permission_required'};
      const validForMs = Math.floor(access.validForMs - Math.max(0,Date.now()-Date.parse(access.observedAt)));
      return validForMs > 0
        ? {state:'ready',observedAt:access.observedAt,timeZone:workspace.timeZone,requests:[],validForMs,authority:correctionAuthority(proof)}
        : {state:'unavailable',reason:'access_denied'};
    }
    const permissionGuard=correctionReviewStatements(proof,workspace,permitted,access.authority,historical);
    const guards=[
      ...workspaceReadGuard(workspace),
      {text:'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE',values:[proof.employee.id]},
      ...permissionGuard,
    ];
    const result=await executor.transaction([
      ...guards,
      {text:capture ? managerSqlFor(true) : managerSql,values:[workspace.id,proof.employee.id,workspace.timeZone,permitted]},
      ...permissionGuard,
    ]);
    const pages=result[guards.length];
    const complete=assembleCompleteReadPages(pages,'requests',CORRECTION_READ_PAGE_SIZE);
    if (pages.some(page=>!page || typeof page!=='object' || !('timeZone' in page) || page.timeZone!==workspace.timeZone)) {
      return {state:'unavailable',reason:'read_failed'};
    }
    const source=parseManagerTimeCorrections({state:'ready',observedAt:complete.observedAt,timeZone:workspace.timeZone,
      requests:complete.rows,validForMs:45000,...(complete.rows.length>CORRECTION_READ_PAGE_SIZE?{paging:complete.paging}:{})});
    const started=performance.now();
    const [final]=await executor.query<{validForMs:number}>({text:`SELECT floor(LEAST(45000,
      EXTRACT(epoch FROM(s.expires_at-clock_timestamp()))*1000,
      45000-EXTRACT(epoch FROM(clock_timestamp()-$3::timestamptz))*1000))::integer AS "validForMs"
      FROM employee_sessions s JOIN employees e ON e.id=s.employee_id
      WHERE s.token_hash=$1 AND e.id=$2 AND e.active AND e.role IN ('OWNER','MANAGER') AND s.expires_at>clock_timestamp()`,
      values:[proof.sessionTokenHash,proof.employee.id,source.state==='ready'?source.observedAt:null]});
    if(!final)return {state:'unavailable',reason:'access_denied'};
    await executor.transaction(correctionReviewStatements(proof,workspace,permitted,access.authority,historical));
    const remaining=Math.min(final.validForMs-Math.ceil(performance.now()-started),
      access.validForMs-(Date.now()-Date.parse(access.observedAt)));
    if(source.state!=='ready'||remaining<1)return {state:'unavailable',reason:'read_failed'};
    if (capture) capture(parseCorrectionActionCapture(assembleCompleteReadPages(pages,'internalCapture',CORRECTION_READ_PAGE_SIZE).rows,
      source, workspace.id, proof.employee.id, remaining));
    return {...source,validForMs:remaining,authority:correctionAuthority(proof)};
  } catch (error) {
    if (isManagementAuthorizationError(error) || isOperationalAuthorizationError(error)) return {state:'unavailable',reason:'access_denied'};
    if (schemaMissing(error)) return {state:'unavailable',reason:'schema_missing'};
    return {state:'unavailable',reason:'read_failed'};
  }
}

export async function readManagerTimeCorrections(
  proof: SessionMutationProof,
  executor: SqlExecutor = neonNotificationExecutor(),
  { allowEmptyWithoutGrant = false, expectedReview }: { allowEmptyWithoutGrant?: boolean; expectedReview?: ExpectedCorrectionReview } = {},
): Promise<ManagerTimeCorrections> {
 return readManagerTimeCorrectionsCore(proof,executor,undefined,allowEmptyWithoutGrant,expectedReview);
}
export async function readManagerTimeCorrectionsWithInternalCapture(proof: SessionMutationProof, executor: SqlExecutor = neonNotificationExecutor()) {
 const retained: {capture: CorrectionActionCapture | null} = {capture:null};
 const view = await readManagerTimeCorrectionsCore(proof,executor,value => { retained.capture = value; });
 return { view, capture: view.state === 'ready' ? retained.capture : null };
}
