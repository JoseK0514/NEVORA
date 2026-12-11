import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';
import { parseClockerPin } from '@/lib/native-api/owner-sign-in-help';
import { readOwnerClockerPin, setOwnerClockerPin } from '@/lib/native-api/owner-sign-in-help.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ employeeId: string }> };

/** GET /owner/team/{id}/clocker-pin: {configured, version}. Never the PIN. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof =>
  sendReply(await readOwnerClockerPin(proof, (await params).employeeId)));

/**
 * POST /owner/team/{id}/clocker-pin {pin, expectedVersion, operationId}: set or replace the person's Clocker PIN.
 * Replies: done 200 {version}; refused 422 (too_easy, pin_taken); changed 409 (someone changed it; reload); unknown 202
 * (resend the same operationId). Existing Clocker sign-ins for that person end.
 */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const command = parseClockerPin(await readNativeJson(request, 1024));
  if (command === 'too_easy') return sendReply({ status: 422, body: { state: 'refused', reason: 'too_easy' } });
  if (!command) return nativeFailure('invalid', 400);
  return sendReply(await setOwnerClockerPin(proof, (await params).employeeId, command));
});
