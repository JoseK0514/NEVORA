import {mutationTransaction} from './transaction-composition';
import {assertOperationalAccess,operationalScopeStatements} from '../company-access/operational-scope.server';
import { workspaceReadGuard } from "./workspaces";
import { assertManagementProof } from "./management-session";
import type { SessionMutationProof } from "../shift-changes/types";
import { neonNotificationExecutor } from "./notification-transactions";
import { timeMinutes } from "../scheduling/periods";
import type { SqlExecutor, SqlStatement } from "../notifications/types";
import { randomUUID } from "node:crypto";
import {queryRows} from "@/lib/db";
import {applicationSql} from "@/lib/data/app-sql";

export type LocationStaffingSetting = {
  locationId: string;
  locationName: string;
  minimumStaffPerShift: number | null;
  requiresDesignatedLead: boolean | null;
};

export type CoverageWindow = {
  id: string;
  locationId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  positionRequirements: {positionId: string; quantity: number}[];
  minimumStaff?: number;
};

export type EmployeeHourTarget = {
  eligibleLocationIds: string[];
  positionIds: string[];
  employeeId: string;
  employeeName: string;
  role: string;
  primaryLocationId: string;
  targetWeeklyHours?: number;
  maximumWeeklyHours: number;
};

export async function listLocationStaffingSettings(): Promise<LocationStaffingSetting[]> {
  const sql = applicationSql();
  const rows = queryRows(
    await sql.query(
      `SELECT
         l.id AS location_id,
         l.short_name AS location_name,
         s.minimum_staff_per_shift,
         s.requires_designated_lead
       FROM locations l
       LEFT JOIN location_staffing_settings s
         ON s.location_id = l.id
       WHERE l.active = true
       ORDER BY l.id`,
    ),
  );

  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      locationId: String(item.location_id),
      locationName: String(item.location_name),
      minimumStaffPerShift: item.minimum_staff_per_shift == null ? null : Number(item.minimum_staff_per_shift),
      requiresDesignatedLead: item.requires_designated_lead == null ? null : Boolean(item.requires_designated_lead),
    };
  });
}

export async function listEmployeeHourTargets(employeeId?: string): Promise<EmployeeHourTarget[]> {
  const sql = applicationSql();
  const rows = queryRows(
    await sql.query(
      `SELECT
         e.id AS employee_id,
         e.first_name || ' ' || e.last_name AS employee_name,
         e.role,
         ARRAY(SELECT location_id FROM employee_location_eligibility WHERE employee_id=e.id) AS eligible_location_ids,
         ARRAY(SELECT ep.position_id FROM employee_positions ep JOIN positions p ON p.id=ep.position_id WHERE ep.employee_id=e.id AND p.active=true) AS position_ids,
         e.primary_location_id,
         s.target_weekly_hours,
         COALESCE(s.maximum_weekly_hours, 40) AS maximum_weekly_hours
       FROM employees e
       LEFT JOIN employee_scheduling_settings s
         ON s.employee_id = e.id
       WHERE e.active = true ${employeeId ? "AND e.id = $1" : ""}
       ORDER BY
         CASE e.role
           WHEN 'OWNER' THEN 1
           WHEN 'MANAGER' THEN 2
           WHEN 'LEAD' THEN 3
           ELSE 4
         END,
         e.first_name,
         e.last_name`,
      employeeId ? [employeeId] : [],
    ),
  );

  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      eligibleLocationIds: (item.eligible_location_ids as string[]) ?? [],
      positionIds: (item.position_ids as string[]) ?? [],
      employeeId: String(item.employee_id),
      employeeName: String(item.employee_name),
      role: String(item.role),
      primaryLocationId: String(item.primary_location_id),
      maximumWeeklyHours: Number(item.maximum_weekly_hours ?? 40),
      targetWeeklyHours:
        item.target_weekly_hours === null || item.target_weekly_hours === undefined
          ? undefined
          : Number(item.target_weekly_hours),
    };
  });
}

