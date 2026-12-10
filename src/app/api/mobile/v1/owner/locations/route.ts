import { readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { addOwnerLocation, readOwnerLocations } from '@/lib/native-api/owner-locations.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/locations: every location, open ones first, with readiness, people and the version an edit names. */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => sendReply(await readOwnerLocations(proof)));

/** POST /owner/locations: {operationId, name, shortName, address}. Adds a location. done 200 {id}; changed 409;
 * invalid 400. */
export const POST = (request: Request) => withNativeOwner(request, true, async proof =>
  sendReply(await addOwnerLocation(proof, await readNativeJson(request, 2048))));
