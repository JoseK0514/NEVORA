import {shiftReviewSql,shiftReviewGuards,requireShiftReview,ShiftReviewConflictError,withShiftReviewConflict} from './shift-review';
import { databaseDate as dateValue } from './database-date';
import {assertOperationalAccess, OperationalAuthorizationError} from '../company-access/operational-scope.server';
import { ManualAssignmentConflictError, type ManualAssignmentReview } from './manual-assignment-validation';
import { currentCalloutReleaseSql } from './shift-change-release';
import { resolveOperationalRuleProfile } from '../shift-changes/policy';
import type { AssignmentOrigin } from '../domain';
import type { GenerationClaims } from '../scheduling/generation-claims';
import { normalizeAssignmentOrigin } from '../scheduling/generation-provenance';
import { deleteGeneratedDraftShift } from './generation-exclusions';
import { randomUUID } from "node:crypto";
import {queryRows} from "@/lib/db";
import {applicationSql} from "@/lib/data/app-sql";
import { commitPublishedWeekChange, neonNotificationExecutor, type GuardedWeekState } from "./notification-transactions";
import type { SqlExecutor, SqlStatement } from "../notifications/types";
import { addDays, isDateInWeek, weekStartFor } from "../date-utils";
import { minutesInWorkweek, shiftPeriod } from "../scheduling/periods";
import { readAvailabilityInputs } from "./availability-inputs";
import type { ScheduleStatus, UserRole, Position } from "@/lib/domain";

import type { SessionMutationProof } from '../shift-changes/types';
import { assertManagementProof, managementSessionCheck } from './management-session';
import { decodeCoverageRepairReview } from './coverage-repair.server';
import { CoverageRepairConflictError } from '../scheduling/coverage-repair';
import { schedulingIssueMessage } from '../scheduling/validate-shift';
import { PublicationLocationMoveError } from '../scheduling/pending-changes';

export type ScheduleShiftRow = {
  assignmentOrigin?: AssignmentOrigin;
  generatedClaims?: GenerationClaims | null;
  id: string;
  scheduleId: string;
  employeeId: string;
  employeeName: string;
  locationId: string;
  locationAddress?: string | null;
  date: string;
  startTime: string;
  endTime: string;
  notes?: string;
  positionId?: string;
  isDesignatedLead: boolean;
  isCalloutApproved: boolean;
  scheduleStatus: ScheduleStatus;
};

export type LocationScheduleStatus = {
  scheduleId: string;
  locationId: string;
  status: ScheduleStatus;
};

function timeValue(value: unknown) {
  return String(value).slice(0, 5);
}

/**
 * Read by owning schedule week by default. Business-workweek mode includes prior
 * Sunday overnight carry-in and excludes archived parents; callers calculating
 * hours still clip each returned interval to the requested week.
 */
