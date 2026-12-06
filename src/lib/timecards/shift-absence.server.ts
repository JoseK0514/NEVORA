import 'server-only';
import {assertOperationalAccess, isOperationalAuthorizationError} from '../company-access/operational-scope.server';
import {isManagementAuthorizationError} from '../data/management-session';
import {neonNotificationExecutor} from '../data/sql-executor';
import {reportHandledServerError} from '../server-error';
import type {SqlExecutor} from '../notifications/types';
import type {SessionMutationProof} from '../shift-changes/types';
import type {AbsenceSelection} from './absence-check';
import {parseShiftAbsenceCommand, parseShiftAbsenceDetail, parseShiftAbsenceResult, type ShiftAbsenceDetail, type ShiftAbsenceResult} from './shift-absence';

export async function readShiftAbsence(proof: SessionMutationProof, input: AbsenceSelection,
  executor: SqlExecutor = neonNotificationExecutor()): Promise<ShiftAbsenceDetail | null> {
  if (proof.employee.role !== 'OWNER') return null;
  const {workspace} = await assertOperationalAccess(proof, {kind:'COMPANY'}, executor);
  const [row] = await executor.query<{detail: unknown}>({
    text: 'SELECT nevora_shift_absence_detail($1,$2,$3,$4,$5,$6,$7,$8) AS detail',
    values: [workspace.id, input.employeeId, input.assignmentId, input.locationId, input.startDate, input.endDate,
      proof.employee.id, proof.sessionTokenHash],
  });
  return row?.detail ? parseShiftAbsenceDetail(row.detail) : null;
}

export async function recordShiftAbsence(proof: SessionMutationProof, input: unknown,
  executor: SqlExecutor = neonNotificationExecutor()): Promise<ShiftAbsenceResult> {
  if (proof.employee.role !== 'OWNER') return {status: 'unavailable'};
  const cmd = parseShiftAbsenceCommand(input);
  try {
    const {workspace} = await assertOperationalAccess(proof, {kind:'COMPANY'}, executor);
    const {decision} = cmd;
    const [row] = await executor.query<{result: unknown}>({
      text: 'SELECT nevora_shift_absence_command($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) AS result',
      values: [cmd.operationId, workspace.id, cmd.employeeId, proof.employee.id, proof.sessionTokenHash,
        cmd.startDate, cmd.endDate, cmd.assignmentId, cmd.locationId, cmd.expectedRevision, cmd.expectedSourceHash,
        decision.action, JSON.stringify(decision.action === 'RECORD'
          ? {notice: decision.notice, noticeAt: decision.noticeAt, reason: decision.reason} : {}),
        decision.action === 'CONVERT' ? decision.leaveId : null],
    });
    return parseShiftAbsenceResult(row?.result, cmd.operationId);
  } catch (error) {
    if (isManagementAuthorizationError(error) || isOperationalAuthorizationError(error)) return {status: 'unavailable'};
    const message = error instanceof Error ? error.message : '';
    const refused = {
      CONFLICT: 'conflict', FINALIZED: 'finalized', CHECK_TIME: 'check_time',
      LEAVE_CHANGED: 'leave_changed', REPORT_WAITING: 'report_waiting', DENIED: 'unavailable',
    } as const;
    for (const key of Object.keys(refused) as (keyof typeof refused)[]) {
      if (message === 'nevora_shift_absence_'+key) return {status: refused[key]};
    }
    // Connection failures can occur after commit. The client keeps this operation ID and retries it.
    reportHandledServerError(error, '/api/timecards/shift-absence');
    return {status: 'unavailable'};
  }
}
