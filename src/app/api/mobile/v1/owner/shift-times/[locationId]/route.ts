import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';
import { saveOwnerShiftTime } from '@/lib/native-api/owner-shift-times.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ locationId: string }> };
const ID = /^[A-Za-z0-9_.:-]{1,80}$/;

/** POST /owner/shift-times/{locationId}: {operationId, expectedVersion, previous, startTime, endTime, people, days}.
 * Adds, edits or removes one shift time. done 200; changed 409; refused 422 (duplicate, LOCATION_INACTIVE); invalid 400. */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { locationId } = await params;
  if (!ID.test(locationId)) return nativeFailure('invalid', 400);
  return sendReply(await saveOwnerShiftTime(proof, locationId, await readNativeJson(request, 2048)));
});
