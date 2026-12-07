import { after } from 'next/server';
import { issueInvitationQr } from '@/lib/auth/invitations/qr.server';
import { sendQrActivationNotices } from '@/lib/auth/invitations/qr-notice.server';
import { accountEmailChannel } from '@/lib/employee-contact-delivery.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { parseInvitation } from '@/lib/native-api/team';
import { workspaceRuntimeEnvironment } from '@/lib/workspace-routing/runtime-config.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /owner/team/{id}/invitation/link: invite by QR code (Jose, Dec 7, 2026, "A, 15-minute QR";
 * docs/native/phase-4-plan.md). Issues the person's invitation for 15 minutes and returns its link for the Owner's phone
 * to show as a QR code; nothing is emailed. Body: the ISSUE command of POST /invitation. The link is in this reply only
 * (no-store, never logged); replaying the operation returns `link: null`. Replies: 200 done, 409 changed, 429 limited,
 * 202 unknown, 400 invalid, 503 unavailable (`qr_unavailable` when this company can't send account email, which the
 * activation notice needs). */
export const POST = (request: Request, { params }: { params: Promise<{ employeeId: string }> }) => withNativeOwner(request, true, async proof => {
  const { employeeId } = await params;
  const command = parseInvitation(await readNativeJson(request, 2048));
  if (!command || command.action !== 'ISSUE') return nativeFailure('invalid', 400);
  const env = await workspaceRuntimeEnvironment();
  const channel = accountEmailChannel(env, request.headers);
  const result = await issueInvitationQr(proof, employeeId, command, channel ? { origin: channel.origin } : null);
  // Any activation notice that didn't go out earlier gets another attempt, after this reply is sent. Best effort.
  if (result.state === 'issued') after(() => sendQrActivationNotices({ channel }).then(() => undefined, () => undefined));
  const v = NATIVE_API_VERSION;
  switch (result.state) {
    case 'issued': return nativeJson({ apiVersion: v, state: 'done', link: result.link, expiresAt: result.expiresAt });
    case 'limited': {
      const response = nativeJson({ apiVersion: v, state: 'limited', retryAfterSeconds: Math.ceil(result.retryAfterMs / 1000) }, 429);
      response.headers.set('Retry-After', String(Math.ceil(result.retryAfterMs / 1000)));
      return response;
    }
    case 'conflict': return nativeJson({ apiVersion: v, state: 'changed', reason: result.reason }, 409);
    case 'invalid': return nativeJson({ apiVersion: v, state: 'invalid' }, 400);
    case 'outcome_unknown': return nativeJson({ apiVersion: v, state: 'unknown' }, 202);
    default: return nativeJson({ apiVersion: v, state: 'unavailable', reason: result.reason === 'delivery_unavailable' ? 'qr_unavailable' : 'unavailable' }, 503);
  }
});
