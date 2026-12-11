import { readEmployeeHours } from '@/lib/data/employee-hours.server';
import { submitEmployeeHoursCorrection } from '@/lib/data/employee-hours-write.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { correctionOutcome, projectCorrections } from '@/lib/native-api/hours';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /employee/hours/corrections: own time fixes, waiting and decided, plus the basis a new one is checked against. */
export const GET = (request: Request) => withNativeEmployee(request, false, async proof => {
  const read = projectCorrections(await readEmployeeHours(proof, undefined, 'corrections', 'list'));
  return read.state === 'ready' ? nativeJson({ apiVersion: NATIVE_API_VERSION, ...read }) : nativeFailure('unavailable', 503);
});

/**
 * POST /employee/hours/corrections { basis, command }: the web's correction request, unchanged (wrong punch, wrong break
 * or missed time). command.operationId is a v4 UUID the app makes once per request and reuses on every retry.
 */
export const POST = (request: Request) => withNativeEmployee(request, true, async proof => {
  const body = await readNativeJson(request, 4096);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return nativeFailure('invalid', 400);
  const { status, body: reply } = correctionOutcome(await submitEmployeeHoursCorrection(proof, body));
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...reply }, status);
});
