import {assertOperationalAccess,operationalScopeStatements} from '../company-access/operational-scope.server';
import { createHash, randomUUID } from "node:crypto";
import type { SessionMutationProof } from "../shift-changes/types";
import type { SqlExecutor, SqlStatement } from "../notifications/types";
import {
  assertManagementProof,
} from "./management-session";
import { workspaceReadGuard } from "./workspaces";
import {
  neonNotificationExecutor,
  notificationStateSql,
  preparePublishedWeekChange,
  type GuardedWeekState,
  type GuardedShift,
} from "./notification-transactions";
import {
  generationSourceSql,
  generationMutationGuards,
  type GenerationSource,
} from "./generation-guards";
import { loadWorkspaceNotificationConfig } from "../notifications/config";
import { mapSchedulingSourceFacts } from "./scheduling-source-facts";
import { validateShift } from "../scheduling/validate-shift";
import { parseCopyCommand, type CopyCommand } from "../scheduling/copy-command";
export { parseCopyCommand, type CopyCommand } from "../scheduling/copy-command";
import { addDays } from "../date-utils";
import { shiftBoundaryInstants } from "../business-time";
import { stableExportJson } from "../payroll-export/json";
const digest = (v: unknown) =>
  createHash("sha256").update(stableExportJson(v)).digest("hex");
