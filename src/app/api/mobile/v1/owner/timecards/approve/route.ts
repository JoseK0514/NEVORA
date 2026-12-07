import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { parseTimecardApproval } from '@/lib/native-api/owner-timecards';
import { approveOwnerTimecard } from '@/lib/native-api/owner-timecards.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /owner/timecards/approve {operationId, employeeId, weekStart, expectedRevision, expectedSourceHash}: approve one
 * person's week. Replies: done 200 {revision}; refused 422 with the web's reason (self_review, unresolved_time,
 * missing_shift_disposition, approval_required, period_state, overlapping_period, payroll_approved); changed 409 (the
 * card changed; reload); unknown 202 (resend the same operationId). "Approve all clean" is one call per person, in turn.
 */
export const POST = (request: Request) => withNativeOwner(request, true, async proof => {
  const approval = parseTimecardApproval(await readNativeJson(request, 2048));
  if (!approval) return nativeFailure('invalid', 400);
  return sendReply(await approveOwnerTimecard(proof, approval));
});
