import { readShiftCoworkers } from '@/lib/data/employee-shift-coworkers.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeEmployee } from '@/lib/native-api/http.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /employee/shifts/{shiftId}/coworkers: who else works at the same place during one of the person's own published
 * shifts, as "Ana C." with their times and position. A shift that isn't the person's reads as not_found. */
export const GET = (request: Request, context: { params: Promise<{ shift: string }> }) => withNativeEmployee(request, false, async proof => {
  const { shift } = await context.params;
  const read = await readShiftCoworkers(proof, shift);
  if (read.state !== 'ready') return read.state === 'not_found' ? nativeFailure('not_found', 404) : nativeFailure('unavailable', 503);
  return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'ready', coworkers: read.coworkers, more: read.more });
});
