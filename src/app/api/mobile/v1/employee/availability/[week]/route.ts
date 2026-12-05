import { readEmployeePlanning } from '@/lib/data/employee-planning.server';
import { mutateEmployeePlanning } from '@/lib/data/employee-planning-write.server';
import { planningWeek } from '@/lib/employee-planning';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { availabilityCommand, projectAvailability } from '@/lib/native-api/hours';
import { planningOutcome } from '@/lib/native-api/time-off';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const selection = async (context: { params: Promise<{ week: string }> }) => {
  const { week } = await context.params;
  return week === 'normal' || planningWeek(week) ? week : null;
};

/** GET /employee/availability/{normal|monday}: usual weekly hours, or one week with its deadline and lock. */
export const GET = (request: Request, context: { params: Promise<{ week: string }> }) => withNativeEmployee(request, false, async proof => {
  const week = await selection(context);
  if (!week) return nativeFailure('invalid', 400);
  const read = projectAvailability(await readEmployeePlanning(proof, undefined, 'availability', week));
  return read.state === 'ready' ? nativeJson({ apiVersion: NATIVE_API_VERSION, ...read }) : nativeFailure('unavailable', 503);
});

/**
 * POST /employee/availability/{normal|monday} { basis, windows, confirmEmpty }: the web's availability command. The
 * server keeps the deadline, the lock and the basis check; a stale basis answers changed.
 */
export const POST = (request: Request, context: { params: Promise<{ week: string }> }) => withNativeEmployee(request, true, async proof => {
  const week = await selection(context);
  if (!week) return nativeFailure('invalid', 400);
  const body = await readNativeJson(request, 16384);
  const seen = projectAvailability(await readEmployeePlanning(proof, undefined, 'availability', week));
  const command = availabilityCommand(week, body, seen);
  if (!command) return nativeFailure('invalid', 400);
  const { status, body: reply } = planningOutcome(await mutateEmployeePlanning(proof, command));
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...reply }, status);
});