export async function listWeekShifts({
  weekStart,
  employeeId,
  publishedOnly = false,
  byBusinessWorkweek = false,
}: {
  weekStart: string;
  employeeId?: string;
  publishedOnly?: boolean;
  byBusinessWorkweek?: boolean;
}, executor?: SqlExecutor): Promise<ScheduleShiftRow[]> {
  const sql = executor ? {query:(text:string,values:unknown[])=>executor.query({text,values})} : applicationSql();

  const conditions = byBusinessWorkweek
    ? ["s.status <> 'ARCHIVED'", "((sh.date >= $1 AND sh.date < $2) OR (sh.date = $3 AND sh.end_time < sh.start_time))"]
    : ["s.week_start = $1"];
  const values: Array<string> = byBusinessWorkweek ? [weekStart, addDays(weekStart, 7), addDays(weekStart, -1)] : [weekStart];

  if (employeeId) {
    values.push(employeeId);
    conditions.push(`sh.employee_id = $${values.length}`);
  }

  if (publishedOnly) {
    conditions.push("s.status = 'PUBLISHED'");
  }

  const rows = queryRows(
    await sql.query(
      `SELECT
         sh.id,
         sh.schedule_id,
         sh.employee_id,
         e.first_name || ' ' || e.last_name AS employee_name,
         s.location_id,
         sh.date,
         sh.start_time,
         sh.end_time,
         sh.notes,
         sh.position_id,
         sh.assignment_origin,
         sh.generated_claims,
         sh.is_designated_lead,
         EXISTS (
           SELECT 1
           FROM shift_callouts c
           WHERE ${currentCalloutReleaseSql()}
         ) AS approved_callout,
         s.status AS schedule_status
       FROM shifts sh
       JOIN schedules s ON s.id = sh.schedule_id
       JOIN employees e ON e.id = sh.employee_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY sh.date, sh.start_time, e.first_name, e.last_name`,
      values,
    ),
  );

  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id),
      scheduleId: String(item.schedule_id),
      employeeId: String(item.employee_id),
      employeeName: String(item.employee_name),
      locationId: String(item.location_id),
      date: dateValue(item.date),
      startTime: timeValue(item.start_time),
      endTime: timeValue(item.end_time),
      positionId: item.position_id ? String(item.position_id) : undefined,
      assignmentOrigin: normalizeAssignmentOrigin(item.assignment_origin),
      generatedClaims: item.generated_claims as GenerationClaims | null ?? null,
      notes: item.notes ? String(item.notes) : undefined,
      isDesignatedLead: Boolean(item.is_designated_lead),
      isCalloutApproved: Boolean(item.approved_callout),
      scheduleStatus: item.schedule_status as ScheduleStatus,
    };
  });
}

export async function listScheduleStatuses(weekStart: string): Promise<LocationScheduleStatus[]> {
  const sql = applicationSql();
  const rows = queryRows(
    await sql.query(
      `SELECT id, location_id, status
       FROM schedules
       WHERE week_start = $1
       ORDER BY location_id`,
      [weekStart],
    ),
  );

  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      scheduleId: String(item.id),
      locationId: String(item.location_id),
      status: item.status as ScheduleStatus,
    };
  });
}

/**
 * Gather preview rules, including all nonarchived commitments across locations.
 * These parallel reads are advisory; the canonical mutation protocol reloads and
 * guards the complete source before saving rather than trusting this preview.
 */
