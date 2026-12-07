import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { parseCoverOffer } from '@/lib/native-api/owner-cover';
import { offerOwnerCover } from '@/lib/native-api/owner-cover.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ calloutId: string }> };

/**
 * POST /owner/cover/{calloutId}/offer {operationId, employeeIds}: send "Coverage available" to the chosen people who can
 * still take the shift and weren't asked in the last 15 minutes. Replies: done 200 {offered, skipped: [{employeeId,
 * reason}]}, refused 422 (not_open, taken, closed, not_eligible, recently_offered),
 * changed 409 (the cover changed; reload), unknown 202 (retry with the same operationId).
 */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { calloutId } = await params;
  const offer = parseCoverOffer(await readNativeJson(request, 4096));
  if (!offer) return nativeFailure('invalid', 400);
  return sendReply(await offerOwnerCover(proof, calloutId, offer.operationId, offer.employeeIds));
});