export type CopyOutcome = {
  sourceId: string;
  status: "COMMITTED" | "SKIPPED";
  reason: string | null;
  warnings: { code: string; message: string }[];
  shiftId: string | null;
  /** An existing destination assignment to inspect. No shift was inserted for this row. */
  existingShiftId?: string;
  locationId?: string;
  /** Optional for receipts persisted before this additive display projection. */
  employeeName?: string|null;date?: string;startTime?: string;endTime?: string;locationName?: string|null;
};
export type CopyReceipt = {
  operationId: string;
  command: CopyCommand;
  rows: CopyOutcome[];
  reason?: "TEMPLATE_UNAVAILABLE" | "SOURCE_CHANGED" | null;
};
type SourceRow = {
  id: string;
  locationId: string;
  employeeId: string | null;
  positionId: string | null;
  dayOffset: number;
  startTime: string;
  endTime: string;
  notes: string | null;
  isDesignatedLead: boolean;
};
type CopySource = { version: unknown; rows: SourceRow[] };
export function describeCopyRow(row:Pick<SourceRow,'employeeId'|'locationId'|'dayOffset'|'startTime'|'endTime'>,weekStart:string,source:Pick<GenerationSource,'employees'|'locations'>) {
  const employee=source.employees.find(e=>e.id===row.employeeId),location=source.locations.find(l=>l.id===row.locationId);
  return {locationId:row.locationId,employeeName:employee?[employee.first_name,employee.last_name].filter(Boolean).join(' ')||null:null,
    locationName:typeof location?.short_name==='string'?location.short_name:typeof location?.name==='string'?location.name:null,date:addDays(weekStart,row.dayOffset),startTime:row.startTime,endTime:row.endTime};
}
type Operation = {
  command_hash: string;
  command: CopyCommand;
  source: CopySource;
};
const templateSql = `jsonb_build_object('parent',(SELECT to_jsonb(t) FROM schedule_templates t WHERE id=$1 AND workspace_id=$2),'children',COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY id COLLATE "C") FROM schedule_template_shifts s WHERE template_id=$1 AND workspace_id=$2),'[]'::jsonb))`;
async function capture(
  command: CopyCommand,
  workspaceId: string,
  source: GenerationSource,
  executor: SqlExecutor,
): Promise<CopySource> {
  let rows: Record<string, unknown>[], version: unknown;
  if (command.kind === "TEMPLATE") {
    const [read] = await executor.query<{
      snapshot: {
        parent: Record<string, unknown> | null;
        children: Record<string, unknown>[];
      };
    }>({
      text: `SELECT ${templateSql} AS snapshot`,
      values: [command.templateId, workspaceId],
    });
    version = read.snapshot;
    rows = read.snapshot.children;
  } else {
    const schedules = source.schedules.filter(
      (s) => String(s.week_start) === addDays(command.weekStart, -7),
    );
    rows = source.shifts
      .filter((s) => schedules.some((sc) => sc.id === s.schedule_id))
      .sort((a, b) => String(a.id).localeCompare(String(b.id)))
      .map((s) => ({
        ...s,
        location_id: schedules.find((sc) => sc.id === s.schedule_id)!
          .location_id,
        day_offset: Math.round(
          (Date.parse(String(s.date)) -
            Date.parse(addDays(command.weekStart, -7))) /
            86400000,
        ),
      }));
    version = { schedules, rows };
  }
  return {
    version,
    rows: rows.map((s) => ({
      id: String(s.id),
      locationId: String(s.location_id),
      employeeId: s.employee_id ? String(s.employee_id) : null,
      positionId: s.position_id ? String(s.position_id) : null,
      dayOffset: Number(s.day_offset),
      startTime: String(s.start_time).slice(0, 5),
      endTime: String(s.end_time).slice(0, 5),
      notes: s.notes ? String(s.notes) : null,
      isDesignatedLead: Boolean(s.is_designated_lead),
    })),
  };
}
function templateGuards(
  command: CopyCommand,
  workspaceId: string,
  snapshot: CopySource,
): SqlStatement[] {
  return command.kind === "TEMPLATE"
    ? [
        {
          text: "LOCK TABLE schedule_templates IN SHARE ROW EXCLUSIVE MODE",
          values: [],
        },
        {
          text: "LOCK TABLE schedule_template_shifts IN SHARE ROW EXCLUSIVE MODE",
          values: [],
        },
        {
          text: `SELECT (CASE WHEN ${templateSql}=$3::jsonb THEN '1' ELSE 'copy_source_conflict' END)::integer`,
          values: [
            command.templateId,
            workspaceId,
            JSON.stringify(snapshot.version),
          ],
        },
      ]
    : [];
}
async function authorizedOperation(
  proof: SessionMutationProof,
  id: string,
  executor: SqlExecutor,
) {
  assertManagementProof(proof, proof.employee.id);
  const {workspace}=await assertOperationalAccess(proof,{kind:'COMPANY'},executor);
  const guards = [
    ...workspaceReadGuard(workspace),
    {
      text: "SELECT id FROM employees WHERE id=$1 FOR SHARE",
      values: [proof.employee.id],
    },
    ...operationalScopeStatements(proof,workspace,{kind:'COMPANY'}),
  ];
  const results = await executor.transaction([
    ...guards,
    {
      text: "SELECT o.command_hash,o.command,o.source,r.payload FROM schedule_copy_operations o LEFT JOIN schedule_copy_receipts r USING(workspace_id,actor_employee_id,operation_id) WHERE o.workspace_id=$1 AND o.actor_employee_id=$2 AND o.operation_id=$3::uuid",
      values: [workspace.id, proof.employee.id, id],
    },
    ...operationalScopeStatements(proof,workspace,{kind:'COMPANY'}),
  ]);
  return {
    workspace,
    operation: results[guards.length]?.[0] as
      | (Operation & { payload: CopyReceipt | null })
      | undefined,
  };
}
export async function readScheduleCopyCommand(
  proof: SessionMutationProof,
  id: string,
  executor: SqlExecutor = neonNotificationExecutor(),
): Promise<CopyCommand | null> {
  return (
    (await authorizedOperation(proof, id, executor)).operation?.command ?? null
  );
}
export async function readScheduleCopyReceipt(
  proof: SessionMutationProof,
  id: string,
  executor: SqlExecutor = neonNotificationExecutor(),
): Promise<CopyReceipt | null> {
  return (
    (await authorizedOperation(proof, id, executor)).operation?.payload ?? null
  );
}
/**
 * Decide each copied row against the destination week: the receipt outcome and, for rows that copy, the inserts.
 * Pure over the read state, so the native preview shows exactly what Copy last week would do at that moment.
 */