export async function getShiftValidationContext({
  employeeId,
  locationId,
  positionId,
  date,
  endDate,
}: {
  employeeId: string;
  locationId: string;
  positionId?: string;
  date: string;
  weekStart: string;
  endDate?: string;
}, executor?: SqlExecutor) {
  const sql = executor ? {query: (text: string, values: unknown[]) => executor.query({text,values})} : applicationSql();
  const firstWeek = weekStartFor(date),
    lastWeek = weekStartFor(endDate ?? addDays(date, 1));
  const [employeeRaw, shiftsRaw, leaveRaw, inputs, factsRaw] = await Promise.all([
    sql.query(
      `SELECT e.active, e.role,
      ARRAY(SELECT ep.position_id FROM employee_positions ep JOIN positions p ON p.id=ep.position_id WHERE ep.employee_id=e.id AND p.active=true) AS position_ids, ss.target_weekly_hours, COALESCE(ss.maximum_weekly_hours, 40) AS maximum_weekly_hours, ss.operational_rule_profile,
      COALESCE(array_agg(elig.location_id) FILTER (WHERE elig.location_id IS NOT NULL), ARRAY[]::text[]) AS eligible_location_ids
      FROM employees e LEFT JOIN employee_location_eligibility elig ON elig.employee_id = e.id
      LEFT JOIN employee_scheduling_settings ss ON ss.employee_id = e.id WHERE e.id = $1
      GROUP BY e.id, e.active, e.role, ss.target_weekly_hours, ss.maximum_weekly_hours, ss.operational_rule_profile`,
      [employeeId],
    ),
    sql.query(
      `SELECT sh.id, sh.employee_id, s.location_id, sh.date, sh.start_time, sh.end_time, sh.is_designated_lead, sh.position_id, sh.assignment_origin, sh.generated_claims
      FROM shifts sh JOIN schedules s ON s.id = sh.schedule_id
      WHERE sh.employee_id = $1 AND s.status <> 'ARCHIVED'
      AND NOT EXISTS (SELECT 1 FROM shift_callouts c WHERE ${currentCalloutReleaseSql()})`,
      [employeeId],
    ),
    sql.query(
      `SELECT start_date, end_date, start_time, end_time, status FROM time_off_requests
      WHERE employee_id = $1 AND status = 'APPROVED' AND start_date <= $3 AND end_date >= $2`,
      [employeeId, date, endDate ?? addDays(date, 1)],
    ),
    readAvailabilityInputs(employeeId, firstWeek, lastWeek, executor),
    sql.query(`SELECT l.id,l.workspace_id,l.active,w.active AS workspace_active,w.time_zone,
      p.id AS position_id,p.workspace_id AS position_workspace_id,p.name AS position_name,p.active AS position_active,p.created_at::text,p.updated_at::text
      FROM locations l JOIN workspaces w ON w.id=l.workspace_id LEFT JOIN positions p ON p.id=$2 AND p.workspace_id=w.id WHERE l.id=$1`, [locationId,positionId ?? null]),
  ]);
  const employee = queryRows(employeeRaw)[0] as
    | Record<string, unknown>
    | undefined;
  const facts = queryRows(factsRaw)[0] as Record<string,unknown> | undefined;
  if (!employee || !facts) return null;
  const existingShifts = queryRows(shiftsRaw).map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id),
      employeeId: String(item.employee_id),
      locationId: String(item.location_id),
      date: dateValue(item.date),
      startTime: timeValue(item.start_time),
      endTime: timeValue(item.end_time),
      positionId: item.position_id ? String(item.position_id) : undefined,
      assignmentOrigin: normalizeAssignmentOrigin(item.assignment_origin),
      generatedClaims: item.generated_claims as GenerationClaims | null ?? null,
      isDesignatedLead: Boolean(item.is_designated_lead),
    };
  });
  return {
    workspace: {id:String(facts.workspace_id),active:Boolean(facts.workspace_active),timeZone:String(facts.time_zone)},
    location: {id:String(facts.id),workspaceId:String(facts.workspace_id),active:Boolean(facts.active)},
    position: facts.position_id ? {id:String(facts.position_id),workspaceId:String(facts.position_workspace_id),name:String(facts.position_name),active:Boolean(facts.position_active),createdAt:String(facts.created_at),updatedAt:String(facts.updated_at)} as Position : undefined,
    employee: {
      positionIds: (employee.position_ids as string[] | null) ?? [],
      active: Boolean(employee.active),
      role: employee.role as UserRole,
      eligibleLocationIds:
        (employee.eligible_location_ids as string[] | null) ?? [],
      targetWeeklyHours:
        employee.target_weekly_hours == null
          ? undefined
          : Number(employee.target_weekly_hours),
      maximumWeeklyHours: Number(employee.maximum_weekly_hours ?? 40),
    },
    ...(employee.operational_rule_profile != null ? {operationalProfile:resolveOperationalRuleProfile(employee.operational_rule_profile)} : {}),
    existingShifts,
    availability: inputs.normal,
    ...('managementRestrictions' in inputs?{managementRestrictions:inputs.managementRestrictions}:{}),
    weeklyAvailability: inputs.weeks,
    availabilityExceptions: inputs.exceptions,
    approvedTimeOff: queryRows(leaveRaw).map((row) => {
      const item = row as Record<string, unknown>;
      return {
        startDate: dateValue(item.start_date),
        endDate: dateValue(item.end_date),
        startTime: item.start_time ? timeValue(item.start_time) : undefined,
        endTime: item.end_time ? timeValue(item.end_time) : undefined,
        status: "APPROVED",
      };
    }),
    existingWeeklyMinutes: existingShifts.reduce(
      (sum, shift) => sum + minutesInWorkweek(shiftPeriod(shift), firstWeek),
      0,
    ),
  };
}

export type ShiftValidationContext = NonNullable<Awaited<ReturnType<typeof getShiftValidationContext>>>;

