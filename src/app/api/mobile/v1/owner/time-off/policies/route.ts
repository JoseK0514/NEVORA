import { readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerPolicies, writeOwnerPolicy } from '@/lib/native-api/owner-policies.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/time-off/policies: each policy with its revision, full day, earn rate and carryover cap. */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => sendReply(await readOwnerPolicies(proof)));

/** POST /owner/time-off/policies {operationId, code, expectedRevision, label, enabled, fullDayMinutes}: the earn rate
 * and carryover cap stay as they are. done 200 {revision}; changed 409; refused 422; unknown 202 (same body again is
 * safe: the workforce service keeps a receipt per operation); invalid 400; not_found 404; unavailable 503. */
export const POST = (request: Request) => withNativeOwner(request, true, async proof =>
  sendReply(await writeOwnerPolicy(proof, await readNativeJson(request, 4096))));
