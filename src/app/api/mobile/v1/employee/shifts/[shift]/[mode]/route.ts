import { readEmployeeCreation } from '@/lib/data/employee-creation.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { projectCreation } from '@/lib/native-api/shift-changes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /employee/shifts/{shiftId}/callout or /swap: the shift as reviewed by the server, whether the action is allowed
 * now, and for a swap the shifts it could trade with. Cover offers stay off in the first release, as on the web. */
export const GET = (request: Request, context: { params: Promise<{ shift: string; mode: string }> }) => withNativeEmployee(request, false, async proof => {
  const { shift, mode } = await context.params;
  if (mode !== 'callout' && mode !== 'swap') return nativeFailure('not_found', 404);
  const read = projectCreation(await readEmployeeCreation(proof, undefined, mode, shift));
  return read.state === 'ready' ? nativeJson({ apiVersion: NATIVE_API_VERSION, ...read }) : nativeFailure('unavailable', 503);
});
