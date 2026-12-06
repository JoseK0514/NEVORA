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
import {projectSchedulingSourceSql,type GenerationSource} from './generation-guards';
import {ManualAssignmentConflictError} from './manual-assignment-validation';
import {managementSessionStatements} from './management-session';
import {scheduleWeekLockStatements} from './notification-transactions';
import {getShiftValidationContext,insertManualShifts} from './schedules';
import {mapSchedulingSourceFacts,type SchedulingSourceFacts} from './scheduling-source-facts';
import type {GenerationEmployee} from '../scheduling/generation/types';
import {neonNotificationExecutor} from './sql-executor';
import {readTransaction,mutationTransaction} from './transaction-composition';
import {getWorkspace, workspaceReadGuard} from './workspaces';

type RequestState = 'PENDING'|'WITHDRAWN'|'APPROVED'|'FILLED'|'CLOSED';
type ScheduledAssignment = {date:string;startTime:string;endTime:string;place:string;position:string|null};
type OwnRequestInput = PlanOpening & {requestState:RequestState|null;place:string;position:string|null;published:boolean;
  scheduledAssignment:ScheduledAssignment|null;assignmentExists:boolean;requestable:boolean};
type OwnRequest = OwnRequestInput & {conflictsWithTimeOff:boolean};
export type PlanApplicant = {openingId:string;employeeId:string;name:string;active:boolean;
  approvalBlocker:'EMPLOYEE_INACTIVE'|'LOCATION_NOT_ELIGIBLE'|'POSITION_INELIGIBLE'|null};
export type PlanPerson = {id:string;name:string;locationIds:string[];positionIds:string[]};

function employeeSession(proof:SessionMutationProof) {
  if (proof.employee.role!=='EMPLOYEE' && proof.employee.role!=='LEAD') throw new Error('BUILD_WEEK_DENIED');
  return managementSessionStatements(proof,proof.employee.id,[proof.employee.role]);
}

const employeeEligibility = (id:string) => ({
  active:`EXISTS(SELECT FROM employees worker WHERE worker.id=${id} AND worker.active AND worker.role IN ('EMPLOYEE','LEAD'))`,
  location:`EXISTS(SELECT FROM employee_location_eligibility el WHERE el.employee_id=${id} AND el.location_id=o.location_id)`,
  position:`(o.position_id IS NULL OR EXISTS(SELECT FROM employee_positions ep
    JOIN positions p ON p.id=ep.position_id AND p.active AND p.workspace_id=o.workspace_id
    WHERE ep.employee_id=${id} AND ep.position_id=o.position_id))`,
});
const employeeEligible = Object.values(employeeEligibility('$3')).join(' AND ');
const applicantEligibility = employeeEligibility('e.id');
const employeeCandidate = `o.state='REQUESTS' AND o.remaining>0 AND o.starts_at>clock_timestamp()
  AND o.time_zone=$4 AND l.active AND (`+employeeEligible+`)
  AND NOT EXISTS(SELECT FROM schedules sc WHERE sc.location_id=o.location_id AND sc.week_start=o.week_start AND sc.status='ARCHIVED')
  AND NOT EXISTS(SELECT FROM schedule_plan_requests moved WHERE moved.workspace_id=o.workspace_id
    AND moved.allocation_opening_id=o.id AND moved.employee_id=$3 AND moved.state='PENDING')`;

const ownSchedulingRows='t.employee_id=$3';
const ownPlanSchedulingSource=projectSchedulingSourceSql({
  workspaces:'t.id=$1',
  locations:'t.workspace_id=$1',
  positions:'t.workspace_id=$1',
  employees:'t.id=$3',
  employee_location_eligibility:ownSchedulingRows,
  employee_positions:ownSchedulingRows,
  employee_scheduling_settings:ownSchedulingRows,
  availability_windows:ownSchedulingRows,
  weekly_availability_windows:ownSchedulingRows,
  weekly_availability_submissions:ownSchedulingRows,
  availability_exceptions:ownSchedulingRows,
  time_off_requests:ownSchedulingRows+" AND t.status='APPROVED'",
  schedules:'EXISTS(SELECT FROM shifts sh WHERE sh.schedule_id=t.id AND sh.employee_id=$3)',
  shifts:ownSchedulingRows,
  shift_callouts:ownSchedulingRows,
});

/** Read the employee's scheduling facts once with the candidate rows. The SQL
 * gates posting state and authority. The assignment validator owns work rules. */
