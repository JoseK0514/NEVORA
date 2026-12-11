import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { parseRosterPreview } from '@/lib/native-api/owner-roster';
import { previewOwnerRoster } from '@/lib/native-api/owner-roster.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /owner/roster/preview: check up to 50 people before adding them. A POST because it carries private contact
 * details; it never writes. */
export const POST = (request: Request) => withNativeOwner(request, true, async proof => {
  const body = parseRosterPreview(await readNativeJson(request, 65536));
  if (!body) return nativeFailure('invalid', 400);
  const { status, body: reply } = await previewOwnerRoster(proof, body);
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...reply }, status);
});
