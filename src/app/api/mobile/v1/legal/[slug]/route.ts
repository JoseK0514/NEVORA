import { policiesVisible } from '@/lib/legal/policies';
import { NATIVE_API_VERSION, nativeBoundary, nativeFailure, nativeJson } from '@/lib/native-api/http.server';
import { nativeLegalSlug, projectLegalDocument } from '@/lib/native-api/legal';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET privacy | terms | support | account-deletion. Public, like the web pages: the sign-in screen links here too.
 * Where the web hides the policies (production with an unconfirmed fact), this answers not_found as well. */
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }): Promise<Response> {
  const refused = nativeBoundary(request, false);
  if (refused) return refused;
  const slug = nativeLegalSlug((await context.params).slug);
  if (!slug || !policiesVisible()) return nativeFailure('not_found', 404);
  return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'ready', document: projectLegalDocument(slug) });
}
