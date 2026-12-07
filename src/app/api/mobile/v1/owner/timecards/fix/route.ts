import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { parseTimeFix } from '@/lib/native-api/owner-timecards';
import { fixOwnerTime } from '@/lib/native-api/owner-timecards.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /owner/timecards/fix {employeeId, operationId, kind, timeEntryId | breakEntryId | locationId, proposedStartAt,
 * proposedEndAt, reason}: "Fix time" for someone else. Replies: done 200 {requestId, revision, waitsForReview: true};
 * refused 422 (self_review, stale_source, overlap, live_state, finalized_period, invalid_interval); changed 409;
 * unknown 202 (resend the same operationId).
 */
export const POST = (request: Request) => withNativeOwner(request, true, async proof => {
  const fix = parseTimeFix(await readNativeJson(request, 4096));
  if (!fix) return nativeFailure('invalid', 400);
  return sendReply(await fixOwnerTime(proof, fix));
});
