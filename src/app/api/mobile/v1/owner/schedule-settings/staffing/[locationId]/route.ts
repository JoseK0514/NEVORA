import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';
import { saveOwnerStaffing } from '@/lib/native-api/owner-schedule-settings.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ locationId: string }> };
const ID = /^[A-Za-z0-9_.:-]{1,80}$/;

/** POST /owner/schedule-settings/staffing/{locationId}: {operationId, expectedVersion, people, lead}. done 200;
 * changed 409; refused 422 LOCATION_INACTIVE; invalid 400. */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { locationId } = await params;
  if (!ID.test(locationId)) return nativeFailure('invalid', 400);
  return sendReply(await saveOwnerStaffing(proof, locationId, await readNativeJson(request, 1024)));
});
