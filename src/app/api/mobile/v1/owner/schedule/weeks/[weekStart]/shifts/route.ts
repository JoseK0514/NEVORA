import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { isWeekStart, parseCreate } from '@/lib/native-api/owner-schedule';
import { createOwnerShift, sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ weekStart: string }> };

/** POST /owner/schedule/weeks/{monday}/shifts: {operationId, shift}. Adds a shift; in a published week it waits for Publish. */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { weekStart } = await params;
  const command = isWeekStart(weekStart) ? parseCreate(await readNativeJson(request, 4096), weekStart) : null;
  if (!command) return nativeFailure('invalid', 400);
  return sendReply(await createOwnerShift(proof, weekStart, command.operationId, command.shift));
});