type StaffingInput = { locationId: string; minimumStaffPerShift: number; requiresDesignatedLead: boolean; only?: "minimum" | "lead" };
type HourTargetInput = { employeeId: string; targetWeeklyHours?: number; maximumWeeklyHours: number; only?: "target" | "maximum" };

function staffingWriteStatements(settings: readonly StaffingInput[]): SqlStatement[] {
  return [...settings].sort((a, b) => a.locationId.localeCompare(b.locationId)).map(setting => ({
    text: `INSERT INTO location_staffing_settings(location_id,minimum_staff_per_shift,requires_designated_lead,updated_at)
      VALUES($1,$2,$3,now()) ON CONFLICT(location_id) DO UPDATE SET
      minimum_staff_per_shift=CASE WHEN $4 THEN EXCLUDED.minimum_staff_per_shift ELSE location_staffing_settings.minimum_staff_per_shift END,
      requires_designated_lead=CASE WHEN $5 THEN EXCLUDED.requires_designated_lead ELSE location_staffing_settings.requires_designated_lead END,
      updated_at=now()
      WHERE ($4 AND location_staffing_settings.minimum_staff_per_shift IS DISTINCT FROM EXCLUDED.minimum_staff_per_shift)
         OR ($5 AND location_staffing_settings.requires_designated_lead IS DISTINCT FROM EXCLUDED.requires_designated_lead)`,
    values: [setting.locationId, setting.minimumStaffPerShift, setting.requiresDesignatedLead, setting.only !== "lead", setting.only !== "minimum"],
  }));
}
function hourTargetWriteStatements(targets: readonly HourTargetInput[]): SqlStatement[] {
  return [...targets].sort((a, b) => a.employeeId.localeCompare(b.employeeId)).map(target => ({
    text: `INSERT INTO employee_scheduling_settings(employee_id,target_weekly_hours,maximum_weekly_hours,updated_at)
      VALUES($1,$2,$3,now()) ON CONFLICT(employee_id) DO UPDATE SET
      target_weekly_hours=CASE WHEN $4 THEN EXCLUDED.target_weekly_hours ELSE employee_scheduling_settings.target_weekly_hours END,
      maximum_weekly_hours=CASE WHEN $5 THEN EXCLUDED.maximum_weekly_hours ELSE employee_scheduling_settings.maximum_weekly_hours END,
      updated_at=now()
      WHERE ($4 AND employee_scheduling_settings.target_weekly_hours IS DISTINCT FROM EXCLUDED.target_weekly_hours)
         OR ($5 AND employee_scheduling_settings.maximum_weekly_hours IS DISTINCT FROM EXCLUDED.maximum_weekly_hours)`,
    values: [target.employeeId, target.targetWeeklyHours ?? null, target.maximumWeeklyHours, target.only !== "maximum", target.only !== "target"],
  }));
}

/** One native Save, one transaction. Parent UPDATE locks serialize absent
 * UPSERT keys as well as existing configuration. Workspace comes first, so the
 * generation global guard cannot hold input tables while waiting on this writer.
 * The final shared proof check covers any later DML/uniqueness wait too. */
