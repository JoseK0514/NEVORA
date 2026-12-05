import { claimInvitation } from '@/lib/auth/invitations/claim.server';
import { NATIVE_API_VERSION, nativeBoundary, nativeCompany, nativeFailure, nativeJson, readNativeJson } from '@/lib/native-api/http.server';
import { activationReply, parseActivation } from '@/lib/native-api/activation';
import { reportHandledServerError } from '@/lib/server-error';
import { privateWorkspaceToken } from '@/lib/workspace-routing/token-envelope.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST {proof, password}: the code from the invitation link and the new person's password. Same claim as the web's
 * /api/auth/activate; the app then signs in with the Employee ID this returns. */
export async function POST(request: Request): Promise<Response> {
  const refused = nativeBoundary(request, true);
  if (refused) return refused;
  const body = parseActivation(await readNativeJson(request, 2048));
  if (!body) return nativeFailure('invalid', 400);
  const send = (r: { status: number; body: Record<string, unknown> }) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...r.body }, r.status);
  try {
    if (await nativeCompany() === 'not_found') return nativeFailure('not_found', 404);
    const inner = await privateWorkspaceToken('INVITATION', body.proof);
    if (!inner) return send(activationReply({ state: 'invalid' }));
    return send(activationReply(await claimInvitation(inner, body.password, undefined, request.signal)));
  } catch (error) {
    reportHandledServerError(error, '/api/mobile/v1/auth/activation');
    return nativeFailure('unavailable', 503);
  }
}
