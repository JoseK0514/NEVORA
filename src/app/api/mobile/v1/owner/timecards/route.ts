import { nativeFailure, withNativeOwner } from '@/lib/native-api/http.server';
import { parseWeekStart } from '@/lib/native-api/owner-timecards';
import { readOwnerTimecards } from '@/lib/native-api/owner-timecards.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /owner/timecards?week=YYYY-MM-DD: one Monday–Sunday week of timecards, one row per person, with the web's issues
 * (which block approval) and information flags (missed punch, long shift, over hours). Omit week for this week.
 */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => {
  const week = parseWeekStart(new URL(request.url).searchParams.get('week'));
  if (week === undefined) return nativeFailure('invalid', 400);
  return sendReply(await readOwnerTimecards(proof, week));
});