export async function saveScheduleHealthSettings(input: {
  staffingSettings: readonly StaffingInput[];
  hourTargets: readonly HourTargetInput[];
  proof: SessionMutationProof;
  /** The iPhone's version check (Dec 10, 2026): each location's staffing as the phone read it (staffingVersion).
   * Checked after the staffing rows are locked; a difference refuses the save with `staffing_changed`. */
  expectedStaffing?: ReadonlyMap<string, string>;
}, executor: SqlExecutor = neonNotificationExecutor()): Promise<void> {
  const actorId = input.proof?.employee?.id ?? '';
  assertManagementProof(input.proof, actorId);
  const { staffingSettings, hourTargets } = input;
  if (new Set(staffingSettings.map(s => s.locationId)).size !== staffingSettings.length || staffingSettings.some(s =>
    !s.locationId || !Number.isInteger(s.minimumStaffPerShift) || s.minimumStaffPerShift < 1 || s.minimumStaffPerShift > 100 || typeof s.requiresDesignatedLead !== 'boolean')) throw new Error('invalid_staffing');
  if (new Set(hourTargets.map(t => t.employeeId)).size !== hourTargets.length || hourTargets.some(t =>
    !t.employeeId || !Number.isFinite(t.maximumWeeklyHours) || t.maximumWeeklyHours < 0 || t.maximumWeeklyHours > 168 ||
    (t.targetWeeklyHours !== undefined && (!Number.isFinite(t.targetWeeklyHours) || t.targetWeeklyHours < 0 || t.targetWeeklyHours > 168)))) throw new Error('invalid_hours');
  const {workspace}=await assertOperationalAccess(input.proof,{kind:'COMPANY'},executor);
  const employeeIds = [...new Set([actorId, ...hourTargets.map(t => t.employeeId)])].sort();
  const locationIds = staffingSettings.map(s => s.locationId).sort();
  const targetIds = hourTargets.map(t => t.employeeId).sort();
  await mutationTransaction(executor,[
    ...workspaceReadGuard(workspace),
    { text: 'SELECT id FROM employees WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE', values: [employeeIds] },
    { text: 'SELECT id FROM locations WHERE id=ANY($1::text[]) OR id IN (SELECT primary_location_id FROM employees WHERE id=ANY($2::text[])) ORDER BY id FOR UPDATE', values: [locationIds, employeeIds] },
    { text: `SELECT (CASE WHEN NOT EXISTS(SELECT 1 FROM unnest($1::text[]) requested(id)
      LEFT JOIN locations l ON l.id=requested.id WHERE l.id IS NULL OR l.workspace_id<>$2 OR NOT l.active)
      THEN '1' ELSE 'settings_location_invalid' END)::integer`, values: [locationIds, workspace.id] },
    { text: `SELECT (CASE WHEN NOT EXISTS(SELECT 1 FROM unnest($1::text[]) requested(id)
      LEFT JOIN employees e ON e.id=requested.id LEFT JOIN locations l ON l.id=e.primary_location_id
      WHERE e.id IS NULL OR NOT e.active OR l.id IS NULL OR l.workspace_id<>$2)
      THEN '1' ELSE 'settings_employee_invalid' END)::integer`, values: [targetIds, workspace.id] },
    { text: 'SELECT employee_id FROM employee_scheduling_settings WHERE employee_id=ANY($1::text[]) ORDER BY employee_id FOR UPDATE', values: [targetIds] },
    { text: 'SELECT location_id FROM location_staffing_settings WHERE location_id=ANY($1::text[]) ORDER BY location_id FOR UPDATE', values: [locationIds] },
    ...[...(input.expectedStaffing ?? [])].sort(([a], [b]) => a.localeCompare(b)).map(([locationId, version]) => ({
      text: `SELECT (CASE WHEN ${staffingVersionSql('$1')}=$2 THEN '1' ELSE 'staffing_changed' END)::integer`, values: [locationId, version] })),
    ...operationalScopeStatements(input.proof,workspace,{kind:'COMPANY'}),
    ...staffingWriteStatements(staffingSettings),
    ...hourTargetWriteStatements(hourTargets),
    ...operationalScopeStatements(input.proof,workspace,{kind:'COMPANY'}),
  ]);
}
export async function saveLocationStaffingSettings(settings: readonly StaffingInput[], proof: SessionMutationProof, executor: SqlExecutor = neonNotificationExecutor(), expectedStaffing?: ReadonlyMap<string, string>): Promise<void> {
  await saveScheduleHealthSettings({ staffingSettings: settings, hourTargets: [], proof, expectedStaffing }, executor);
}

/** A location's staffing as one text, "4|true", or "|" before it's set: the same in SQL and in staffingVersion. */
export const staffingVersionSql = (location: string) => `(COALESCE((SELECT s.minimum_staff_per_shift::text FROM location_staffing_settings s WHERE s.location_id=${location}),'')||'|'||COALESCE((SELECT s.requires_designated_lead::text FROM location_staffing_settings s WHERE s.location_id=${location}),''))`;
export const staffingVersion = (setting: Pick<LocationStaffingSetting, 'minimumStaffPerShift' | 'requiresDesignatedLead'>) =>
  `${setting.minimumStaffPerShift ?? ''}|${setting.requiresDesignatedLead ?? ''}`;
