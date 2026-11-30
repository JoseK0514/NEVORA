import 'server-only';
import { assertOperationalAccess, isOperationalAuthorizationError, operationalScopeStatements, OperationalUnavailableError } from '../company-access/operational-scope.server';
import type { OperationalRead } from '../company-access/model';
import type { SqlExecutor, SqlStatement } from '../notifications/types';
import type { SessionMutationProof } from '../shift-changes/types';
import { isValidWeekStart } from '../date-utils';
import { parseShiftPlanRows, parseWeeklyShiftPlan, savedShiftRows, type PlanAssignment, type PlanWindow, type ShiftPlanRow } from '../scheduling/weekly-shift-plan';
import { workspaceReadGuard } from './workspaces';
import { isManagementAuthorizationError } from './management-session';
import { currentCalloutReleaseSql } from './shift-change-release';
import { neonNotificationExecutor } from './sql-executor';
import { mutationTransaction, readTransaction } from './transaction-composition';

type PlanLocation = {
  id: string; name: string; revision: number; rows: ShiftPlanRow[]; assignments: PlanAssignment[];
};
type WeeklyPlanData = { locations: PlanLocation[]; positions: { id: string; name: string }[] };

function employeeLock(proof: SessionMutationProof): SqlStatement {
  return { text: 'SELECT id FROM employees WHERE id=$1 FOR SHARE', values: [proof.employee.id] };
}

export async function readWeeklyShiftPlan(proof: SessionMutationProof, weekStart: string,
  ex: SqlExecutor = neonNotificationExecutor()): Promise<OperationalRead<WeeklyPlanData>> {
  if (!isValidWeekStart(weekStart)) return { state: 'unavailable', reason: 'read_failed' };
  try {
    const access = await assertOperationalAccess(proof, undefined, ex);
    const { workspace, scope, authority, observedAt, validForMs } = access;
    const locations = scope.mode === 'COMPANY' ? null : scope.locationIds;
    const coverage = locations ? { kind: 'LOCATIONS' as const, locationIds: locations } : { kind: 'COMPANY' as const, locationIds: [] };
    const guards = operationalScopeStatements(proof, workspace, coverage, authority);
    const start = [...workspaceReadGuard(workspace), employeeLock(proof), ...guards];
    const values = [workspace.id, locations, weekStart];
    const withinScope = 'l.workspace_id=$1 AND l.active AND ($2::text[] IS NULL OR l.id=ANY($2))';
    const result = await readTransaction(ex, [
      ...start,
      { text: `SELECT l.id, l.name, COALESCE(p.revision,0) AS revision, p.rows FROM locations l
        LEFT JOIN weekly_shift_plans p ON p.workspace_id=l.workspace_id AND p.location_id=l.id AND p.week_start=$3::date
        WHERE ${withinScope} ORDER BY l.name,l.id`, values },
      { text: 'SELECT id,name FROM positions WHERE workspace_id=$1 AND active ORDER BY name,id', values: [workspace.id] },
      { text: `SELECT w.location_id AS "locationId",w.day_of_week AS "dayOfWeek",
         LEFT(w.start_time::text,5) AS "startTime",LEFT(w.end_time::text,5) AS "endTime",
         COALESCE(w.minimum_staff,st.minimum_staff_per_shift,1) AS people,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('positionId',p.id,'people',r.quantity) ORDER BY p.id)
           FROM coverage_window_position_requirements r JOIN positions p ON p.id=r.position_id AND p.active
           WHERE r.coverage_window_id=w.id),'[]'::jsonb) AS requirements
         FROM location_coverage_windows w JOIN locations l ON l.id=w.location_id
         LEFT JOIN location_staffing_settings st ON st.location_id=l.id
         WHERE ${withinScope} ORDER BY l.id,w.start_time,w.end_time,w.day_of_week`, values: values.slice(0, 2) },
      { text: `SELECT l.id AS "locationId",sh.employee_id AS "employeeId",sh.date::text,
          LEFT(sh.start_time::text,5) AS "startTime",LEFT(sh.end_time::text,5) AS "endTime",sh.position_id AS "positionId"
          FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id JOIN locations l ON l.id=s.location_id
          WHERE ${withinScope} AND s.week_start=$3::date AND s.status IN ('DRAFT','PUBLISHED')
          AND NOT EXISTS(SELECT 1 FROM shift_callouts c WHERE ${currentCalloutReleaseSql()})
          ORDER BY l.id,sh.date,sh.start_time,sh.id LIMIT 5001`, values },
      ...guards,
    ]);
    const [sites, positions, recurring, shifts] = result.slice(start.length) as [
      { id: string; name: string; revision: number; rows: unknown }[],
      WeeklyPlanData['positions'],
      (PlanWindow & { locationId: string; requirements: { positionId: string; people: number }[] })[],
      (PlanAssignment & { locationId: string })[],
    ];
    if (shifts.length > 5000) return { state: 'unavailable', reason: 'source_limit' };
    const data = sites.map(({ id, name, revision, rows }): PlanLocation => {
      const assigned = shifts.filter(shift => shift.locationId === id);
      const windows = recurring.filter(window => window.locationId === id).flatMap(({ requirements, people, ...window }) => {
        const remaining = people - requirements.reduce((sum, r) => sum + r.people, 0);
        return [...requirements.map(r => ({ ...window, ...r })), ...(remaining > 0 ? [{ ...window, people: remaining }] : [])];
      });
      const draft = revision ? parseShiftPlanRows(rows) : savedShiftRows(windows);
      if (!draft) throw Error('Invalid weekly plan source');
      return { id, name, revision, rows: draft, assignments: assigned };
    });
    return { state: 'ready', data: { locations: data, positions }, coverage, authority, observedAt, validForMs };
  } catch (error) {
    return { state: 'unavailable', reason: denied(error) ? 'access_denied' : 'read_failed' };
  }
}

