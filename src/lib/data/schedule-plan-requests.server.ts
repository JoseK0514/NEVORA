import 'server-only';

import {createHash} from 'node:crypto';
import {addDays} from '../date-utils';
import {assertOperationalAccess, operationalScopeStatements} from '../company-access/operational-scope.server';
import type {SqlExecutor, SqlStatement} from '../notifications/types';
import type {SessionMutationProof} from '../shift-changes/types';
import {safeBuildId} from '../scheduling/build-week';
import {validateShift} from '../scheduling/validate-shift';
import {workforcePermissionStatements} from '../workforce/authority.server';
import {buildGuard,buildUuid,planEmployeeLock,planOpeningColumns,planReceipt,readPlanOpening,type PlanOpening} from './build-week.server';
import {ManualAssignmentConflictError} from './manual-assignment-validation';
import {managementSessionStatements} from './management-session';
import {scheduleWeekLockStatements} from './notification-transactions';
import {getShiftValidationContext,insertManualShifts} from './schedules';
import {neonNotificationExecutor} from './sql-executor';
import {readTransaction,mutationTransaction} from './transaction-composition';
import {getWorkspace, workspaceReadGuard} from './workspaces';

type RequestState = 'PENDING'|'WITHDRAWN'|'APPROVED'|'FILLED'|'CLOSED';
type OwnRequest = PlanOpening & {requestState:RequestState|null;place:string;position:string|null;published:boolean;assignmentExists:boolean;requestable:boolean};
export type PlanApplicant = {openingId:string;employeeId:string;name:string;active:boolean};
export type PlanPerson = {id:string;name:string;locationIds:string[];positionIds:string[]};

function employeeSession(proof:SessionMutationProof) {
  if (proof.employee.role!=='EMPLOYEE' && proof.employee.role!=='LEAD') throw new Error('BUILD_WEEK_DENIED');
  return managementSessionStatements(proof,proof.employee.id,[proof.employee.role]);
}

const employeeEligible = `EXISTS(SELECT FROM employees e WHERE e.id=$3 AND e.active AND e.role IN ('EMPLOYEE','LEAD'))
  AND EXISTS(SELECT FROM employee_location_eligibility el WHERE el.employee_id=$3 AND el.location_id=o.location_id)
  AND (o.position_id IS NULL OR EXISTS(SELECT FROM employee_positions ep
    JOIN positions p ON p.id=ep.position_id AND p.active AND p.workspace_id=o.workspace_id
    WHERE ep.employee_id=$3 AND ep.position_id=o.position_id))`;
const employeeCandidate = `o.state='REQUESTS' AND o.remaining>0 AND o.starts_at>clock_timestamp()
  AND o.time_zone=$4 AND l.active AND (`+employeeEligible+`)
  AND NOT EXISTS(SELECT FROM schedules sc WHERE sc.location_id=o.location_id AND sc.week_start=o.week_start AND sc.status='ARCHIVED')
  AND NOT EXISTS(SELECT FROM schedule_plan_requests moved WHERE moved.workspace_id=o.workspace_id
    AND moved.allocation_opening_id=o.id AND moved.employee_id=$3 AND moved.state='PENDING')`;

export async function readOwnPlanRequests(proof:SessionMutationProof, intakeOpen:boolean, executor:SqlExecutor=neonNotificationExecutor()) {
  const session=employeeSession(proof), workspace=await getWorkspace(executor);
  const guards=[...workspaceReadGuard(workspace),planEmployeeLock(proof.employee.id),...session];
  const results=await readTransaction(executor,[...guards,{
    text:`SELECT `+planOpeningColumns+`,l.name AS place,p.name AS position,
      CASE WHEN r.state='PENDING' AND o.starts_at<=clock_timestamp() THEN 'CLOSED' ELSE r.state END AS "requestState",
      (`+employeeCandidate+`) AS requestable,
      EXISTS(SELECT FROM schedule_publication_revision_shifts a WHERE a.source_shift_id=r.assignment_id AND a.employee_id=r.employee_id
        AND a.revision_id=(SELECT latest.id FROM schedule_publication_revisions latest
          WHERE latest.week_start=o.week_start ORDER BY latest.revision_number DESC LIMIT 1)) AS published,
      EXISTS(SELECT FROM shifts a WHERE a.id=r.assignment_id AND a.employee_id=r.employee_id) AS "assignmentExists"
      FROM schedule_plan_openings o JOIN locations l ON l.id=o.location_id AND l.workspace_id=o.workspace_id
      LEFT JOIN positions p ON p.id=o.position_id AND p.workspace_id=o.workspace_id
      LEFT JOIN schedule_plan_requests r ON r.workspace_id=o.workspace_id AND r.opening_id=o.id AND r.employee_id=$3
      WHERE o.workspace_id=$1 AND (r.state IS NOT NULL OR $2 AND (`+employeeCandidate+`))
      ORDER BY CASE WHEN o.starts_at>clock_timestamp() THEN 0 ELSE 1 END,o.starts_at,o.id LIMIT 150`,
    values:[workspace.id,intakeOpen,proof.employee.id,workspace.timeZone],
  },...session]);
  return results[guards.length] as unknown as OwnRequest[];
}