export async function saveEmployeeHourTargets(targets: readonly HourTargetInput[], proof: SessionMutationProof, executor: SqlExecutor = neonNotificationExecutor()): Promise<void> {
  await saveScheduleHealthSettings({ staffingSettings: [], hourTargets: targets, proof }, executor);
}

export async function listCoverageWindows(): Promise<CoverageWindow[]> {
  const sql = applicationSql();
  const rows = queryRows(
    await sql.query(
      `SELECT
         id,
         location_id,
         day_of_week,
         start_time,
         end_time,
         minimum_staff,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('positionId',r.position_id,'quantity',r.quantity) ORDER BY r.position_id) FROM coverage_window_position_requirements r WHERE r.coverage_window_id=location_coverage_windows.id),'[]'::jsonb) AS position_requirements
       FROM location_coverage_windows
       ORDER BY location_id, day_of_week, start_time`,
    ),
  );

  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      positionRequirements: (item.position_requirements as CoverageWindow["positionRequirements"]) ?? [],
      id: String(item.id),
      locationId: String(item.location_id),
      dayOfWeek: Number(item.day_of_week),
      startTime: String(item.start_time).slice(0, 5),
      endTime: String(item.end_time).slice(0, 5),
      minimumStaff:
        item.minimum_staff === null || item.minimum_staff === undefined
          ? undefined
          : Number(item.minimum_staff),
    };
  });
}


