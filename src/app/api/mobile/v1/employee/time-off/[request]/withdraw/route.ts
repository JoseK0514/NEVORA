import { mutateEmployeePlanning } from '@/lib/data/employee-planning-write.server';
import { NATIVE_API_VERSION, nativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { planningOutcome } from '@/lib/native-api/time-off';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /employee/time-off/{id}/withdraw {}: withdraw a waiting request. The service derives the operation identity
 * from the request id, so a repeated tap or retry replays the first outcome. */
export const POST = (request: Request, context: { params: Promise<{ request: string }> }) => withNativeEmployee(request, true, async proof => {
  const { request: requestId } = await context.params;
  const { status, body } = planningOutcome(await mutateEmployeePlanning(proof, { kind: 'withdraw', requestId, confirmed: true }));
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);
});
