import { readEmployeePlanning } from '@/lib/data/employee-planning.server';
import { mutateEmployeePlanning } from '@/lib/data/employee-planning-write.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { planningOutcome, projectTimeOff } from '@/lib/native-api/time-off';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /employee/time-off: every own request in one read, already split into waiting and decided. */
export const GET = (request: Request) => withNativeEmployee(request, false, async proof => {
  const read = projectTimeOff(await readEmployeePlanning(proof, undefined, 'timeoff', 'list'));
  return read.state === 'ready' ? nativeJson({ apiVersion: NATIVE_API_VERSION, ...read }) : nativeFailure('unavailable', 503);
});

/**
 * POST /employee/time-off { requestId, startDate, endDate, startTime, endTime, note[, ptoPolicyId] }: the web's planning
 * request command, unchanged. requestId is a v4 UUID the app makes once per request and reuses on retry; the service
 * accepts an identical resend and answers conflict to a different payload under the same id.
 */
export const POST = (request: Request) => withNativeEmployee(request, true, async proof => {
  const body = await readNativeJson(request, 4096);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return nativeFailure('invalid', 400);
  const { status, body: reply } = planningOutcome(await mutateEmployeePlanning(proof, { ...(body as Record<string, unknown>), kind: 'request' }));
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...reply }, status);
});