export type WeeklyPlanSaveResult =
  | { status: 'saved'; revisions: Record<string, number> }
  | { status: 'invalid' | 'access' | 'changed' | 'failed' };

const denied = (error: unknown) => isOperationalAuthorizationError(error) || isManagementAuthorizationError(error);
const matches = (error: unknown, reason: string) =>
  error instanceof Error && error.message === `invalid input syntax for type integer: "${reason}"`;

export async function saveWeeklyShiftPlan(proof: SessionMutationProof, value: unknown,
  ex: SqlExecutor = neonNotificationExecutor()): Promise<WeeklyPlanSaveResult> {
  const plan = parseWeeklyShiftPlan(value);
  if (!plan) return { status: 'invalid' };

  const ids = plan.locations.map(location => location.locationId).sort();
  const positions = [...new Set(plan.locations.flatMap(location => location.rows.flatMap(row => row.positionId ? [row.positionId] : [])))].sort();
  const footprint = { kind: 'LOCATIONS' as const, locationIds: ids };

  try {
    const { workspace, authority } = await assertOperationalAccess(proof, footprint, ex);
    const guards = operationalScopeStatements(proof, workspace, footprint, authority);
    const payload = JSON.stringify(plan.locations);
    const terms = `jsonb_to_recordset($3::jsonb) AS x("locationId" text, "expectedRevision" integer, rows jsonb)`;
    const values = [workspace.id, plan.weekStart, payload];
    const prefix: SqlStatement[] = [
      ...workspaceReadGuard(workspace),
      employeeLock(proof),
      { text: 'SELECT id FROM locations WHERE workspace_id=$1 AND id=ANY($2::text[]) ORDER BY id FOR UPDATE', values: [workspace.id, ids] },
      ...guards,
      { text: `SELECT (CASE WHEN count(*)=$3 THEN '1' ELSE 'shift_plan_location_changed' END)::integer
        FROM locations WHERE workspace_id=$1 AND id=ANY($2::text[]) AND active`, values: [workspace.id, ids, ids.length] },
      { text: 'SELECT id FROM positions WHERE workspace_id=$1 AND id=ANY($2::text[]) ORDER BY id FOR SHARE', values: [workspace.id, positions] },
      { text: `SELECT (CASE WHEN count(*)=$3 THEN '1' ELSE 'shift_plan_location_changed' END)::integer
        FROM positions WHERE workspace_id=$1 AND id=ANY($2::text[]) AND active`, values: [workspace.id, positions, positions.length] },
      { text: `SELECT (CASE WHEN EXISTS(
         SELECT 1 FROM ${terms} LEFT JOIN weekly_shift_plans p
           ON p.workspace_id=$1 AND p.week_start=$2::date AND p.location_id=x."locationId"
         WHERE x."expectedRevision"<>COALESCE(p.revision,0) AND p.rows IS DISTINCT FROM x.rows
        ) THEN 'shift_plan_revision_conflict' ELSE '1' END)::integer`, values },
      { text: `INSERT INTO weekly_shift_plans(workspace_id,week_start,location_id,rows,revision,updated_by)
        SELECT $1,$2::date,x."locationId",x.rows,1,$4 FROM ${terms}
        ON CONFLICT (workspace_id,week_start,location_id) DO UPDATE
        SET rows=EXCLUDED.rows,revision=weekly_shift_plans.revision+1,updated_by=EXCLUDED.updated_by,updated_at=now()
        WHERE weekly_shift_plans.rows IS DISTINCT FROM EXCLUDED.rows`, values: [...values, proof.employee.id] },
      ...guards,
    ];
    const result = await mutationTransaction(ex, [...prefix, {
      text: `SELECT location_id AS id,revision FROM weekly_shift_plans WHERE workspace_id=$1 AND week_start=$2::date AND location_id=ANY($3::text[])`,
      values: [workspace.id, plan.weekStart, ids],
    }]);
    const saved = result[prefix.length] as { id: string; revision: number }[];
    return { status: 'saved', revisions: Object.fromEntries(saved.map(({ id, revision }) => [id, revision])) };
  } catch (error) {
    if (denied(error)) return { status: 'access' };
    if (matches(error, 'shift_plan_revision_conflict') || matches(error, 'shift_plan_location_changed') || matches(error, 'workspace_version_conflict')) return { status: 'changed' };
    if (error instanceof OperationalUnavailableError && error.reason === 'access_denied') return { status: 'access' };
    return { status: 'failed' };
  }
}
