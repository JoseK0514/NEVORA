import { TimeOffSubmissionConflict } from '@/lib/data/requests';
import { getWorkspace } from '@/lib/data/workspaces';
import { parsePlanningCommand } from '@/lib/employee-planning';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { projectTimeOffRows } from '@/lib/native-api/time-off';
import { readOwnManagedLeave, submitManagedLeave } from '@/lib/workforce/leave.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const respond = (body: object, status = 200) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);

export const GET = (request: Request) => withNativeOwner(request, false, async proof => {
  try {
    const [workspace, rows] = await Promise.all([getWorkspace(), readOwnManagedLeave(proof)]);
    return respond(projectTimeOffRows(rows.map(row => ({
      id: row.id, status: row.status, startDate: row.startDate, endDate: row.endDate,
      startTime: row.startTime ?? null, endTime: row.endTime ?? null, note: row.reason ?? null, createdAt: row.createdAt,
      reviewedAt: row.reviewedAt ?? null, reviewer: row.reviewerName ?? null, declineNote: row.declineNote,
      ptoPolicyId: row.ptoPolicyId, ptoPolicyLabel: row.ptoPolicyLabel, ptoMinutes: row.ptoMinutes,
      cancelledAt: row.cancelledAt, cancelledByName: row.cancelledByName, withdrawnByEmployee: row.withdrawnByEmployee,
      ownChange: row.ownChange,
    })), workspace.timeZone, true, false));
  } catch (error) {
    if (error instanceof Error && error.message.includes('"planning_module_disabled"')) {
      const { timeZone } = await getWorkspace();
      return respond(projectTimeOffRows([], timeZone, false));
    }
    throw error;
  }
});

export const POST = (request: Request) => withNativeOwner(request, true, async proof => {
  const command = parsePlanningCommand(await readNativeJson(request, 4096));
  if (command?.kind !== 'request') return nativeFailure('invalid', 400);
  try {
    const result = await submitManagedLeave(proof, command);
    if (result.state === 'invalid') return nativeFailure('invalid', 400);
    if (result.state === 'saved' && 'ownChange' in result && result.ownChange) {
      return respond({ state: 'done', id: result.requestId, outcome: 'approved', ownChange: true });
    }
    return respond({ state: 'changed', reason: 'conflict' }, 409);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    if (error instanceof TimeOffSubmissionConflict) return respond({ state: 'changed', reason: 'conflict' }, 409);
    const refusal = {
      pto_overlapping_approval: 'pto_overlap',
      pto_insufficient_balance: 'pto_balance',
      pto_policy_changed: 'pto_policy',
      pto_request_minutes_changed: 'invalid_interval',
    }[error.message];
    if (refusal) return respond({ state: 'refused', reason: refusal }, 422);
    if (error.message.includes('"planning_module_disabled"')) return nativeFailure('denied', 403);
    if ('code' in error && /^(ECONN|ETIMEDOUT|UND_ERR|FETCH|57014)/.test(String(error.code))) {
      return respond({ state: 'unknown' }, 202);
    }
    throw error;
  }
});
