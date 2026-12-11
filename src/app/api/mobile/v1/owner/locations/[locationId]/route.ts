import { nativeFailure, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { editOwnerLocation } from '@/lib/native-api/owner-locations.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ locationId: string }> };
const ID = /^[A-Za-z0-9_.:-]{1,80}$/;

/** POST /owner/locations/{locationId}: {operationId, expectedVersion, name, shortName, address, active}. Edits,
 * closes or reopens a location. done 200; changed 409; refused 422 LOCATION_RETIREMENT_BLOCKED {blockers};
 * not_found 404; invalid 400. */
export const POST = (request: Request, { params }: Params) => withNativeOwner(request, true, async proof => {
  const { locationId } = await params;
  if (!ID.test(locationId)) return nativeFailure('invalid', 400);
  return sendReply(await editOwnerLocation(proof, locationId, await readNativeJson(request, 2048)));
});