export async function changeOwnPlanRequest(proof:SessionMutationProof, id:string, action:'REQUEST'|'WITHDRAW',
  executor:SqlExecutor=neonNotificationExecutor()) {
  if (!buildUuid(id)) throw new Error('INVALID_WEEK_PLAN');
  const session=employeeSession(proof),workspace=await getWorkspace(executor);
  const actor=proof.employee.id;
  const [opening]=await readPlanOpening(workspace.id,id,executor);
  if (!opening) throw new Error('BUILD_WEEK_CHANGED');

  if (action==='REQUEST') {
    const guards=[...workspaceReadGuard(workspace),planEmployeeLock(actor),...session];
    await readTransaction(executor,[...guards,buildGuard(`EXISTS(SELECT FROM schedule_plan_openings o
      JOIN locations l ON l.id=o.location_id AND l.workspace_id=o.workspace_id
      WHERE o.workspace_id=$1 AND o.id=$2 AND (`+employeeCandidate+`))`,'changed',
      [workspace.id,id,actor,workspace.timeZone]),...session]);
    const validation = await validatePlannedAssignment(opening,actor,executor);
    rejectBlockers(validation.validation);
  }
  await mutationTransaction(executor,[
    ...workspaceReadGuard(workspace),...scheduleWeekLockStatements([opening.week]),planEmployeeLock(actor),...session,
    ...(action==='REQUEST' ? [
      buildGuard(`EXISTS(SELECT FROM schedule_plan_openings o JOIN locations l ON l.id=o.location_id AND l.workspace_id=o.workspace_id
         WHERE o.workspace_id=$1 AND o.id=$2 AND (`+employeeCandidate+`))`,'changed',[workspace.id,id,actor,workspace.timeZone]),
      {text:`INSERT INTO schedule_plan_requests(workspace_id,opening_id,employee_id,state)
          VALUES($1,$2,$3,'PENDING') ON CONFLICT(workspace_id,opening_id,employee_id)
          DO UPDATE SET state='PENDING',allocation_opening_id=NULL,updated_at=clock_timestamp() WHERE schedule_plan_requests.state='WITHDRAWN'`,
       values:[workspace.id,id,actor]},
    ]:[
      {text:`UPDATE schedule_plan_requests SET state='WITHDRAWN',updated_at=clock_timestamp()
        WHERE workspace_id=$1 AND opening_id=$2 AND employee_id=$3 AND state='PENDING'`,values:[workspace.id,id,actor]},
    ]),
    buildGuard(`EXISTS(SELECT FROM schedule_plan_requests WHERE workspace_id=$1 AND opening_id=$2 AND employee_id=$3 AND state=$4)`,
      'changed',[workspace.id,id,actor,action==='REQUEST'?'PENDING':'WITHDRAWN']),
    ...session,
  ]);
}