function planCopyRows(input: {
  rows: readonly SourceRow[]; weekStart: string; state: GuardedWeekState; source: GenerationSource;
  workspace: { id: string; timeZone: string }; actor: string; drift: boolean; unavailable: boolean;
}) {
  const { weekStart, state, source, workspace, actor, drift, unavailable } = input;
  const afterSchedules = [...state.schedules],
    afterShifts = [...state.shifts],
    writes: SqlStatement[] = [],
    outcomes: CopyOutcome[] = [];
  const facts = mapSchedulingSourceFacts(source, {
    workspaceId: workspace.id,
    startDate: weekStart,
    endDate: addDays(weekStart, 7),
    retainAdjacentCommitments: true,
  });
  const archivedSchedules = new Set(afterSchedules.filter(s => s.status === "ARCHIVED").map(s => s.id));
  for (const row of input.rows) {
    const outcome: CopyOutcome = {
      ...describeCopyRow(row,weekStart,source),
      sourceId: row.id,
      status: "SKIPPED",
      reason: null,
      warnings: [],
      shiftId: null,
    };
    outcomes.push(outcome);
    if (unavailable) {
      outcome.reason = "TEMPLATE_UNAVAILABLE";
      continue;
    }
    if (drift) {
      outcome.reason = "SOURCE_CHANGED";
      continue;
    }
    // generationMutationGuards rechecks this exact source after acquiring
    // the destination write locks. A concurrent archive rebuilds the receipt.
    if (afterSchedules.some(schedule => schedule.weekStart === weekStart &&
      schedule.locationId === row.locationId && schedule.status === "ARCHIVED")) {
      outcome.reason = "DESTINATION_ARCHIVED";
      continue;
    }
    if (!row.employeeId) {
      outcome.reason = "EMPLOYEE_UNAVAILABLE";
      continue;
    }
    const date = addDays(weekStart, row.dayOffset),
      employee = facts.employees.find((e) => e.id === row.employeeId),
      location = facts.locations.find((l) => l.id === row.locationId);
    if (!employee || !location) {
      outcome.reason = "ASSIGNMENT_UNAVAILABLE";
      continue;
    }
    try {
      shiftBoundaryInstants({ ...row, date }, workspace.timeZone);
    } catch {
      outcome.reason = "INVALID_LOCAL_TIME";
      continue;
    }
    const candidate = {
      ...row,
      employeeId: row.employeeId,
      positionId: row.positionId || undefined,
      date,
    };
    const existing = afterShifts.find(shift =>
      !archivedSchedules.has(shift.scheduleId) && !shift.isCalloutApproved && shift.employeeId === row.employeeId &&
      shift.locationId === row.locationId && shift.date === date &&
      shift.startTime === row.startTime && shift.endTime === row.endTime &&
      (shift.positionId ?? null) === row.positionId && (shift.notes || null) === row.notes &&
      shift.isDesignatedLead === row.isDesignatedLead
    );
    if (existing) {
      outcome.reason = "ALREADY_SCHEDULED";
      outcome.existingShiftId = existing.sourceShiftId;
      continue;
    }
    const validation = validateShift({
      candidate,
      workspace: facts.workspace,
      location,
      position: facts.positions.find((p) => p.id === row.positionId),
      employee,
      existingShifts: [
        ...facts.ledger,
        ...afterShifts
          .filter(
            (s) =>
              !state.shifts.some(
                (old) => old.sourceShiftId === s.sourceShiftId,
              ),
          )
          .map((s) => ({ ...s, id: s.sourceShiftId, positionId: s.positionId || undefined })),
      ],
      availability: employee.availability,
      managementRestrictions: employee.managementRestrictions,
      weeklyAvailability: employee.weeklyAvailability,
      availabilityExceptions: employee.availabilityExceptions,
      approvedTimeOff: employee.approvedTimeOff,
      operationalProfile: employee.operationalProfile,
      mode: "MANAGER_SCHEDULE",
      policy: facts.policy,
    });
    outcome.warnings = validation.issues
      .filter((i) => i.severity === "warning")
      .map((i) => ({ code: i.code, message: i.message }));
    if (validation.blockers.length) {
      const blocker = validation.blockers[0];
      outcome.reason = blocker.code;
      if (blocker.code === "SHIFT_OVERLAP" && typeof blocker.details?.shiftId === "string" && blocker.details.shiftId) {
        outcome.existingShiftId = blocker.details.shiftId;
      }
      continue;
    }
    let schedule = afterSchedules.find(
      (s) =>
        s.weekStart === weekStart &&
        s.locationId === row.locationId,
    );
    if (!schedule) {
      schedule = {
        id: randomUUID(),
        locationId: row.locationId,
        weekStart: weekStart,
        status: "DRAFT",
        updatedAt: "",
      };
      afterSchedules.push(schedule);
      writes.push({
        text: "INSERT INTO schedules(id,location_id,week_start,created_by) VALUES($1,$2,$3,$4)",
        values: [schedule.id, row.locationId, weekStart, actor],
      });
    }
    const shift: GuardedShift = {
      sourceShiftId: randomUUID(),
      scheduleId: schedule.id,
      weekStart: weekStart,
      locationId: row.locationId,
      employeeId: row.employeeId,
      date,
      startTime: row.startTime,
      endTime: row.endTime,
      positionId: row.positionId || undefined,
      notes: row.notes || undefined,
      isDesignatedLead: row.isDesignatedLead,
      isCalloutApproved: false,
      hasExchangeHistory: false,
    };
    afterShifts.push(shift);
    writes.push({
      text: "INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time,position_id,notes,is_designated_lead) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      values: [
        shift.sourceShiftId,
        schedule.id,
        row.employeeId,
        date,
        row.startTime,
        row.endTime,
        row.positionId,
        row.notes,
        row.isDesignatedLead,
      ],
    });
    Object.assign(outcome, {
      status: "COMMITTED",
      reason: null,
      shiftId: shift.sourceShiftId,
    });
  }
  return { afterSchedules, afterShifts, writes, outcomes };
}