export async function ensureSchedule(input: {
  locationId: string; weekStart: string; createdBy: string; proof: SessionMutationProof;
}, executor: SqlExecutor = neonNotificationExecutor()) {
  await assertOperationalAccess(input.proof,{kind:'LOCATIONS',locationIds:[input.locationId]},executor);
  let scheduleId: string = randomUUID();
  await commitPublishedWeekChange({weekStarts:[input.weekStart],actorEmployeeId:input.createdBy,proof:input.proof,sourceType:'MANAGER_MUTATION',build: state => {
    const existing=state.schedules.find(s=>s.locationId===input.locationId && s.weekStart===input.weekStart);
    if(existing) {
      scheduleId=existing.id;
      return unchanged(state);
    }
    return {statements:[{text:'INSERT INTO schedules (id,location_id,week_start,created_by) VALUES ($1,$2,$3,$4)',values:[scheduleId,input.locationId,input.weekStart,input.createdBy]}],
      afterSchedules:[...state.schedules,{id:scheduleId,locationId:input.locationId,weekStart:input.weekStart,status:'DRAFT',updatedAt:''}],afterShifts:state.shifts};
  }},executor);
  await assertOperationalAccess(input.proof,{kind:'LOCATIONS',locationIds:[input.locationId]},executor);
  return scheduleId;
}

async function mutationWeek(id: string, kind: 'schedule' | 'shift', executor: SqlExecutor) {
  const [row]=await executor.query<{week_start:string;location_id:string;status:ScheduleStatus;assignment_origin?:AssignmentOrigin}>({text:kind==='schedule'
    ? 'SELECT week_start::text,location_id,status FROM schedules WHERE id=$1'
    : 'SELECT s.week_start::text,s.location_id,s.status,sh.assignment_origin FROM schedules s JOIN shifts sh ON sh.schedule_id=s.id WHERE sh.id=$1',values:[id]});
  return row;
}
function unchanged(state: GuardedWeekState) {
  return {statements:[],afterSchedules:state.schedules,afterShifts:state.shifts};
}

