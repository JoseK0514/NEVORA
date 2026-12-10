import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { parseRosterSave } from '@/lib/native-api/owner-roster';
import { saveOwnerRoster } from '@/lib/native-api/owner-roster.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /owner/roster: add the previewed people, all or none. */
export const POST = (request: Request) => withNativeOwner(request, true, async proof => {
  const body = parseRosterSave(await readNativeJson(request, 65536));
  if (!body) return nativeFailure('invalid', 400);
  const { status, body: reply } = await saveOwnerRoster(proof, body);
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...reply }, status);
});
