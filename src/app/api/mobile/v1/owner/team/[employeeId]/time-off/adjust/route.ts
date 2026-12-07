import { readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { adjustOwnerTimeOffBalance } from '@/lib/native-api/owner-availability.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /owner/team/{id}/time-off/adjust {operationId, policyCode, expectedPolicyRevision, effectiveDate, minutes, note}:
 * adds or removes time from one balance. Replies: done 200 {id, minutes, balanceMinutes}; changed 409; invalid 400;
 * unknown 202 (resend the same operation). */
export const POST = (request: Request, { params }: { params: Promise<{ employeeId: string }> }) => withNativeOwner(request, true, async proof =>
  sendReply(await adjustOwnerTimeOffBalance(proof, (await params).employeeId, await readNativeJson(request, 2048))));