async function readOwnPlanRequestInputs(proof:SessionMutationProof, workspace:Awaited<ReturnType<typeof getWorkspace>>,
  intakeOpen:boolean, executor:SqlExecutor, openingId?:string) {
  const session=employeeSession(proof);
  const guards=[...workspaceReadGuard(workspace),planEmployeeLock(proof.employee.id),...session];
  const results=await readTransaction(executor,[...guards,{
    text:`WITH openings AS (
      SELECT `+planOpeningColumns+`,o.starts_at AS "sortTime",l.name AS place,p.name AS position,
      CASE WHEN r.state='PENDING' AND o.starts_at<=clock_timestamp() THEN 'CLOSED' ELSE r.state END AS "requestState",
      ($2 AND (`+employeeCandidate+`)) AS requestable,
      published.assignment IS NOT NULL AS published,published.assignment AS "scheduledAssignment",
      EXISTS(SELECT FROM shifts a WHERE a.id=r.assignment_id AND a.employee_id=r.employee_id) AS "assignmentExists"
      FROM schedule_plan_openings o JOIN locations l ON l.id=o.location_id AND l.workspace_id=o.workspace_id
      LEFT JOIN positions p ON p.id=o.position_id AND p.workspace_id=o.workspace_id
      LEFT JOIN schedule_plan_requests r ON r.workspace_id=o.workspace_id AND r.opening_id=o.id AND r.employee_id=$3
      LEFT JOIN LATERAL (
        SELECT jsonb_build_object('date',a.date::text,'startTime',left(a.start_time::text,5),'endTime',left(a.end_time::text,5),
          'place',site.name,'position',a.position_name) AS assignment
        FROM schedule_publication_revision_shifts a JOIN schedule_publication_revisions v ON v.id=a.revision_id
        JOIN locations site ON site.id=a.location_id AND site.workspace_id=o.workspace_id AND site.active
        JOIN employee_location_eligibility eligible ON eligible.location_id=site.id AND eligible.employee_id=r.employee_id
        WHERE r.state='APPROVED' AND a.source_shift_id=r.assignment_id AND a.employee_id=r.employee_id AND NOT a.is_callout_approved
          AND NOT EXISTS (SELECT 1 FROM schedule_publication_revisions latest
            WHERE latest.week_start=v.week_start AND latest.revision_number>v.revision_number)
        ORDER BY v.created_at DESC,v.id LIMIT 1
      ) published ON true
      WHERE o.workspace_id=$1 AND ($5::uuid IS NULL OR o.id=$5)
        AND (r.state IS NOT NULL OR $2 AND (`+employeeCandidate+`))
    )
    SELECT COALESCE((SELECT jsonb_agg(to_jsonb(o)-'sortTime' ORDER BY NOT o."canOpen",o."sortTime",o.id)
      FROM openings o),'[]'::jsonb) AS openings,
      CASE WHEN EXISTS(SELECT FROM openings WHERE requestable OR "requestState"='PENDING') THEN ${ownPlanSchedulingSource} END AS source`,
    values:[workspace.id,intakeOpen,proof.employee.id,workspace.timeZone,openingId??null],
  },...session]);
  return results[guards.length][0] as {openings:OwnRequestInput[];source:GenerationSource|null};
}

const needsRequestValidation = (opening:OwnRequestInput) => opening.requestable || opening.requestState==='PENDING';

function planRequestValidator(source:GenerationSource, workspaceId:string, employeeId:string, openings:readonly OwnRequestInput[]) {
  const dates=openings.filter(needsRequestValidation).map(opening=>opening.date).sort();
  const facts=mapSchedulingSourceFacts(source,{
    workspaceId,startDate:dates[0],endDate:addDays(dates.at(-1)!,1),retainAdjacentCommitments:true,
  });
  const employee=facts.employees.find(worker=>worker.id===employeeId);
  if (!employee) throw new PlanAssignmentError('This employee is unavailable for this shift.');
  const validate=planRequestValidatorForFacts(facts);
  return (opening:OwnRequestInput)=>validate(opening,employee);
}

export function planRequestValidatorForFacts(facts:SchedulingSourceFacts) {
  const locations=new Map(facts.locations.map(location=>[location.id,location]));
  const positions=new Map(facts.positions.map(position=>[position.id,position]));
  const shiftsByEmployee=Map.groupBy(facts.ledger,shift=>shift.employeeId);
  return (opening:PlanOpening,employee:GenerationEmployee) => {
    const location=locations.get(opening.locationId);
    if (!location) throw new PlanAssignmentError('This location is unavailable for this shift.');
    return validateShift({
      candidate:planCandidate(opening,employee.id),workspace:facts.workspace,location,
      position:opening.positionId ? positions.get(opening.positionId) : undefined,employee,existingShifts:shiftsByEmployee.get(employee.id)??[],
      availability:employee.availability,weeklyAvailability:employee.weeklyAvailability,
      availabilityExceptions:employee.availabilityExceptions,managementRestrictions:employee.managementRestrictions,
      approvedTimeOff:employee.approvedTimeOff,operationalProfile:employee.operationalProfile,
      mode:'MANAGER_SCHEDULE',policy:facts.policy,
    });
  };
}

