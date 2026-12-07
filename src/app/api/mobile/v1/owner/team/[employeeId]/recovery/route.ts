import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';
import { parseRecoveryRequest } from '@/lib/native-api/owner-sign-in-help';
import { issueOwnerRecovery } from '@/lib/native-api/owner-sign-in-help.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /owner/team/{id}/recovery {attestation}: a one-time reset code for someone who can't sign in, after the Owner
 * says how they confirmed it's them. Replies: done 200 {code, expiresAt}; refused 422 (self); unavailable 503. The app
 * shows the code as a link or QR to hand over in person; nothing is emailed or texted.
 */
export const POST = (request: Request, { params }: { params: Promise<{ employeeId: string }> }) => withNativeOwner(request, true, async proof => {
  const body = parseRecoveryRequest(await readNativeJson(request, 2048));
  if (!body) return nativeFailure('invalid', 400);
  return sendReply(await issueOwnerRecovery(proof, (await params).employeeId, body.attestation));
});