type PositionRequirement = { positionId: string; quantity: number };
function validateRequirements(requirements: readonly PositionRequirement[]) {
  if (
    new Set(requirements.map((r) => r.positionId)).size !==
      requirements.length ||
    requirements.some(
      (r) =>
        !r.positionId ||
        !Number.isInteger(r.quantity) ||
        r.quantity < 1 ||
        r.quantity > 100,
    )
  )
    throw new Error(
      "Position quantities must be whole numbers between 1 and 100 with one quantity per position.",
    );
}
function requirementGuards(
  windowId: string,
  requirements: readonly PositionRequirement[],
  workspaceId: string,
  retainUnchangedInactive = false,
): SqlStatement[] {
  const sorted = [...requirements].sort((a, b) =>
    a.positionId.localeCompare(b.positionId),
  );
  const ids = sorted.map((r) => r.positionId);
  return [
    {
      text: "SELECT id FROM positions WHERE id=ANY($1::text[]) ORDER BY id FOR SHARE",
      values: [ids],
    },
    {
      text: `SELECT (CASE WHEN NOT EXISTS(
      SELECT 1 FROM unnest($1::text[], $3::integer[]) requested(id, quantity)
      LEFT JOIN positions p ON p.id=requested.id
      WHERE p.id IS NULL OR p.workspace_id<>$2 OR
        (NOT p.active AND NOT ($5::boolean AND EXISTS(
          SELECT 1 FROM coverage_window_position_requirements held
          WHERE held.coverage_window_id=$4 AND held.position_id=p.id
            AND held.quantity=requested.quantity
        )))
    ) THEN '1' ELSE 'coverage_position_invalid' END)::integer`,
      values: [
        ids,
        workspaceId,
        sorted.map((r) => r.quantity),
        windowId,
        retainUnchangedInactive,
      ],
    },
  ];
}
function requirementWrites(windowId: string, requirements: readonly PositionRequirement[]): SqlStatement[] {
  return [
    { text: 'DELETE FROM coverage_window_position_requirements WHERE coverage_window_id=$1', values: [windowId] },
    ...[...requirements].sort((a, b) => a.positionId.localeCompare(b.positionId)).map(r => ({
      text: 'INSERT INTO coverage_window_position_requirements(coverage_window_id,position_id,quantity) VALUES($1,$2,$3)',
      values: [windowId, r.positionId, r.quantity],
    })),
  ];
}
/** Create one same-day wall-time demand window and its position requirements atomically under company authority. */
export async function createCoverageWindow(
  input: {
    locationId: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    minimumStaff?: number;
    positionRequirements: PositionRequirement[];
    actorEmployeeId: string;
    proof: SessionMutationProof;
  },
  executor?: SqlExecutor,
) {
  assertManagementProof(input.proof, input.actorEmployeeId);
  validateRequirements(input.positionRequirements);
  if (
    !Number.isInteger(input.dayOfWeek) ||
    input.dayOfWeek < 0 ||
    input.dayOfWeek > 6 ||
    timeMinutes(input.startTime) >= timeMinutes(input.endTime, true) ||
    (input.minimumStaff !== undefined &&
      (!Number.isInteger(input.minimumStaff) ||
        input.minimumStaff < 1 ||
        input.minimumStaff > 100))
  )
    throw new Error("Enter a valid coverage period and staffing minimum.");
  const sql=executor??neonNotificationExecutor();
  const {workspace}=await assertOperationalAccess(input.proof,{kind:'COMPANY'},sql);
  const id=randomUUID();
  await mutationTransaction(sql,[
    ...workspaceReadGuard(workspace),
    { text: 'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE', values: [input.actorEmployeeId] },
    {
      text: "SELECT id FROM locations WHERE id=$1 ORDER BY id FOR UPDATE",
      values: [input.locationId],
    },
    {
      text: "SELECT (CASE WHEN EXISTS(SELECT 1 FROM locations WHERE id=$1 AND workspace_id=$2 AND active=true) THEN '1' ELSE 'coverage_location_invalid' END)::integer",
      values: [input.locationId, workspace.id],
    },
    ...requirementGuards(id, input.positionRequirements, workspace.id),
    ...operationalScopeStatements(input.proof,workspace,{kind:'COMPANY'}),
    {
      text: 'INSERT INTO location_coverage_windows(id,location_id,day_of_week,start_time,end_time,minimum_staff) VALUES($1,$2,$3,$4,$5,$6)',
      values: [id, input.locationId, input.dayOfWeek, input.startTime, input.endTime, input.minimumStaff ?? null],
    },
    ...requirementWrites(id, input.positionRequirements),
    ...operationalScopeStatements(input.proof,workspace,{kind:'COMPANY'}),
  ]);
  return id;
}
export async function deleteCoverageWindow(windowId: string, proof: SessionMutationProof, executor: SqlExecutor = neonNotificationExecutor()): Promise<boolean> {
  const actorId = proof?.employee?.id ?? '';
  assertManagementProof(proof, actorId);
  const {workspace}=await assertOperationalAccess(proof,{kind:'COMPANY'},executor);
  const statements: SqlStatement[] = [
    ...workspaceReadGuard(workspace),
    { text: 'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE', values: [actorId] },
    { text: 'SELECT l.id FROM locations l JOIN location_coverage_windows w ON w.location_id=l.id WHERE w.id=$1 ORDER BY l.id FOR UPDATE OF l', values: [windowId] },
    { text: 'SELECT id FROM location_coverage_windows WHERE id=$1 FOR UPDATE', values: [windowId] },
    { text: `SELECT (CASE WHEN NOT EXISTS(SELECT 1 FROM location_coverage_windows w JOIN locations l ON l.id=w.location_id WHERE w.id=$1 AND l.workspace_id<>$2)
      THEN '1' ELSE 'coverage_window_invalid' END)::integer`, values: [windowId, workspace.id] },
    { text: 'SELECT position_id FROM coverage_window_position_requirements WHERE coverage_window_id=$1 ORDER BY position_id FOR UPDATE', values: [windowId] },
    ...operationalScopeStatements(proof,workspace,{kind:'COMPANY'}),
    { text: 'DELETE FROM location_coverage_windows WHERE id=$1 RETURNING id', values: [windowId] },
    ...operationalScopeStatements(proof,workspace,{kind:'COMPANY'}),
  ];
  const index = statements.findIndex(s => s.text.startsWith('DELETE FROM location_coverage_windows'));
  const result = await mutationTransaction(executor,statements);
  return Boolean(result[index]?.[0]);
}

