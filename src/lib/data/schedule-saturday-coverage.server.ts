import 'server-only';

import {assertOperationalAccess,operationalScopeStatements} from '../company-access/operational-scope.server';
import {addDays,isValidWeekStart} from '../date-utils';
import type {SqlExecutor} from '../notifications/types';
import type {SessionMutationProof} from '../shift-changes/types';
import {saturdayCoverageNotes,type SaturdayCoverageInput,type SaturdayCoverageNote} from '../scheduling/saturday-coverage';
import {planEmployeeLock,planOpeningColumns,type PlanOpening} from './build-week.server';
import {projectSchedulingSourceSql,type GenerationSource} from './generation-guards';
import {managementSessionStatements} from './management-session';
import {planRequestValidatorForFacts} from './schedule-plan-requests.server';
import {mapSchedulingSourceFacts} from './scheduling-source-facts';
import {mapWeekendHistory} from './scheduling-weekend-history';
import {neonNotificationExecutor} from './sql-executor';
import {readTransaction} from './transaction-composition';
import {workspaceReadGuard} from './workspaces';

const selected='(SELECT employee_id FROM submitted)';
const forEmployee='t.employee_id IN '+selected;
const workspaceLocation='EXISTS(SELECT FROM locations l WHERE l.id=t.location_id AND l.workspace_id=$1)';
const priorPublication=(alias:"r"|"t")=>`${alias}.week_start=$3 AND EXISTS(SELECT FROM employees actor JOIN locations site ON site.id=actor.primary_location_id WHERE actor.id=${alias}.created_by AND site.workspace_id=$1)`;
const sourceSql=projectSchedulingSourceSql({
  workspaces:'t.id=$1',
  locations:'t.workspace_id=$1',
  positions:'t.workspace_id=$1',
  employees:'t.id IN '+selected,
  employee_location_eligibility:forEmployee+' AND '+workspaceLocation,
  employee_positions:forEmployee,
  employee_scheduling_settings:forEmployee,
  availability_windows:forEmployee,
  weekly_availability_windows:forEmployee+' AND t.week_start BETWEEN $3 AND $2',
  weekly_availability_submissions:forEmployee+' AND t.week_start BETWEEN $3 AND $2',
  availability_exceptions:forEmployee,
  time_off_requests:forEmployee+" AND t.status='APPROVED' AND t.end_date >= $3::date-1 AND t.start_date <= $2::date+7",
  schedules:workspaceLocation+' AND (t.week_start=$3 OR EXISTS(SELECT FROM shifts sh WHERE sh.schedule_id=t.id AND sh.employee_id IN '+selected + '))',
  shifts:forEmployee+' AND EXISTS(SELECT FROM schedules sc JOIN locations l ON l.id=sc.location_id AND l.workspace_id=$1 WHERE sc.id=t.schedule_id)',
  shift_callouts:forEmployee,
  schedule_publication_revisions:priorPublication('t'),
  schedule_publication_revision_shifts:forEmployee+' AND '+workspaceLocation+
    ' AND EXISTS(SELECT FROM schedule_publication_revisions r WHERE r.id=t.revision_id AND ' + priorPublication('r') + ')',
});

