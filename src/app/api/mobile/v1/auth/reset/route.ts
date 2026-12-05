import { privateWorkspaceToken } from '@/lib/workspace-routing/token-envelope.server';
import { workspaceRuntimeEnvironment } from '@/lib/workspace-routing/runtime-config.server';
import { isPublicAccountProof } from '@/lib/auth/public-proof';
import { isPasswordTooLong, MIN_PASSWORD_CHARACTERS, passwordLength } from '@/lib/auth/password-requirements';
import { resetPasswordWithProof } from '@/lib/auth/recovery.server';
import { recoveryDelivery } from '@/lib/auth/recovery-delivery.server';
import { reportHandledServerError } from '@/lib/server-error';
import { NATIVE_API_VERSION, nativeBoundary, nativeFailure, nativeJson, readNativeJson } from '@/lib/native-api/http.server';
import { resetBody, resetReply } from '@/lib/native-api/account';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST {proof, password}: the code from the recovery email and a new password. Same checks and reset as
 * /api/auth/reset-access; a reset ends every session, so the app signs in again afterwards. */
export async function POST(request: Request): Promise<Response> {
  const refused = nativeBoundary(request, true);
  if (refused) return refused;
  const body = resetBody(await readNativeJson(request, 2048));
  if (!body) return nativeFailure('invalid', 400);
  const send = (r: { status: number; body: Record<string, unknown> }) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...r.body }, r.status);
  try {
    const proof = body.proof.trim();
    if (!isPublicAccountProof(proof)) return send(resetReply({ state: 'invalid' }));
    if (isPasswordTooLong(body.password)) return send(resetReply({ state: 'invalid', passwordReason: 'too_long' }));
    if (passwordLength(body.password) < MIN_PASSWORD_CHARACTERS) return send(resetReply({ state: 'invalid', passwordReason: 'too_short' }));
    const inner = await privateWorkspaceToken('RECOVERY', proof);
    if (!inner) return send(resetReply({ state: 'invalid' }));
    return send(resetReply(await resetPasswordWithProof(inner, body.password, undefined, recoveryDelivery(await workspaceRuntimeEnvironment(), request.headers))));
  } catch (error) {
    reportHandledServerError(error, '/api/mobile/v1/auth/reset');
    return nativeFailure('unavailable', 503);
  }
}
