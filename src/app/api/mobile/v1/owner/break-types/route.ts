import { readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerBreakTypes, writeOwnerBreakType } from '@/lib/native-api/owner-policies.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/break-types: the break types Clocker offers, on ones first. Breaks module off: 404 unsupported. */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => sendReply(await readOwnerBreakTypes(proof)));

/** POST /owner/break-types {operationId, id, expectedVersion, name, category, targetMinutes, active}: add (id null,
 * version 0) or edit at the current version. done 200 {breakType}; changed 409; refused 422 duplicate_name;
 * unknown 202 (send the same body again); invalid 400; denied 403; unavailable 503. */
export const POST = (request: Request) => withNativeOwner(request, true, async proof =>
  sendReply(await writeOwnerBreakType(proof, await readNativeJson(request, 4096))));