/**
 * What Copy last week would do now, without writing anything: the same capture and row rules as executeScheduleCopy.
 * The real copy re-reads and re-checks everything, so this is a preview, not a promise.
 */
export async function previewScheduleCopy(
  proof: SessionMutationProof,
  weekStart: string,
  executor: SqlExecutor = neonNotificationExecutor(),
): Promise<CopyOutcome[]> {
  assertManagementProof(proof, proof.employee.id);
  const command = parseCopyCommand({ operationId: randomUUID(), kind: "PREVIOUS_WEEK", weekStart });
  const { workspace } = await assertOperationalAccess(proof, { kind: "COMPANY" }, executor);
  const [read] = await executor.query<{ state: GuardedWeekState; source: GenerationSource }>({
    text: `SELECT ${notificationStateSql} AS state,${generationSourceSql} AS source`,
    values: [[addDays(weekStart, -7), weekStart]],
  });
  const current = await capture(command, workspace.id, read.source, executor);
  return planCopyRows({
    rows: current.rows, weekStart, state: read.state, source: read.source,
    workspace, actor: proof.employee.id, drift: false, unavailable: false,
  }).outcomes;
}

/**
 * Capture a durable source under the actor's operation ID, then append each valid
 * copied row to the destination ledger with a per-row receipt. Source drift after
 * capture is recorded as skipped work rather than silently copying a new source.
 * Existing destination assignments are retained and participate in validation.
 * Reuse the original command to recover uncertain results; a changed command with
 * the same operation ID conflicts, and only an authorized stored receipt proves success.
 */
