import { admitLoginAttempt, clientAddress } from '@/lib/auth/login-limits.server';
import { passwordLoginAllowed } from '@/lib/auth/login-limits';
import { POLICY_VERSION } from '@/lib/legal/policies';
import { reportHandledServerError } from '@/lib/server-error';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { cancelClosure, closureStatus, requestClosure } from '@/lib/workspace-closure/service.server';
import { cancelReply, closureReply, parseClosureCancel, parseClosureCommand } from '@/lib/workspace-closure/model';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const send = (r: { status: number; body: Record<string, unknown> }) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...r.body }, r.status);

/** GET: what closing this company would mean for the signed-in Owner (docs/native/company-closure-contract.md). */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => {
  const status = await closureStatus(proof.employee.id).catch(error => { reportHandledServerError(error, '/api/mobile/v1/account/workspace-closure'); return null; });
  if (!status) return nativeFailure('unavailable', 503);
  return send({ status: 200, body: { state: 'ready', ...status } });
});

/** POST {operationId, mode, password}: close now, or at the end of the paid period. The password is counted like
 * sign-in. Closing now ends every session, this app's included; the reply carries both references. */
export const POST = (request: Request) => withNativeOwner(request, true, async proof => {
  const command = parseClosureCommand(await readNativeJson(request, 2048));
  if (!command) return nativeFailure('invalid', 400);
  const id = proof.employee.id;
  if (!(await admitLoginAttempt(id, clientAddress(request.headers.get('x-forwarded-for'))))) return send({ status: 429, body: { state: 'busy' } });
  if (!(await passwordLoginAllowed(id))) return send({ status: 429, body: { state: 'busy' } });
  try {
    return send(closureReply(await requestClosure({ ownerId: id, sessionTokenHash: proof.sessionTokenHash, password: command.password,
      mode: command.mode, operationId: command.operationId, channel: 'ios', policyVersion: POLICY_VERSION })));
  } catch (error) {
    reportHandledServerError(error, '/api/mobile/v1/account/workspace-closure');
    return send(closureReply({ outcome: 'unknown' }));
  }
});

/** DELETE {operationId}: keep the company open. Allowed until the closing date. */
export const DELETE = (request: Request) => withNativeOwner(request, true, async proof => {
  const command = parseClosureCancel(await readNativeJson(request, 512));
  if (!command) return nativeFailure('invalid', 400);
  try {
    return send(cancelReply(await cancelClosure({ ownerId: proof.employee.id, operationId: command.operationId })));
  } catch (error) {
    reportHandledServerError(error, '/api/mobile/v1/account/workspace-closure');
    return send(cancelReply({ outcome: 'unknown' }));
  }
});
