import 'server-only';

import {createHash, randomUUID} from 'node:crypto';
import {shiftBoundaryInstants} from '../business-time';
import {isValidWeekStart} from '../date-utils';
import type {SqlExecutor, SqlStatement} from '../notifications/types';
import type {SessionMutationProof} from '../shift-changes/types';
import {assertOperationalAccess, operationalScopeStatements} from '../company-access/operational-scope.server';
import {workforcePermissionStatements} from '../workforce/authority.server';
import {
  buildWeekKey, shiftPeopleLimit, parseBuildWeekRows, privateDraftPatterns, reviewBuildWeek, reviewPrivateDraft, type BuildWeekReview, type PlannedSupply, type ShiftTerms,
} from '../scheduling/build-week';
import {scheduleWeekLockStatements} from './notification-transactions';
import {neonNotificationExecutor} from './sql-executor';
import {readTransaction, mutationTransaction} from './transaction-composition';
import {workspaceReadGuard} from './workspaces';
import {currentCalloutReleaseSql} from './shift-change-release';

export type PlanOpening = ShiftTerms & {
  id:string; week:string; startsAt:string; timeZone:string;
  state:'PRIVATE'|'REQUESTS'|'CLOSED'|'FILLED'; remaining:number; canOpen:boolean;
};
type Catalog = {id:string; name:string};
type Snapshot = {
  supplies:PlannedSupply[]; locations:Catalog[]; positions:Catalog[]; archived:string[];
  openings:PlanOpening[];
};
type Admission = Awaited<ReturnType<typeof assertOperationalAccess>>;
export const buildUuid = (value:unknown):value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const hash = (value:unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const idsFor = (values:string[]) => [...new Set(values)].sort();

export function savedPrivateDraft(week:string, openings:readonly PlanOpening[], locationId:string) {
  const privateOpenings = openings.filter(opening=>opening.locationId===locationId && opening.state==='PRIVATE');
  if (!privateOpenings.length) return null;
  return {revision:hash(privateOpenings),rows:privateDraftPatterns(week,privateOpenings)};
}
export const planEmployeeLock = (id:string):SqlStatement => ({
  text:'SELECT id FROM employees WHERE id=$1 FOR SHARE',values:[id],
});
export const buildGuard = (condition:string, code:string, values:readonly unknown[]):SqlStatement => ({
  text:`SELECT (CASE WHEN (` + condition + `) THEN '1' ELSE 'build_week_` + code + `' END)::integer`,
  values,
});

export const planOpeningColumns = `o.id::text,o.location_id AS "locationId",o.week_start::text AS week,o.date::text,
  left(o.start_time::text,5) AS "startTime",left(o.end_time::text,5) AS "endTime",
  o.position_id AS "positionId",o.starts_at::text AS "startsAt",o.time_zone AS "timeZone",o.state,o.remaining,(o.starts_at>clock_timestamp()) AS "canOpen"`;

const snapshotSql = `WITH openings AS (
  SELECT ` + planOpeningColumns + ` FROM schedule_plan_openings o
  WHERE o.workspace_id=$1 AND o.week_start=$2 AND o.location_id=ANY($3::text[])
    AND o.remaining>0 AND (o.state='PRIVATE' OR o.state='REQUESTS' AND o.starts_at>clock_timestamp())
), supplies AS (
  SELECT sh.id,sc.location_id AS "locationId",sh.date::text,sh.position_id AS "positionId",
    left(sh.start_time::text,5) AS "startTime",left(sh.end_time::text,5) AS "endTime",1 AS count,
    CASE WHEN e.active THEN 'assigned' ELSE 'inactive' END AS state,false AS reducible
  FROM schedules sc JOIN locations l ON l.id=sc.location_id AND l.workspace_id=$1
  JOIN shifts sh ON sh.schedule_id=sc.id JOIN employees e ON e.id=sh.employee_id
  WHERE sc.week_start=$2 AND sc.location_id=ANY($3::text[]) AND sc.status<>'ARCHIVED'
    AND NOT EXISTS (SELECT FROM shift_callouts c WHERE `+currentCalloutReleaseSql('c','sh','sc')+`)
  UNION ALL
  SELECT id,"locationId",date,"positionId","startTime","endTime",remaining,
    CASE WHEN state='REQUESTS' THEN 'requests' ELSE 'private' END,true
  FROM openings
  UNION ALL
  SELECT id::text,location_id,date::text,position_id,left(start_time::text,5),left(end_time::text,5),1,'requests',false
  FROM manager_open_shifts WHERE workspace_id=$1 AND location_id=ANY($3::text[])
    AND date BETWEEN $2::date AND $2::date+6
    AND claimed_by IS NULL AND withdrawn_by IS NULL AND starts_at>clock_timestamp()
)
SELECT jsonb_build_object(
  'supplies',COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.state,s.id) FROM supplies s),'[]'::jsonb),
  'openings',COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.date,o."startTime",o.id) FROM openings o),'[]'::jsonb),
  'archived',COALESCE((SELECT jsonb_agg(location_id ORDER BY location_id) FROM schedules WHERE week_start=$2
    AND location_id=ANY($3::text[]) AND status='ARCHIVED'),'[]'::jsonb),
  'locations',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name,id)
    FROM locations WHERE workspace_id=$1 AND id=ANY($3::text[]) AND active),'[]'::jsonb),
  'positions',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name,id)
    FROM positions WHERE workspace_id=$1 AND active),'[]'::jsonb)
) AS snapshot`;

export async function readBuildWeek(proof:SessionMutationProof, week:string, selected?:readonly string[],
  executor:SqlExecutor=neonNotificationExecutor()) {
  if (!isValidWeekStart(week)) throw new Error('INVALID_WEEK_PLAN');
  const access = await assertOperationalAccess(proof, selected?.length ? {kind:'LOCATIONS',locationIds:selected} : undefined,executor);
  const {workspace} = access;
  const ownLocations = access.scope.mode === 'LOCATIONS' ? access.scope.locationIds : null;
  const locations = selected?.length ? idsFor([...selected]) : (await executor.query<Catalog>({
    text:'SELECT id,name FROM locations WHERE workspace_id=$1 AND active AND ($2::text[] IS NULL OR id=ANY($2)) ORDER BY id',
    values:[workspace.id,ownLocations],
  })).map(location=>location.id);
  const guards = locations.length ? planScope(proof,access,locations) :
    operationalScopeStatements(proof,workspace,access.scope.mode==='COMPANY'?{kind:'COMPANY'}:{kind:'LOCATIONS',locationIds:access.scope.locationIds},access.authority);
  const results = await readTransaction(executor,[
    ...workspaceReadGuard(workspace),planEmployeeLock(proof.employee.id),...guards,
    {text:snapshotSql,values:[workspace.id,week,locations]},
    ...guards,
  ]);
  const {snapshot} = results[3+guards.length][0] as {snapshot:Snapshot};
  return {snapshot,access,locations};
}

function planScope(proof:SessionMutationProof, access:Admission, locations:readonly string[]) {
  return operationalScopeStatements(proof,access.workspace,{kind:'LOCATIONS',locationIds:locations},access.authority);
}

async function reviewed(proof:SessionMutationProof, week:string, input:unknown, executor:SqlExecutor, editRevision?:string) {
  const rows = parseBuildWeekRows(week,input);
  const editing = editRevision !== undefined;
  if (editing && (typeof editRevision!=='string'||!/^[a-f0-9]{64}$/.test(editRevision)||
    rows.some(row=>row.locationId!==rows[0].locationId))) throw new Error('INVALID_WEEK_PLAN');
  const read = await readBuildWeek(proof,week,idsFor(rows.map(row=>row.locationId)),executor);
  const {snapshot} = read;
  const problems = rows.flatMap(row => {
    let code: 'location'|'position'|'archived'|'time'|undefined;
    if (!snapshot.locations.some(location=>location.id===row.locationId)) code='location';
    else if (snapshot.archived.includes(row.locationId)) code='archived';
    else if (row.positionId && !snapshot.positions.some(position=>position.id===row.positionId)) code='position';
    else {
      try {shiftBoundaryInstants(row,read.access.workspace.timeZone);}
      catch {code='time';}
    }
    return code ? [{row,code}] : [];
  });
  const draftChanged = editing && savedPrivateDraft(week,snapshot.openings,rows[0].locationId)?.revision!==editRevision;
  const review = editing ? reviewPrivateDraft(rows,snapshot.supplies) : reviewBuildWeek(rows,snapshot.supplies);
  return {...read,review,rows,problems,draftChanged,version:hash([read.access.workspace.timeZone,rows,snapshot,editRevision])};
}

export type BuildReviewResult = {review:BuildWeekReview;version:string;
  problems:{row:ShiftTerms;code:'location'|'position'|'archived'|'time'}[]};

export async function previewBuildWeek(proof:SessionMutationProof, week:string, input:unknown,
  executor:SqlExecutor=neonNotificationExecutor(),editRevision?:string):Promise<BuildReviewResult> {
  const {review,version,problems,draftChanged} = await reviewed(proof,week,input,executor,editRevision);
  if (draftChanged) throw new Error('BUILD_WEEK_CHANGED');
  return {review,version,problems};
}

export type BuildSaveResult = {added:number;removed?:number};

export const planReceipt = (workspaceId:string, operationId:string, actorId:string, commandHash:string, result:BuildSaveResult):SqlStatement => ({
  text:'INSERT INTO schedule_plan_receipts(workspace_id,id,actor_id,command_hash,result) VALUES($1,$2,$3,$4,$5::jsonb)',
  values:[workspaceId,operationId,actorId,commandHash,JSON.stringify(result)],
});

export async function saveBuildWeek(proof:SessionMutationProof, week:string, input:unknown, version:string, operationId:string,
  executor:SqlExecutor=neonNotificationExecutor(),mode:'reconcile'|'add-one'='reconcile',editRevision?:string):Promise<BuildSaveResult> {
  if (!buildUuid(operationId)||!/^[a-f0-9]{64}$/.test(version)) throw new Error('INVALID_WEEK_PLAN');
  const command = await reviewed(proof,week,input,executor,editRevision);
  const {access,locations,review,snapshot,rows,problems} = command;
  const {workspace} = access;
  const actor = proof.employee.id;
  const guards = planScope(proof,access,locations);
  if (mode==='add-one' && (rows.length!==1||rows[0].people!==1||editRevision!==undefined)) throw new Error('INVALID_WEEK_PLAN');
  const requestHash = hash(editRevision===undefined?[week,rows,mode]:[week,rows,mode,editRevision]);
  const receiptQuery = {text:'SELECT actor_id,command_hash,result FROM schedule_plan_receipts WHERE workspace_id=$1 AND id=$2',
    values:[workspace.id,operationId]};
  const replay = async () => {
    const reads = await readTransaction(executor,[...workspaceReadGuard(workspace),planEmployeeLock(actor),...guards,receiptQuery,...guards]);
    const prior=reads[3+guards.length][0] as {actor_id:string;command_hash:string;result:BuildSaveResult} | undefined;
    if (!prior) return null;
    if (prior.actor_id!==actor || prior.command_hash!==requestHash) throw new Error('BUILD_WEEK_CHANGED');
    return prior.result;
  };
  const prior = await replay();
  if (prior) return prior;
  if (version!==command.version || problems.length || command.draftChanged) throw new Error('BUILD_WEEK_CHANGED');
  const reductions = new Map(mode==='reconcile'?review.reductions.map(item=>[item.id,item]):[]);
  const remainingPublic = new Map<string,string>();
  for (const opening of snapshot.openings) {
    if (opening.state!=='REQUESTS' || opening.remaining<=(reductions.get(opening.id)?.count??0)) continue;
    remainingPublic.set(buildWeekKey(opening),opening.id);
  }
  const publicLocations = new Set<string>();
  const updates=snapshot.openings.flatMap(opening=>{
    const reduction=reductions.get(opening.id);
    if (!reduction) return [];
    if (opening.state==='REQUESTS') publicLocations.add(opening.locationId);
    const remaining=opening.remaining-reduction.count;
    const replacement=remaining===0 && opening.state==='REQUESTS' ? remainingPublic.get(buildWeekKey(opening)) : undefined;
    return [{id:opening.id,remaining,replacement:replacement??null,
      state:remaining>0?opening.state:reduction.covered?'FILLED':'CLOSED',
      applicant_state:reduction.covered?'FILLED':'CLOSED'}];
  });
  const reductionGuards=publicLocations.size ? workforcePermissionStatements(proof,workspace,'PUBLISH_SCHEDULE',
    [...publicLocations],access.authority) : [];
  const removed=[...reductions.values()].reduce((total,item)=>total+item.count,0);
  const result:BuildSaveResult = {added:mode==='add-one'?1:review.total,...(removed?{removed}:{})};
  const additions = review.rows.filter(row=>mode==='add-one'||row.add>0).map(row=>({
    id:randomUUID(), location_id:row.locationId,date:row.date,position_id:row.positionId,
    start_time:row.startTime,end_time:row.endTime, starts_at:shiftBoundaryInstants(row,workspace.timeZone).startAt, remaining:mode==='add-one'?1:row.add,
  }));
  try {
    await mutationTransaction(executor,[
      ...workspaceReadGuard(workspace),...scheduleWeekLockStatements([week]),planEmployeeLock(actor),...guards,
      buildGuard('(SELECT snapshot FROM ('+snapshotSql+') latest)=$4::jsonb','changed',[workspace.id,week,locations,JSON.stringify(snapshot)]),
      ...reductionGuards,
      ...(updates.length?[{
        text:`UPDATE schedule_plan_openings o SET remaining=x.remaining,state=x.state
          FROM jsonb_to_recordset($2::jsonb) x(id uuid,remaining integer,state text)
          WHERE o.workspace_id=$1 AND o.id=x.id`,values:[workspace.id,JSON.stringify(updates)],
      },{
        text:`UPDATE schedule_plan_requests r SET allocation_opening_id=x.replacement
          FROM jsonb_to_recordset($2::jsonb) x(id uuid,replacement uuid)
          WHERE r.workspace_id=$1 AND COALESCE(r.allocation_opening_id,r.opening_id)=x.id
            AND r.state='PENDING' AND x.replacement IS NOT NULL`,values:[workspace.id,JSON.stringify(updates)],
      },{
        text:`UPDATE schedule_plan_requests r SET state=x.applicant_state,updated_at=clock_timestamp()
          FROM jsonb_to_recordset($2::jsonb) x(id uuid,remaining integer,replacement uuid,applicant_state text)
          WHERE r.workspace_id=$1 AND COALESCE(r.allocation_opening_id,r.opening_id)=x.id
            AND r.state='PENDING' AND x.remaining=0 AND x.replacement IS NULL`,values:[workspace.id,JSON.stringify(updates)],
      }]:[]),
      {text:`INSERT INTO schedule_plan_openings
          (workspace_id,id,location_id,week_start,date,position_id,start_time,end_time,starts_at,time_zone,capacity,remaining,created_by)
        SELECT $1,r.id,r.location_id,$2,r.date,r.position_id,r.start_time,r.end_time,r.starts_at,$3,r.remaining,r.remaining,$4
        FROM jsonb_to_recordset($5::jsonb) r(id uuid,location_id text,date date,position_id text,start_time time,end_time time,
          starts_at timestamptz,remaining integer)`,
        values:[workspace.id,week,workspace.timeZone,actor,JSON.stringify(additions)]},
      // Validate the committed shape under the same week lock as reductions and
      // inserts. Check only the edited windows: unrelated legacy drafts must
      // remain independently editable, and their original counts stay visible.
      buildGuard(`NOT EXISTS (
        SELECT 1 FROM schedule_plan_openings o
        WHERE o.workspace_id=$1 AND o.week_start=$2 AND o.remaining>0
          AND (o.state='PRIVATE' OR o.state='REQUESTS' AND o.starts_at>clock_timestamp())
          AND EXISTS (
            SELECT 1 FROM jsonb_to_recordset($3::jsonb)
              r("locationId" text,date date,"positionId" text,"startTime" time,"endTime" time)
            WHERE o.location_id=r."locationId" AND o.date=r.date
              AND o.position_id IS NOT DISTINCT FROM r."positionId" AND o.start_time=r."startTime"
              AND (CASE WHEN o.end_time='24:00' AND o.start_time<>'00:00' THEN '00:00'::time ELSE o.end_time END)
                =(CASE WHEN r."endTime"='24:00' AND r."startTime"<>'00:00' THEN '00:00'::time ELSE r."endTime" END)
          )
        GROUP BY o.location_id,o.date,o.position_id,o.start_time,
          CASE WHEN o.end_time='24:00' AND o.start_time<>'00:00' THEN '00:00'::time ELSE o.end_time END
        HAVING SUM(o.remaining)>$4
      )`,'limit',[workspace.id,week,JSON.stringify(rows),shiftPeopleLimit]),
      planReceipt(workspace.id,operationId,actor,requestHash,result),
      ...reductionGuards,...guards,
    ]);
    return result;
  } catch (error) {
    // A second tab or a timed-out first response can find the committed receipt
    // after waiting for the same week lock. The receipt is actor and input bound.
    const completed = await replay();
    if (completed) return completed;
    if (String(error).includes('build_week_limit')) throw new Error('BUILD_WEEK_LIMIT');
    if (String(error).includes('build_week_changed')) throw new Error('BUILD_WEEK_CHANGED');
    throw error;
  }
}

export function readPlanOpening(workspaceId:string, id:string, executor:SqlExecutor) {
  return executor.query<PlanOpening>({text:`SELECT `+planOpeningColumns+` FROM schedule_plan_openings o WHERE workspace_id=$1 AND id=$2`,
    values:[workspaceId,id]});
}

export async function movePlanOpening(proof:SessionMutationProof, id:string, destination:'REQUESTS'|'CLOSED',
  executor:SqlExecutor=neonNotificationExecutor()) {
  if (!buildUuid(id)) throw new Error('INVALID_WEEK_PLAN');
  const {workspace} = await assertOperationalAccess(proof,undefined,executor);
  const [opening] = await readPlanOpening(workspace.id,id,executor);
  if (!opening) throw new Error('BUILD_WEEK_CHANGED');
  const access = await assertOperationalAccess(proof,{kind:'LOCATIONS',locationIds:[opening.locationId]},executor);
  const guards = destination==='REQUESTS'||opening.state==='REQUESTS'
    ? workforcePermissionStatements(proof,access.workspace,'PUBLISH_SCHEDULE',[opening.locationId],access.authority)
    : planScope(proof,access,[opening.locationId]);
  await mutationTransaction(executor,[
    ...workspaceReadGuard(access.workspace),...scheduleWeekLockStatements([opening.week]),planEmployeeLock(proof.employee.id),...guards,
    buildGuard(`EXISTS(SELECT FROM schedule_plan_openings o JOIN locations l ON l.id=o.location_id
      WHERE o.workspace_id=$1 AND o.id=$2 AND o.remaining>0 AND (o.state=$3 OR o.state=$5 AND o.state IN ('PRIVATE','REQUESTS'))
        AND ($3='CLOSED' OR l.active AND o.starts_at>clock_timestamp() AND o.time_zone=$4
          AND NOT EXISTS(SELECT FROM schedules sc WHERE sc.location_id=o.location_id AND sc.week_start=o.week_start AND sc.status='ARCHIVED')
          AND (o.position_id IS NULL OR EXISTS(SELECT FROM positions p WHERE p.id=o.position_id AND p.workspace_id=$1 AND p.active))))`,
      'changed',[workspace.id,id,destination,access.workspace.timeZone,opening.state]),
    {text:`UPDATE schedule_plan_openings SET state=$3 WHERE workspace_id=$1 AND id=$2 AND state<>$3`,values:[workspace.id,id,destination]},
    ...(destination==='CLOSED' ? [{text:`UPDATE schedule_plan_requests SET state='CLOSED',updated_at=clock_timestamp()
      WHERE workspace_id=$1 AND COALESCE(allocation_opening_id,opening_id)=$2 AND state='PENDING'`,values:[workspace.id,id]}]:[]),
    ...guards,
  ]);
}


export async function readPlanOpeningCount(proof:SessionMutationProof,week:string,locationIds:readonly string[],
  executor:SqlExecutor=neonNotificationExecutor()) {
  if (!locationIds.length) return 0;
  const access=await assertOperationalAccess(proof,{kind:'LOCATIONS',locationIds},executor);
  const guards=planScope(proof,access,locationIds);
  const reads=await readTransaction(executor,[
    ...workspaceReadGuard(access.workspace),planEmployeeLock(proof.employee.id),...guards,
    {text:`SELECT COALESCE(SUM(o.remaining),0)::integer AS count FROM schedule_plan_openings o
      JOIN locations l ON l.id=o.location_id AND l.workspace_id=o.workspace_id AND l.active
      WHERE o.workspace_id=$1 AND o.week_start=$2 AND o.location_id=ANY($3::text[])
        AND (o.state='PRIVATE' OR o.state='REQUESTS' AND o.starts_at>clock_timestamp())`,values:[access.workspace.id,week,locationIds]},
    ...guards,
  ]);
  return (reads[3+guards.length][0] as {count:number}).count;
}
