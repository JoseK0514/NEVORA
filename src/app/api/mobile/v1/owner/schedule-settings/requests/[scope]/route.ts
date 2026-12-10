import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';
import { saveOwnerRequestPolicy } from '@/lib/native-api/owner-schedule-settings.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ scope: string }> };

/** POST /owner/schedule-settings/requests/{swap|coverage}: {operationId, expectedRevision, mode, askMinutes,
 * finishMinutes}. Owner only. done 200 {revision}; changed 409; refused 422 NOTHING_CHOSEN; invalid 400. */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { scope } = await params;
  if (scope !== 'swap' && scope !== 'coverage') return nativeFailure('invalid', 400);
  return sendReply(await saveOwnerRequestPolicy(proof, scope, await readNativeJson(request, 1024)));
});
