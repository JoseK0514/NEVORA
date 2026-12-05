import { readEmployeeHours } from '@/lib/data/employee-hours.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { hoursWeek, projectHoursWeek } from '@/lib/native-api/hours';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /employee/hours/weeks/{monday}: one Monday-to-Sunday timecard, read the same way as the web's Past timecards. */
export const GET = (request: Request, context: { params: Promise<{ week: string }> }) => withNativeEmployee(request, false, async proof => {
  const week = hoursWeek((await context.params).week);
  if (!week) return nativeFailure('invalid', 400);
  const read = projectHoursWeek(await readEmployeeHours(proof, undefined, 'cards', `${week.start}_${week.end}`), week.start, week.end);
  return read.state === 'ready' ? nativeJson({ apiVersion: NATIVE_API_VERSION, ...read }) : nativeFailure('unavailable', 503);
});