/** Shift times (Jose, Nov 29, 2026): one shift time at one location (start, end, people) on the chosen weekdays, saved
 * as the same per-day coverage windows in one transaction under the same company authority as createCoverageWindow.
 * Editing (`previous`) keeps each kept day's row and its position requirements, removes unchosen days and adds new
 * ones; `days: []` with `previous` removes the shift time. A time that already exists on a chosen day is updated, not
 * duplicated; moving onto another shift time's exact hours on the same day is refused by the window's unique key. */
export type ShiftTimeInput = {
  previous?: { startTime: string; endTime: string } | null;
  startTime: string; endTime: string; minimumStaff: number; days: number[];
};

export async function saveShiftTime(
  input: ShiftTimeInput & { locationId: string; actorEmployeeId: string; proof: SessionMutationProof; expectedVersion?: string },
  executor?: SqlExecutor,
) {
  return saveShiftTimes({ ...input, shifts: [input] }, executor);
}

/** One location's shift times as a fingerprint of its daily rows (day, hours, people). The iPhone reads it with the
 * list and sends it back with a save (Dec 10, 2026), so two editors don't silently overwrite each other; the web keeps
 * last-save-wins. `location` is a SQL expression naming the location id. */
export const shiftTimesVersionSql = (location: string) => `(SELECT md5(COALESCE(string_agg(w.day_of_week::text||'|'||w.start_time::text||'|'||w.end_time::text||'|'||COALESCE(w.minimum_staff::text,''), ',' ORDER BY w.day_of_week, w.start_time, w.end_time), '')) FROM location_coverage_windows w WHERE w.location_id=${location})`;

/** Copy the reviewed shift times atomically. A retry of the same times updates the same daily rows. With
 * `expectedVersion`, the save is refused (`shift_times_changed`) unless the locked rows still match that fingerprint. */
export async function saveShiftTimes(
  input: { locationId: string; shifts: ShiftTimeInput[]; actorEmployeeId: string; proof: SessionMutationProof; expectedVersion?: string },
  executor?: SqlExecutor,
) {
  assertManagementProof(input.proof, input.actorEmployeeId);
  if (!Array.isArray(input.shifts) || !input.shifts.length || input.shifts.length > 200)
    throw new Error("Enter a valid coverage period and staffing minimum.");
  const writes = input.shifts.flatMap(shift => shiftTimeWrites(input.locationId, shift));
  const sql = executor ?? neonNotificationExecutor();
  const { workspace } = await assertOperationalAccess(input.proof, { kind: 'COMPANY' }, sql);
  await mutationTransaction(sql, [
    ...workspaceReadGuard(workspace),
    { text: 'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE', values: [input.actorEmployeeId] },
    { text: 'SELECT id FROM locations WHERE id=$1 ORDER BY id FOR UPDATE', values: [input.locationId] },
    { text: "SELECT (CASE WHEN EXISTS(SELECT 1 FROM locations WHERE id=$1 AND workspace_id=$2 AND active=true) THEN '1' ELSE 'coverage_location_invalid' END)::integer",
      values: [input.locationId, workspace.id] },
    { text: 'SELECT id FROM location_coverage_windows WHERE location_id=$1 ORDER BY id FOR UPDATE', values: [input.locationId] },
    ...(input.expectedVersion === undefined ? [] : [{
      text: `SELECT (CASE WHEN ${shiftTimesVersionSql('$1')}=$2 THEN '1' ELSE 'shift_times_changed' END)::integer`,
      values: [input.locationId, input.expectedVersion] }]),
    ...operationalScopeStatements(input.proof, workspace, { kind: 'COMPANY' }),
    ...writes,
    ...operationalScopeStatements(input.proof, workspace, { kind: 'COMPANY' }),
  ]);
}

