import { activeDeletionRequest, submitDeletionRequest } from '@/lib/account-deletion/requests.server';
import { admitLoginAttempt, clientAddress } from '@/lib/auth/login-limits.server';
import { passwordLoginAllowed } from '@/lib/auth/login-limits';
import { POLICY_VERSION, policiesVisible } from '@/lib/legal/policies';
import { reportHandledServerError } from '@/lib/server-error';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeAccount } from '@/lib/native-api/http.server';
import { deletionReply, deletionStatus } from '@/lib/native-api/account';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const send = (r: { status: number; body: Record<string, unknown> }) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...r.body }, r.status);

/** GET: whether deletion can be requested here, and the person's open request if there is one. */
export async function GET(request: Request): Promise<Response> {
  return withNativeAccount(request, false, ['EMPLOYEE', 'OWNER'], async proof => send(deletionStatus(await activeDeletionRequest(proof.employee.id), policiesVisible())));
}

/** POST {password}: delete my account, the same request as the web page, from the iOS channel. The password is checked
 * again and counted like sign-in. Accepting it ends every session of the person, this app's included, in the same
 * transaction; a reply lost after that is resolved with /account/deletion/check. */
export async function POST(request: Request): Promise<Response> {
  return withNativeAccount(request, true, ['EMPLOYEE', 'OWNER'], async proof => {
    if (!policiesVisible()) return send({ status: 409, body: { state: 'unavailable' } });
    const body = await readNativeJson(request, 1024);
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).join(',') !== 'password') return nativeFailure('invalid', 400);
    const password = (body as { password: unknown }).password;
    if (typeof password !== 'string' || password.length > 1024) return nativeFailure('invalid', 400);
    const id = proof.employee.id;
    if (!(await admitLoginAttempt(id, clientAddress(request.headers.get('x-forwarded-for'))))) return send({ status: 429, body: { state: 'busy' } });
    if (!(await passwordLoginAllowed(id))) return send({ status: 429, body: { state: 'busy' } });
    try {
      return send(deletionReply(await submitDeletionRequest({ employeeId: id, sessionTokenHash: proof.sessionTokenHash, password, channel: 'ios', policyVersion: POLICY_VERSION })));
    } catch (error) {
      // The reply may have been lost after COMMIT. Ask before saying anything.
      const saved = await activeDeletionRequest(id).catch(() => undefined);
      if (saved) return send(deletionReply({ outcome: 'received', request: saved }));
      reportHandledServerError(error, '/api/mobile/v1/account/deletion');
      return send(deletionReply({ outcome: 'failed' }));
    }
  });
}