export async function insertShift(input: {
  scheduleId: string; employeeId: string; date: string; startTime: string;
  endTime: string; notes?: string; positionId?: string | null; isDesignatedLead?: boolean; actorEmployeeId: string; proof: SessionMutationProof;
}, executor: SqlExecutor = neonNotificationExecutor()) {
  const id=randomUUID();
  await assertOperationalAccess(input.proof,undefined,executor);
  const target=await mutationWeek(input.scheduleId,'schedule',executor);
  if(target)await assertOperationalAccess(input.proof,target.status!=='DRAFT'||target.assignment_origin==='GENERATED'?{kind:'COMPANY'}:{kind:'LOCATIONS',locationIds:[target.location_id]},executor);
  const week=target?.week_start;
  if(!week) throw new Error('Schedule no longer exists.');
  const result=await commitPublishedWeekChange({weekStarts:[week],actorEmployeeId:input.actorEmployeeId,proof:input.proof,sourceType:'MANAGER_MUTATION',sourceId:id,build: state => {
    const schedule=state.schedules.find(s=>s.id===input.scheduleId);
    if(!schedule) return unchanged(state);
    return {statements:[{text:`INSERT INTO shifts (id,schedule_id,employee_id,date,start_time,end_time,notes,is_designated_lead,position_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      values:[id,input.scheduleId,input.employeeId,input.date,input.startTime,input.endTime,input.notes ?? null,input.isDesignatedLead ?? false,input.positionId || null]}],afterSchedules:state.schedules,
      afterShifts:[...state.shifts,{sourceShiftId:id,scheduleId:input.scheduleId,weekStart:week,locationId:schedule.locationId,employeeId:input.employeeId,date:input.date,startTime:input.startTime,endTime:input.endTime,notes:input.notes,positionId:input.positionId || undefined,isDesignatedLead:input.isDesignatedLead ?? false,isCalloutApproved:false,hasExchangeHistory:false}],deferPublication:true};
  }},executor);
  if(!result.committed) throw new Error('Schedule no longer exists.');
  return id;
}

type ManualShiftInput = {
  employeeId: string; locationId: string; date: string; startTime: string; endTime: string;
  notes?: string; positionId?: string | null; isDesignatedLead?: boolean;
};
/** ids: optional caller-chosen shift ids, one per shift (the native app sends its operationId so a retried create
 * finds the shift it already made instead of making a second one). */
type ManualShiftSession = { weekStart: string; actorEmployeeId: string; proof: SessionMutationProof; ids?: readonly string[] };

/** The parent schedules, shifts and any held publication edits commit together.
 * The guarded writer validates the complete proposed ledger on every attempt. */
export async function insertManualShifts(input: ManualShiftSession, shifts: readonly ManualShiftInput[],
  executor: SqlExecutor = neonNotificationExecutor(),
  plan?: {finish:(assignmentIds:readonly string[])=>readonly SqlStatement[];review:ManualAssignmentReview}) {
  const { proof, actorEmployeeId, weekStart } = input;
  assertManagementProof(proof, actorEmployeeId);
  if (!shifts.length || shifts.some(shift => !isDateInWeek(shift.date, weekStart))) throw new Error("Invalid shift week.");
  const batch = shifts.length > 1;
  if (batch && proof.employee.role !== "OWNER") throw new OperationalAuthorizationError();
  await assertOperationalAccess(proof, batch ? { kind: "COMPANY" } : { kind: "LOCATIONS", locationIds: [shifts[0].locationId] }, executor);
  const ids = input.ids?.length === shifts.length ? [...input.ids] : shifts.map(() => randomUUID());
  const result = await commitPublishedWeekChange({ weekStarts: [weekStart], actorEmployeeId, proof,
    sourceType: "MANAGER_MUTATION", sourceId: ids[0], reviewManualAssignment:plan?.review, build: state => {
      const afterSchedules = [...state.schedules], afterShifts = [...state.shifts];
      const statements: SqlStatement[] = batch ? [managementSessionCheck(proof, actorEmployeeId, ["OWNER"])] : [];
      for (const [index, shift] of shifts.entries()) {
        let parent = afterSchedules.find(record => record.locationId === shift.locationId && record.weekStart === weekStart);
        if (batch && parent?.status === "ARCHIVED") {
          throw new ManualAssignmentConflictError("INVALID_SCHEDULING_INPUT", "One of these schedules is archived. Choose an active schedule.");
        }
        if (!parent) {
          parent = { id: randomUUID(), locationId: shift.locationId, weekStart, status: "DRAFT", updatedAt: "" };
          afterSchedules.push(parent);
          statements.push({ text: "INSERT INTO schedules(id,location_id,week_start,created_by) VALUES($1,$2,$3,$4)",
            values: [parent.id, shift.locationId, weekStart, actorEmployeeId] });
        }
        const id = ids[index];
        statements.push({ text: "INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time,notes,is_designated_lead,position_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
          values: [id, parent.id, shift.employeeId, shift.date, shift.startTime, shift.endTime, shift.notes ?? null, shift.isDesignatedLead ?? false, shift.positionId || null] });
        afterShifts.push({ sourceShiftId: id, scheduleId: parent.id, weekStart, locationId: shift.locationId, employeeId: shift.employeeId,
          date: shift.date, startTime: shift.startTime, endTime: shift.endTime, notes: shift.notes, positionId: shift.positionId || undefined,
          isDesignatedLead: shift.isDesignatedLead ?? false, isCalloutApproved: false, hasExchangeHistory: false });
      }
      if (plan) statements.push(...plan.finish(ids));
      return { statements, afterSchedules, afterShifts, deferPublication: true };
    } }, executor);
  if (!result.committed) throw new Error("Schedule no longer exists.");
  return ids;
}

export async function insertShiftAtLocation(input: ManualShiftSession & ManualShiftInput, executor: SqlExecutor = neonNotificationExecutor()) {
  const [id] = await insertManualShifts(input, [input], executor);
  return id;
}

/** Ensure the exact location/week and insert the reviewed replacement atomically. */
export async function createCoverageRepairShift(input: {
  review: string; employeeId: string; locationId: string; weekStart: string; date: string;
  startTime: string; endTime: string; positionId?: string | null; isDesignatedLead: boolean;
  publicationConsent?: boolean;
  actorEmployeeId: string; proof: SessionMutationProof;
}, executor: SqlExecutor = neonNotificationExecutor()) {
  assertManagementProof(input.proof, input.actorEmployeeId);
  const review = decodeCoverageRepairReview(input.review, input.proof);
  const locator = review.locator;
  let actualPeriod, reviewedPeriod;
  try { actualPeriod = shiftPeriod(input); reviewedPeriod = shiftPeriod(locator); }
  catch { throw new CoverageRepairConflictError(); }
  if (input.employeeId !== review.employeeId || input.locationId !== locator.locationId || input.weekStart !== locator.weekStart
    || input.date !== locator.date || actualPeriod.start !== reviewedPeriod.start || actualPeriod.end !== reviewedPeriod.end
    || (input.positionId || undefined) !== locator.positionId || input.isDesignatedLead !== (locator.reported.requiresLead || locator.target === 'LEAD')) throw new CoverageRepairConflictError();
  const id = randomUUID(), newScheduleId = randomUUID();
  const result = await commitPublishedWeekChange({ weekStarts: [locator.weekStart], actorEmployeeId: input.actorEmployeeId, proof: input.proof,
    sourceType: 'MANAGER_MUTATION', sourceId: id, coverageRepairReview: input.review, build: state => {
      const existing = state.schedules.find(s => s.locationId === locator.locationId && s.weekStart === locator.weekStart);
      if (existing?.status === 'ARCHIVED' || (existing?.status === 'PUBLISHED' && input.publicationConsent !== true)) throw new CoverageRepairConflictError();
      const scheduleId = existing?.id ?? newScheduleId;
      const afterSchedules = existing ? state.schedules : [...state.schedules, { id: scheduleId, locationId: locator.locationId, weekStart: locator.weekStart, status: 'DRAFT' as const, updatedAt: '' }];
      return { statements: [
        ...(!existing ? [{ text: 'INSERT INTO schedules (id,location_id,week_start,created_by) VALUES ($1,$2,$3,$4)', values: [scheduleId, locator.locationId, locator.weekStart, input.actorEmployeeId] }] : []),
        { text: 'INSERT INTO shifts (id,schedule_id,employee_id,date,start_time,end_time,is_designated_lead,position_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
          values: [id, scheduleId, review.employeeId, locator.date, locator.startTime, locator.endTime, input.isDesignatedLead, locator.positionId ?? null] },
      ], afterSchedules, afterShifts: [...state.shifts, { sourceShiftId: id, scheduleId, weekStart: locator.weekStart, locationId: locator.locationId,
        employeeId: review.employeeId, date: locator.date, startTime: locator.startTime, endTime: locator.endTime, positionId: locator.positionId,
        isDesignatedLead: input.isDesignatedLead, isCalloutApproved: false, hasExchangeHistory: false }] };
    } }, executor);
  if (!result.committed) throw new CoverageRepairConflictError();
  return { id, locator };
}

export type ManagementShift = ScheduleShiftRow & {
  reviewVersion: string;
  weekStart: string;
};

export async function getShiftForManagement(
  shiftId: string,
  executor?: SqlExecutor,
): Promise<ManagementShift | null> {
  const sql = executor ? {query:(text:string,values:unknown[])=>executor.query({text,values})} : applicationSql();
  const rows = queryRows(
    await sql.query(
      `SELECT
         sh.id,
         ${shiftReviewSql} AS review_version,
         sh.schedule_id,
         sh.employee_id,
         e.first_name || ' ' || e.last_name AS employee_name,
         s.location_id,
         s.week_start,
         sh.date,
         sh.start_time,
         sh.end_time,
         sh.notes,
         sh.position_id,
         sh.assignment_origin,
         sh.generated_claims,
         sh.is_designated_lead,
         EXISTS (
           SELECT 1
           FROM shift_callouts c
           WHERE ${currentCalloutReleaseSql()}
         ) AS approved_callout,
         s.status AS schedule_status
       FROM shifts sh
       JOIN schedules s ON s.id = sh.schedule_id
       JOIN employees e ON e.id = sh.employee_id
       WHERE sh.id = $1
       LIMIT 1`,
      [shiftId],
    ),
  );

  const item = rows[0] as Record<string, unknown> | undefined;
  if (!item) return null;

  return {
    reviewVersion: String(item.review_version),
    id: String(item.id),
    scheduleId: String(item.schedule_id),
    employeeId: String(item.employee_id),
    employeeName: String(item.employee_name),
    locationId: String(item.location_id),
    weekStart: dateValue(item.week_start),
    date: dateValue(item.date),
    startTime: timeValue(item.start_time),
    endTime: timeValue(item.end_time),
    positionId: item.position_id ? String(item.position_id) : undefined,
    assignmentOrigin: normalizeAssignmentOrigin(item.assignment_origin),
    generatedClaims: item.generated_claims as GenerationClaims | null ?? null,
    notes: item.notes ? String(item.notes) : undefined,
    isDesignatedLead: Boolean(item.is_designated_lead),
    isCalloutApproved: Boolean(item.approved_callout),
    scheduleStatus: item.schedule_status as ScheduleStatus,
  };
}

/**
 * A manual edit takes ownership from generation and clears generated claims.
 * Omitted positionId retains the current position; null/empty explicitly removes
 * it. The publication protocol validates the final assignment. In a published
 * week the edit is held (live row + history) until the Owner taps Publish
 * changes; nobody is notified by the edit itself.
 */
export async function updateShift(input: {
  shiftId: string; expectedReviewVersion?: string; employeeId: string; date: string; startTime: string;
  endTime: string; notes?: string; positionId?: string | null; isDesignatedLead?: boolean; actorEmployeeId: string; proof: SessionMutationProof; locationId?: string;
}, executor: SqlExecutor = neonNotificationExecutor()) {
  await assertOperationalAccess(input.proof,undefined,executor);
  const target=await mutationWeek(input.shiftId,'shift',executor);
  if(target)await assertOperationalAccess(input.proof,target.status!=='DRAFT'||target.assignment_origin==='GENERATED'?{kind:'COMPANY'}:{kind:'LOCATIONS',locationIds:[target.location_id]},executor);
  const version=requireShiftReview(input.expectedReviewVersion);
  const week=target?.week_start;
  if(!week) throw new ShiftReviewConflictError();
  if(input.locationId!==undefined&&input.locationId!==target.location_id){
    if(input.proof.employee.role!=='OWNER')throw new OperationalAuthorizationError();
    await assertOperationalAccess(input.proof,{kind:'COMPANY'},executor);
  }
  const result=await withShiftReviewConflict(()=>commitPublishedWeekChange({weekStarts:[week],actorEmployeeId:input.actorEmployeeId,proof:input.proof,sourceType:'MANAGER_MUTATION',sourceId:input.shiftId,build: state => {
    const existing=state.shifts.find(s=>s.sourceShiftId===input.shiftId);
    if(!existing) throw new ShiftReviewConflictError();
    const locationId=input.locationId??existing.locationId;
    const moved=locationId!==existing.locationId;
    if(moved&&target.status==='PUBLISHED'&&!state.revisions.some(revision=>revision.weekStart===week))throw new PublicationLocationMoveError();
    const destination=moved?state.schedules.find(schedule=>schedule.weekStart===week&&schedule.locationId===locationId):undefined;
    if(destination?.status==='ARCHIVED')throw new ManualAssignmentConflictError('LOCATION_INACTIVE',schedulingIssueMessage('LOCATION_INACTIVE'));
    const createDestination=moved&&!destination;
    const scheduleId=moved?destination?.id??randomUUID():existing.scheduleId;
    const positionId=input.positionId === undefined ? existing.positionId : input.positionId || undefined;
    return {statements:[...shiftReviewGuards(input.shiftId,version),
      ...(createDestination?[{text:'INSERT INTO schedules (id,location_id,week_start,created_by) VALUES ($1,$2,$3,$4)',values:[scheduleId,locationId,week,input.actorEmployeeId]}]:[]),
      {text:`UPDATE shifts SET assignment_origin='MANAGER',generated_claims=NULL,employee_id=$2,date=$3,start_time=$4,end_time=$5,notes=$6,is_designated_lead=$7,position_id=$8,schedule_id=$9,updated_at=clock_timestamp() WHERE id=$1`,
      values:[input.shiftId,input.employeeId,input.date,input.startTime,input.endTime,input.notes ?? null,input.isDesignatedLead ?? false,positionId || null,scheduleId]},
      ...(moved?[managementSessionCheck(input.proof,input.actorEmployeeId,['OWNER'])]:[])],
      afterSchedules:createDestination?[...state.schedules,{id:scheduleId,locationId,weekStart:week,status:'DRAFT',updatedAt:''}]:state.schedules,
      afterShifts:state.shifts.map(s=>s.sourceShiftId===input.shiftId?{...s,scheduleId,locationId,assignmentOrigin:'MANAGER',generatedClaims:null,positionId,employeeId:input.employeeId,date:input.date,startTime:input.startTime,endTime:input.endTime,notes:input.notes,isDesignatedLead:input.isDesignatedLead ?? false,isCalloutApproved:!moved && s.isCalloutApproved && s.employeeId===input.employeeId && s.date===input.date && s.startTime===input.startTime && s.endTime===input.endTime && (s.positionId||null)===(positionId||null) && s.isDesignatedLead===(input.isDesignatedLead??false)}:s),deferPublication:true};
  }},executor));
  return result.committed;
}

/**
 * Route generated draft removal through semantic exclusions so regeneration
 * respects manager intent. Ordinary removal preserves exchange-linked history;
 * a missing/protected target returns false rather than claiming a deletion.
 */
export async function deleteShift(shiftId: string, proof: SessionMutationProof, executor: SqlExecutor = neonNotificationExecutor(), expectedReviewVersion?: string) {
  const actorEmployeeId = proof?.employee?.id;
  assertManagementProof(proof, actorEmployeeId);
  await assertOperationalAccess(proof,undefined,executor);
  const [target]=await executor.query<{week_start:string;assignment_origin?:AssignmentOrigin;status?:ScheduleStatus;workspace_id:string;location_id:string}>({
    text:`SELECT s.week_start::text,sh.assignment_origin,s.status,l.workspace_id,s.location_id FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id JOIN locations l ON l.id=s.location_id WHERE sh.id=$1`,values:[shiftId]});
  if(target)await assertOperationalAccess(proof,target.status!=='DRAFT'||target.assignment_origin==='GENERATED'?{kind:'COMPANY'}:{kind:'LOCATIONS',locationIds:[target.location_id]},executor);
  const version=requireShiftReview(expectedReviewVersion);
  if(target?.assignment_origin==='GENERATED' && target.status==='DRAFT') {
    return (await deleteGeneratedDraftShift({expectedReviewVersion:version,shiftId,actorEmployeeId,proof,workspaceId:target.workspace_id,locationId:target.location_id,weekStart:target.week_start},executor)).status==='deleted';
  }
  const week=target?.week_start;
  if(!week) throw new ShiftReviewConflictError();
  const result=await withShiftReviewConflict(()=>commitPublishedWeekChange({weekStarts:[week],actorEmployeeId,proof,sourceType:'MANAGER_MUTATION',sourceId:shiftId,build: state => {
    const shift=state.shifts.find(s=>s.sourceShiftId===shiftId);
    if(!shift) throw new ShiftReviewConflictError();
    if(shift.hasExchangeHistory) return unchanged(state);
    if(shift.assignmentOrigin==='GENERATED' && state.schedules.some(s=>s.id===shift.scheduleId && s.status==='DRAFT')) throw new ShiftReviewConflictError();
    return {statements:[...shiftReviewGuards(shiftId,version),{text:`DELETE FROM shifts sh WHERE sh.id=$1 AND NOT EXISTS (SELECT 1 FROM shift_exchanges x WHERE x.source_shift_id=sh.id OR x.target_shift_id=sh.id)`,values:[shiftId]}],
      afterSchedules:state.schedules,afterShifts:state.shifts.filter(s=>s.sourceShiftId!==shiftId),deferPublication:true};
  }},executor));
  return result.committed;
}