function shiftTimeWrites(locationId: string, input: ShiftTimeInput): SqlStatement[] {
  const days = [...new Set(input.days)].sort((a, b) => a - b);
  const period = (start: string, end: string) => /^\d{2}:\d{2}$/.test(start) && /^\d{2}:\d{2}$/.test(end) && timeMinutes(start) < timeMinutes(end, true);
  if (days.some(day => !Number.isInteger(day) || day < 0 || day > 6) || (!days.length && !input.previous) ||
    !period(input.startTime, input.endTime) || (input.previous && !period(input.previous.startTime, input.previous.endTime)) ||
    !Number.isInteger(input.minimumStaff) || input.minimumStaff < 1 || input.minimumStaff > 100)
    throw new Error("Enter a valid coverage period and staffing minimum.");
  const prev = input.previous ?? null;
  const writes: SqlStatement[] = [];
  if (prev) {
    writes.push({ text: 'DELETE FROM location_coverage_windows WHERE location_id=$1 AND start_time=$2 AND end_time=$3 AND NOT (day_of_week = ANY($4::smallint[]))',
      values: [locationId, prev.startTime, prev.endTime, days] });
    if (prev.startTime !== input.startTime || prev.endTime !== input.endTime)
      writes.push({ text: 'UPDATE location_coverage_windows SET start_time=$4, end_time=$5, updated_at=now() WHERE location_id=$1 AND start_time=$2 AND end_time=$3',
        values: [locationId, prev.startTime, prev.endTime, input.startTime, input.endTime] });
  }
  if (days.length) {
    writes.push({ text: 'UPDATE location_coverage_windows SET minimum_staff=$4, updated_at=now() WHERE location_id=$1 AND start_time=$2 AND end_time=$3 AND day_of_week = ANY($5::smallint[])',
      values: [locationId, input.startTime, input.endTime, input.minimumStaff, days] });
    writes.push({ text: `INSERT INTO location_coverage_windows(id,location_id,day_of_week,start_time,end_time,minimum_staff)
      SELECT $6||'-'||d, $1, d, $2, $3, $4 FROM unnest($5::smallint[]) AS d
      WHERE NOT EXISTS (SELECT 1 FROM location_coverage_windows w WHERE w.location_id=$1 AND w.day_of_week=d AND w.start_time=$2 AND w.end_time=$3)`,
      values: [locationId, input.startTime, input.endTime, input.minimumStaff, days, randomUUID()] });
  }
  return writes;
}

/** Replace the full requirement set; an inactive position can remain only with its already-held unchanged quantity. */
export async function replaceCoverageWindowPositionRequirements(
  input: {
    windowId: string;
    requirements: readonly PositionRequirement[];
    actorEmployeeId: string;
    proof: SessionMutationProof;
  },
  executor?: SqlExecutor,
): Promise<void> {
  assertManagementProof(input.proof, input.actorEmployeeId);
  validateRequirements(input.requirements);
  const sql=executor??neonNotificationExecutor();
  const {workspace}=await assertOperationalAccess(input.proof,{kind:'COMPANY'},sql);
  await mutationTransaction(sql,[
    ...workspaceReadGuard(workspace),
    { text: 'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE', values: [input.actorEmployeeId] },
    {
      text: "SELECT l.id FROM locations l JOIN location_coverage_windows w ON w.location_id=l.id WHERE w.id=$1 ORDER BY l.id FOR UPDATE OF l",
      values: [input.windowId],
    },
    {
      text: "SELECT id FROM location_coverage_windows WHERE id=$1 FOR UPDATE",
      values: [input.windowId],
    },
    {
      text: "SELECT (CASE WHEN EXISTS(SELECT 1 FROM location_coverage_windows w JOIN locations l ON l.id=w.location_id WHERE w.id=$1 AND l.workspace_id=$2 AND l.active=true) THEN '1' ELSE 'coverage_window_invalid' END)::integer",
      values: [input.windowId, workspace.id],
    },
    ...requirementGuards(
      input.windowId,
      input.requirements,
      workspace.id,
      true,
    ),
    ...operationalScopeStatements(input.proof,workspace,{kind:'COMPANY'}),
    ...requirementWrites(input.windowId, input.requirements),
    ...operationalScopeStatements(input.proof,workspace,{kind:'COMPANY'}),
  ]);
}