export async function readPlanPeople(proof:SessionMutationProof,week:string,locationIds:readonly string[],
  executor:SqlExecutor=neonNotificationExecutor()) {
  if (!locationIds.length) return {people:[] as PlanPerson[],applicants:[] as PlanApplicant[]};
  const access=await assertOperationalAccess(proof,{kind:'LOCATIONS',locationIds},executor);
  const {workspace}=access;
  const guards=[...workspaceReadGuard(workspace),planEmployeeLock(proof.employee.id),
    ...operationalScopeStatements(proof,workspace,{kind:'LOCATIONS',locationIds},access.authority)];
  const results=await readTransaction(executor,[...guards,{
    text:`SELECT e.id,concat_ws(' ',e.first_name,e.last_name) AS name,
      ARRAY(SELECT DISTINCT el.location_id FROM employee_location_eligibility el JOIN locations l ON l.id=el.location_id
        WHERE el.employee_id=e.id AND l.workspace_id=$1 AND l.active AND el.location_id=ANY($2::text[]) ORDER BY el.location_id) AS "locationIds",
      ARRAY(SELECT ep.position_id FROM employee_positions ep JOIN positions p ON p.id=ep.position_id
        WHERE ep.employee_id=e.id AND p.workspace_id=$1 AND p.active ORDER BY ep.position_id) AS "positionIds"
      FROM employees e JOIN locations home ON home.id=e.primary_location_id AND home.workspace_id=$1
      WHERE e.active AND EXISTS(SELECT FROM employee_location_eligibility el WHERE el.employee_id=e.id AND el.location_id=ANY($2::text[]))
      ORDER BY e.first_name,e.last_name,e.id`,values:[workspace.id,locationIds],
  },{
    text:`SELECT o.id AS "openingId",e.id AS "employeeId",concat_ws(' ',e.first_name,e.last_name) AS name,e.active
      FROM schedule_plan_requests r JOIN schedule_plan_openings o ON o.workspace_id=r.workspace_id AND o.id=COALESCE(r.allocation_opening_id,r.opening_id)
      JOIN employees e ON e.id=r.employee_id
      WHERE o.workspace_id=$1 AND o.week_start=$2 AND o.location_id=ANY($3::text[]) AND o.state='REQUESTS'
        AND o.starts_at>clock_timestamp() AND r.state='PENDING' GROUP BY o.id,e.id ORDER BY MIN(r.updated_at),e.id`,values:[workspace.id,week,locationIds],
  },...guards.slice(3)]);
  return {people:results[guards.length] as unknown as PlanPerson[],applicants:results[guards.length+1] as unknown as PlanApplicant[]};
}

export class PlanAssignmentError extends Error {}

type ScheduleValidation=ReturnType<typeof validateShift>;
const warnings=(validation:ScheduleValidation)=>({status:'warnings' as const,
  messages:validation.warnings.map(issue=>issue.message),codes:validation.warnings.map(issue=>issue.code),
  hours:validation.projectedHours.map(x=>x.projectedHours),
});

class PlanWarningReview extends Error {
  constructor(readonly result:ReturnType<typeof warnings>) {super('Review schedule warnings');}
}

function rejectBlockers(validation:ScheduleValidation) {
  const issue=validation.blockers[0];
  if (issue) throw new ManualAssignmentConflictError(issue.code,issue.message,issue.details);
}

async function validatePlannedAssignment(opening:PlanOpening,employeeId:string,executor:SqlExecutor) {
  const candidate={...opening,employeeId,positionId:opening.positionId ?? undefined,isDesignatedLead:false};
  const source=await getShiftValidationContext({...candidate,weekStart:opening.week,endDate:addDays(opening.date,1)},executor);
  if (!source) throw new PlanAssignmentError('This employee is unavailable for this shift.');
  return {candidate,validation:validateShift({...source,candidate,mode:'MANAGER_SCHEDULE'})};
}

