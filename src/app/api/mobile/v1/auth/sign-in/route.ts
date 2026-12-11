import { NATIVE_API_VERSION, nativeBoundary, nativeCompany, nativeFailure, nativeJson, readNativeJson } from '@/lib/native-api/http.server';
import { nativeSignIn } from '@/lib/native-api/session.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const status = { signed_in: 200, invalid: 401, busy: 429, deleting: 403, workspace_closed: 403, password_setup_required: 409, role_unsupported: 403 } as const;

/** POST {employeeId, password} → the session token for the app's Keychain. Same password check and session
 * authority as the web form; no cookie is set. */
export async function POST(request: Request): Promise<Response> {
  const refused = nativeBoundary(request, true);
  if (refused) return refused;
  const body = await readNativeJson(request, 1024);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return nativeFailure('invalid', 400);
  const { employeeId, password } = body as Record<string, unknown>;
  if (typeof employeeId !== 'string' || typeof password !== 'string' || employeeId.length > 100 || password.length > 256
    || Object.keys(body).length !== 2) return nativeFailure('invalid', 400);
  try {
    // In isolated hosting the host selects the company; a host that isn't an active company has no one to sign in.
    if (await nativeCompany() === 'not_found') return nativeFailure('not_found', 404);
    const result = await nativeSignIn(employeeId, password, request.headers.get('x-forwarded-for'));
    return nativeJson({ apiVersion: NATIVE_API_VERSION, ...result }, status[result.state]);
  } catch {
    return nativeFailure('unavailable', 503);
  }
}
