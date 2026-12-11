import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { isWeekStart, parseCheck } from '@/lib/native-api/owner-schedule';
import { checkOwnerShift, sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ weekStart: string }> };

/** POST /owner/schedule/weeks/{monday}/shifts/check: {shift, shiftId?}. The web's conflicts for this shift; writes nothing. */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { weekStart } = await params;
  const check = isWeekStart(weekStart) ? parseCheck(await readNativeJson(request, 4096), weekStart) : null;
  if (!check) return nativeFailure('invalid', 400);
  return sendReply(await checkOwnerShift(proof, weekStart, check.shift, check.shiftId));
});