export async function executeScheduleCopy(
  proof: SessionMutationProof,
  input: unknown,
  executor: SqlExecutor = neonNotificationExecutor(),
): Promise<CopyReceipt> {
  const command = parseCopyCommand(input),
    commandHash = digest(command),
    actor = proof.employee.id;
  let { workspace, operation } = await authorizedOperation(
    proof,
    command.operationId,
    executor,
  );
  if (operation && operation.command_hash !== commandHash)
    throw Error("COPY_COMMAND_CONFLICT");
  if (operation?.payload) return operation.payload;
  const weeks = [
    ...new Set([
      command.weekStart,
      ...(command.kind === "PREVIOUS_WEEK"
        ? [addDays(command.weekStart, -7)]
        : []),
    ]),
  ].sort();
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const config = await loadWorkspaceNotificationConfig(
        process.env,
        executor,
      );
      const [read] = await executor.query<{
        state: GuardedWeekState;
        source: GenerationSource;
        observed: string;
      }>({
        text: `SELECT ${notificationStateSql} AS state,${generationSourceSql} AS source,clock_timestamp()::text AS observed`,
        values: [weeks],
      });
      const current = await capture(
        command,
        workspace.id,
        read.source,
        executor,
      );
      const common = [
        ...generationMutationGuards(read.source, weeks),
        ...workspaceReadGuard(workspace),
        ...templateGuards(command, workspace.id, current),
        ...operationalScopeStatements(proof,workspace,{kind:'COMPANY'}),
      ];
      if (!operation) {
        await executor.transaction([
          ...common,
          {
            text: "INSERT INTO schedule_copy_operations(workspace_id,actor_employee_id,operation_id,command_hash,command,source) VALUES($1,$2,$3::uuid,$4,$5::jsonb,$6::jsonb)",
            values: [
              workspace.id,
              actor,
              command.operationId,
              commandHash,
              JSON.stringify(command),
              JSON.stringify(current),
            ],
          },
          ...operationalScopeStatements(proof,workspace,{kind:'COMPANY'}),
        ]);
        operation = {
          command_hash: commandHash,
          command,
          source: current,
          payload: null,
        };
        // Re-read after durable command capture. Later source drift is an original outcome.
        continue;
      }
      const drift = digest(operation.source) !== digest(current),
        unavailable = command.kind === "TEMPLATE" &&
          !(operation.source.version as { parent?: { active: boolean } }).parent?.active;
      const { afterSchedules, afterShifts, writes, outcomes } = planCopyRows({
        rows: operation.source.rows, weekStart: command.weekStart, state: read.state, source: read.source,
        workspace, actor, drift, unavailable,
      });
      const receipt: CopyReceipt = {
        operationId: command.operationId,
        command,
        rows: outcomes,
        reason: unavailable ? "TEMPLATE_UNAVAILABLE" : drift ? "SOURCE_CHANGED" : null,
      };
      writes.push({
        text: "INSERT INTO schedule_copy_receipts(workspace_id,actor_employee_id,operation_id,payload) VALUES($1,$2,$3::uuid,$4::jsonb)",
        values: [
          workspace.id,
          actor,
          command.operationId,
          JSON.stringify(receipt),
        ],
      });
      outcomes.forEach((r, i) =>
        writes.push({
          text: "INSERT INTO schedule_copy_row_receipts(workspace_id,actor_employee_id,operation_id,row_number,source_id,status,reason,warnings,inserted_shift_id) VALUES($1,$2,$3::uuid,$4,$5,$6,$7,$8::jsonb,$9)",
          values: [
            workspace.id,
            actor,
            command.operationId,
            i,
            r.sourceId,
            r.status,
            r.reason,
            JSON.stringify(r.warnings),
            r.shiftId,
          ],
        }),
      );
      const plan = preparePublishedWeekChange({
        weekStarts: weeks,
        revisionWeekStarts: [command.weekStart],
        actorEmployeeId: actor,
        sourceId: command.operationId,
        sourceType: "MANAGER_MUTATION",
        proof,
        state: read.state,
        config,
        schedulingSource: read.source,
        observedAt: read.observed,
        // Copying into an already published week is held like any manual edit.
        batch: { statements: writes, afterSchedules, afterShifts, deferPublication: true, pendingEditKind: "COPY" },
      });
      await executor.transaction([
        ...common,
        ...plan.guards,
        ...plan.statements,
        ...operationalScopeStatements(proof,workspace,{kind:'COMPANY'}),
      ]);
      return receipt;
    } catch (error) {
      // Includes ambiguous post-commit transport errors and duplicate transactions:
      // only a freshly authorized persisted receipt establishes success.
      const recovered = await authorizedOperation(
        proof,
        command.operationId,
        executor,
      );
      workspace = recovered.workspace;
      operation = recovered.operation;
      if (operation && operation.command_hash !== commandHash)
        throw Error("COPY_COMMAND_CONFLICT");
      if (operation?.payload) return operation.payload;
      const code = (error as { code?: string })?.code;
      if (
        attempt === 3 ||
        !(
          ["23505", "40001", "40P01"].includes(code ?? "") ||
          (code === "22P02" &&
            /source_conflict|version_conflict/.test(String(error)))
        )
      )
        throw error;
    }
  }
  throw Error("Copy pending; retry the original operation.");
}
