import { readEmployeeHours } from '@/lib/data/employee-hours.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { projectHoursNow } from '@/lib/native-api/hours';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /employee/hours: the shift running now and today's recorded time (the web's records read). */
export const GET = (request: Request) => withNativeEmployee(request, false, async proof => {
  const read = projectHoursNow(await readEmployeeHours(proof, undefined, 'records', 'overview'));
  return read.state === 'ready' ? nativeJson({ apiVersion: NATIVE_API_VERSION, ...read }) : nativeFailure('unavailable', 503);
});
