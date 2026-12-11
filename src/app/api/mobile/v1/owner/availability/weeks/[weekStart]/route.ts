import { nativeFailure, withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerAvailability } from '@/lib/native-api/owner-availability.server';
import { parseWeekStart } from '@/lib/native-api/owner-timecards';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/availability/weeks/{monday}: team availability for the week starting that Monday. */
export const GET = (request: Request, { params }: { params: Promise<{ weekStart: string }> }) => withNativeOwner(request, false, async proof => {
  const week = parseWeekStart((await params).weekStart);
  if (!week) return nativeFailure('invalid', 400);
  return sendReply(await readOwnerAvailability(proof, week));
});
