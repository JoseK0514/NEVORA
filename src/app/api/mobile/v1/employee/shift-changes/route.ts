import { executeShiftChange } from '@/lib/data/shift-changes';
import { readEmployeeExchange } from '@/lib/data/employee-exchange.server';
import { readEmployeeRequests } from '@/lib/data/employee-requests.server';
import { isShiftChangeCommand } from '@/lib/shift-changes/command-parser';
import { moduleEnabled } from '@/lib/workspace-presentation/current.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { NATIVE_SHIFT_CHANGE_KINDS, projectShiftChanges, shiftChangeOutcome } from '@/lib/native-api/shift-changes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /employee/shift-changes: swaps waiting on me, my recent shift changes, and offered shifts I can pick up. */
export const GET = (request: Request) => withNativeEmployee(request, false, async proof => {
  const [exchange, requests] = await Promise.all([readEmployeeExchange(proof), readEmployeeRequests(proof)]);
  const read = projectShiftChanges(exchange, requests);
  return read.state === 'ready' ? nativeJson({ apiVersion: NATIVE_API_VERSION, ...read }) : nativeFailure('unavailable', 503);
});

/**
 * POST /employee/shift-changes {kind, operationId, ...}: the web's shift change command, unchanged. The same boundary as
 * the web form: Employee kinds only, and a new request only while the marketplace module is on. operationId is made once
 * per tap; the service replays the first result for a repeated operation.
 */
export const POST = (request: Request) => withNativeEmployee(request, true, async proof => {
  const command = await readNativeJson(request, 16384);
  if (!isShiftChangeCommand(command) || !NATIVE_SHIFT_CHANGE_KINDS.includes(command.kind)) return nativeFailure('invalid', 400);
  if (!('requestId' in command) && !(await moduleEnabled('marketplace'))) {
    return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'refused', reason: 'disabled' }, 422);
  }
  const { status, body } = shiftChangeOutcome(await executeShiftChange(proof, command));
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);
});