export async function readOwnPlanRequests(proof:SessionMutationProof, intakeOpen:boolean, executor:SqlExecutor=neonNotificationExecutor()) {
  const workspace=await getWorkspace(executor);
  const {openings,source}=await readOwnPlanRequestInputs(proof,workspace,intakeOpen,executor);
  const validate=source&&planRequestValidator(source,workspace.id,proof.employee.id,openings);
  const visible:OwnRequest[]=[];
  for (const opening of openings) {
    const validation=needsRequestValidation(opening) ? validate?.(opening) : undefined;
    const requestable=opening.requestable && Boolean(validation?.canSave);
    const conflictsWithTimeOff=opening.requestState==='PENDING' &&
      Boolean(validation?.blockers.some(issue=>issue.code==='APPROVED_TIME_OFF'));
    if (opening.requestState!==null||requestable) visible.push({...opening,requestable,conflictsWithTimeOff});
  }
  return visible;
}

export async function changeOwnPlanRequest(proof:SessionMutationProof, id:string, action:'REQUEST'|'WITHDRAW',
  executor:SqlExecutor=neonNotificationExecutor()) {
  if (!buildUuid(id)) throw new Error('INVALID_WEEK_PLAN');
  const session=employeeSession(proof),workspace=await getWorkspace(executor);
  const actor=proof.employee.id;
  let opening:PlanOpening|undefined;
  let requestSource:GenerationSource|undefined;
  if (action==='REQUEST') {
    const {openings,source}=await readOwnPlanRequestInputs(proof,workspace,true,executor,id);
    const [candidate]=openings;
    if (!candidate?.requestable||!source) throw new Error('build_week_changed');
    rejectBlockers(planRequestValidator(source,workspace.id,actor,openings)(candidate));
    opening=candidate;
    requestSource=source;
  } else {
    [opening]=await readPlanOpening(workspace.id,id,executor);
  }
  if (!opening) throw new Error('BUILD_WEEK_CHANGED');

  await mutationTransaction(executor,[
    ...workspaceReadGuard(workspace),...scheduleWeekLockStatements([opening.week]),planEmployeeLock(actor),...session,
    ...(requestSource ? [
      // Pin the same facts after acquiring the write locks. SQL checks for a
      // stale observation without duplicating the scheduling rules.
      buildGuard(`EXISTS(SELECT FROM schedule_plan_openings o JOIN locations l ON l.id=o.location_id AND l.workspace_id=o.workspace_id
         WHERE o.workspace_id=$1 AND o.id=$2 AND (`+employeeCandidate+`))
         AND ${ownPlanSchedulingSource}=$5::jsonb`,'changed',[workspace.id,id,actor,workspace.timeZone,JSON.stringify(requestSource)]),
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
    text:`SELECT o.id AS "openingId",e.id AS "employeeId",concat_ws(' ',e.first_name,e.last_name) AS name,e.active,
      CASE WHEN NOT (${applicantEligibility.active}) THEN 'EMPLOYEE_INACTIVE'
        WHEN NOT (${applicantEligibility.location}) THEN 'LOCATION_NOT_ELIGIBLE'
        WHEN NOT (${applicantEligibility.position}) THEN 'POSITION_INELIGIBLE' END AS "approvalBlocker"
      FROM schedule_plan_requests r JOIN schedule_plan_openings o ON o.workspace_id=r.workspace_id AND o.id=COALESCE(r.allocation_opening_id,r.opening_id)
      JOIN employees e ON e.id=r.employee_id
      WHERE o.workspace_id=$1 AND o.week_start=$2 AND o.location_id=ANY($3::text[]) AND o.state='REQUESTS'
        AND o.starts_at>clock_timestamp() AND r.state='PENDING' GROUP BY o.workspace_id,o.id,e.id ORDER BY MIN(r.updated_at),e.id`,values:[workspace.id,week,locationIds],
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

const planCandidate=(opening:PlanOpening,employeeId:string)=>
  ({...opening,employeeId,positionId:opening.positionId??undefined,isDesignatedLead:false});

async function validatePlannedAssignment(opening:PlanOpening,employeeId:string,executor:SqlExecutor) {
  const candidate=planCandidate(opening,employeeId);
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