export async function assignPlanOpening(proof:SessionMutationProof,input:{openingId:string;employeeId:string;operationId:string;
  request:boolean;confirmWarnings:boolean},executor:SqlExecutor=neonNotificationExecutor()) {
  const {openingId,employeeId,operationId,request,confirmWarnings}=input;
  if (!buildUuid(openingId)||!buildUuid(operationId)||!safeBuildId(employeeId)) throw new Error('INVALID_WEEK_PLAN');
  const first=await assertOperationalAccess(proof,undefined,executor);
  const [opening]=await readPlanOpening(first.workspace.id,openingId,executor);
  if (!opening) throw new Error('BUILD_WEEK_CHANGED');
  const access=await assertOperationalAccess(proof,{kind:'LOCATIONS',locationIds:[opening.locationId]},executor);
  const {workspace}=access, actor=proof.employee.id;
  const guards=request ? workforcePermissionStatements(proof,workspace,'PUBLISH_SCHEDULE',[opening.locationId],access.authority)
    : operationalScopeStatements(proof,workspace,{kind:'LOCATIONS',locationIds:[opening.locationId]},access.authority);
  const commandHash=createHash('sha256').update(JSON.stringify([openingId,employeeId,request])).digest('hex');
  const replay=async()=>{
    const reads=await readTransaction(executor,[...workspaceReadGuard(workspace),planEmployeeLock(actor),...guards,{
      text:'SELECT actor_id,command_hash FROM schedule_plan_receipts WHERE workspace_id=$1 AND id=$2',values:[workspace.id,operationId],
    },...guards]);
    const receipt=reads[3+guards.length][0] as {actor_id:string; command_hash:string}|undefined;
    if (!receipt) return false;
    if (receipt.actor_id!==actor || receipt.command_hash!==commandHash) throw new Error('BUILD_WEEK_CHANGED');
    return true;
  };
  if (await replay()) return {status:'saved' as const};
  if (opening.timeZone!==workspace.timeZone || !['PRIVATE','REQUESTS'].includes(opening.state) ||
    (request && (opening.state!=='REQUESTS'||Date.parse(opening.startsAt)<=Date.now()))) throw new Error('BUILD_WEEK_CHANGED');

  const {candidate,validation}=await validatePlannedAssignment(opening,employeeId,executor);
  rejectBlockers(validation);
  if (validation.warnings.length && !confirmWarnings) return warnings(validation);


  try {
    await insertManualShifts({proof,actorEmployeeId:actor,weekStart:opening.week},[candidate],executor,{
      review:current=>{if (!confirmWarnings&&current.warnings.length) throw new PlanWarningReview(warnings(current));},
      finish:([id]):SqlStatement[]=>[
      ...guards,
      buildGuard(`EXISTS(SELECT FROM schedule_plan_openings o WHERE o.workspace_id=$1 AND o.id=$2
        AND o.state=$4 AND o.remaining>0 AND o.time_zone=$5
        AND (o.state='PRIVATE' OR o.starts_at>clock_timestamp())
        AND NOT EXISTS(SELECT FROM schedules sc WHERE sc.location_id=o.location_id AND sc.week_start=o.week_start AND sc.status='ARCHIVED')
        AND (NOT $6::boolean OR (
          (`+employeeEligible+`) AND EXISTS(SELECT FROM schedule_plan_requests r
            WHERE r.workspace_id=o.workspace_id AND COALESCE(r.allocation_opening_id,r.opening_id)=o.id AND r.employee_id=$3 AND r.state='PENDING'))))`,
        'changed',[workspace.id,openingId,employeeId,opening.state,workspace.timeZone,request]),
      {text:`UPDATE schedule_plan_openings SET remaining=remaining-1,
          state=CASE WHEN remaining=1 THEN 'FILLED' ELSE state END WHERE workspace_id=$1 AND id=$2`,
       values:[workspace.id,openingId]},
      {text:`WITH selected AS (
          SELECT opening_id FROM schedule_plan_requests
          WHERE workspace_id=$1 AND COALESCE(allocation_opening_id,opening_id)=$2 AND employee_id=$3 AND state='PENDING'
          ORDER BY (opening_id=$2) DESC,updated_at,opening_id LIMIT 1
        )
        UPDATE schedule_plan_requests r SET
          state=CASE WHEN r.opening_id=(SELECT opening_id FROM selected) THEN 'APPROVED' ELSE 'FILLED' END,
          assignment_id=CASE WHEN r.opening_id=(SELECT opening_id FROM selected) THEN $4::text ELSE NULL END,
          updated_at=clock_timestamp()
        WHERE r.workspace_id=$1 AND COALESCE(r.allocation_opening_id,r.opening_id)=$2 AND r.employee_id=$3 AND r.state='PENDING'`,
       values:[workspace.id,openingId,employeeId,id]},
      // This shares the same week lock and transaction with the new held shift.
      {text:`UPDATE schedule_plan_requests r SET state='FILLED',updated_at=clock_timestamp()
        FROM schedule_plan_openings o WHERE o.workspace_id=$1 AND o.id=$2 AND o.state='FILLED'
          AND r.workspace_id=o.workspace_id AND COALESCE(r.allocation_opening_id,r.opening_id)=o.id AND r.state='PENDING'`,
       values:[workspace.id,openingId]},
      planReceipt(workspace.id,operationId,actor,commandHash,{added:1}),
    ]});
    return {status:'saved' as const};
  } catch(error) {
    if (await replay()) return {status:'saved' as const};
    if (error instanceof PlanWarningReview) return error.result;
    throw error;
  }
}