const coverageSql=`WITH saturday AS (
  SELECT ${planOpeningColumns} FROM schedule_plan_openings o
  JOIN locations l ON l.id=o.location_id AND l.workspace_id=$1 AND l.active
  WHERE o.workspace_id=$1 AND o.week_start=$2 AND o.location_id=ANY($4::text[]) AND o.time_zone=$5
    AND o.state='REQUESTS' AND o.remaining>0 AND o.starts_at>clock_timestamp()
    AND (o.position_id IS NULL OR EXISTS(SELECT FROM positions p
      WHERE p.id=o.position_id AND p.workspace_id=o.workspace_id AND p.active))
    AND o.date BETWEEN $2::date+4 AND $2::date+5
    AND (o.date=$2::date+5 OR o.end_time>time '00:00' AND o.end_time<o.start_time)
    AND NOT EXISTS(SELECT FROM schedules sc WHERE sc.location_id=o.location_id AND sc.week_start=o.week_start AND sc.status='ARCHIVED')
), submitted AS (
  SELECT DISTINCT r.employee_id FROM schedule_plan_requests r
  JOIN schedule_plan_openings o ON o.workspace_id=r.workspace_id AND o.id=r.opening_id
  JOIN employees e ON e.id=r.employee_id AND e.active AND e.role IN ('EMPLOYEE','LEAD')
  JOIN locations home ON home.id=e.primary_location_id AND home.workspace_id=$1
  WHERE r.workspace_id=$1 AND o.week_start=$2 AND r.state<>'WITHDRAWN'
    AND EXISTS(SELECT FROM employee_location_eligibility el JOIN saturday s ON s."locationId"=el.location_id
      WHERE el.employee_id=e.id)
), choices AS (
  SELECT r.employee_id AS "employeeId",o.date::text,left(o.start_time::text,5) AS "startTime",
    left(o.end_time::text,5) AS "endTime",r.state
  FROM schedule_plan_requests r JOIN schedule_plan_openings o ON o.workspace_id=r.workspace_id AND o.id=r.opening_id
  WHERE r.workspace_id=$1 AND o.week_start=$2 AND r.employee_id IN ${selected}
)
SELECT COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.date,s."startTime",s.id) FROM saturday s),'[]'::jsonb) AS openings,
       COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM choices c),'[]'::jsonb) AS requests,
       CASE WHEN EXISTS(SELECT FROM submitted) THEN ${sourceSql} END AS source`;

type CoverageRead={openings:PlanOpening[];requests:SaturdayCoverageInput['requests'];source:GenerationSource|null};

/** The note is an Owner-only observation. Opening state and choices are read
 * with the same eligibility and publication facts used to evaluate the note. */
export async function readOwnerSaturdayCoverage(proof:SessionMutationProof,week:string,locationIds:readonly string[],
  executor:SqlExecutor=neonNotificationExecutor()):Promise<SaturdayCoverageNote[]> {
  if(proof.employee.role!=='OWNER'||!isValidWeekStart(week)||!locationIds.length)return [];
  const footprint={kind:'LOCATIONS' as const,locationIds};
  const access=await assertOperationalAccess(proof,footprint,executor), {workspace}=access;
  const session=managementSessionStatements(proof,proof.employee.id,['OWNER']);
  const scope=operationalScopeStatements(proof,workspace,footprint,access.authority);
  const guards=[...workspaceReadGuard(workspace),planEmployeeLock(proof.employee.id),...session,...scope];
  const previous=addDays(week,-7);
  const results=await readTransaction(executor,[...guards,{
    text:coverageSql,values:[workspace.id,week,previous,locationIds,workspace.timeZone],
  },...session,...scope]);
  const {openings,requests,source}=results[guards.length][0] as CoverageRead;
  // A legacy schedule can contain held edits. Require a prior publication
  // snapshot before using an absence of assignments as evidence.
  if(!source?.schedule_publication_revisions.length)return [];
  const facts=mapSchedulingSourceFacts(source,{workspaceId:workspace.id,startDate:previous,endDate:addDays(week,6),retainAdjacentCommitments:true});
  const prior=mapWeekendHistory(source,workspace.id,workspace.timeZone,week);
  const employees=new Map(facts.employees.map(employee=>[employee.id,employee]));
  const validate=planRequestValidatorForFacts(facts);
  return saturdayCoverageNotes({week,openings,requests,prior,employees:facts.employees,assignments:facts.ledger,
    canRequest:(opening,id)=>{
      const employee=employees.get(id);
      return employee!==undefined&&validate(opening,employee).canSave;
    },
  });
}
