import { checkDeletionRequest } from '@/lib/account-deletion/requests.server';
import { admitLoginAttempt, clientAddress } from '@/lib/auth/login-limits.server';
import { passwordLoginAllowed } from '@/lib/auth/login-limits';
import { policiesVisible } from '@/lib/legal/policies';
import { NATIVE_API_VERSION, nativeBoundary, nativeFailure, nativeJson, readNativeJson } from '@/lib/native-api/http.server';
import { deletionCheckReply } from '@/lib/native-api/account';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST {employeeId, password}, no session: after a deletion request whose reply was lost, the session is gone, so
 * the app proves the password (counted like sign-in) and gets back only this account's open request. */
export async function POST(request: Request): Promise<Response> {
  const refused = nativeBoundary(request, true);
  if (refused) return refused;
  const body = await readNativeJson(request, 1024);
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).sort().join(',') !== 'employeeId,password') return nativeFailure('invalid', 400);
  const { employeeId, password } = body as Record<string, unknown>;
  if (typeof employeeId !== 'string' || typeof password !== 'string' || !employeeId || employeeId.length > 100 || password.length > 1024) return nativeFailure('invalid', 400);
  const send = (r: { status: number; body: Record<string, unknown> }) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...r.body }, r.status);
  if (!policiesVisible()) return send({ status: 409, body: { state: 'unavailable' } });
  try {
    if (!(await admitLoginAttempt(employeeId, clientAddress(request.headers.get('x-forwarded-for'))))) return send({ status: 429, body: { state: 'busy' } });
    if (!(await passwordLoginAllowed(employeeId))) return send({ status: 429, body: { state: 'busy' } });
    return send(deletionCheckReply(await checkDeletionRequest({ employeeId, password })));
  } catch {
    return nativeFailure('unavailable', 503);
  }
}
