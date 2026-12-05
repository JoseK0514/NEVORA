import { invitationDelivery } from '@/lib/auth/invitations/delivery.server';
import { issueOrRevokeInvitation } from '@/lib/auth/invitations/service.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { invitationReply, parseInvitation } from '@/lib/native-api/team';
import { workspaceRuntimeEnvironment } from '@/lib/workspace-routing/runtime-config.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /owner/team/{id}/invitation: send or cancel the person's invitation with the web's command
 * (issueOrRevokeInvitation). The service commits before it emails, and the same operationId replays its receipt. */
export const POST = (request: Request, { params }: { params: Promise<{ employeeId: string }> }) => withNativeOwner(request, true, async proof => {
  const { employeeId } = await params;
  const command = parseInvitation(await readNativeJson(request, 2048));
  if (!command) return nativeFailure('invalid', 400);
  const result = await issueOrRevokeInvitation(proof, employeeId, command, invitationDelivery(await workspaceRuntimeEnvironment()));
  const { status, body } = invitationReply(result);
  const response = nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);
  if (result.state === 'limited') response.headers.set('Retry-After', String(Math.ceil(result.retryAfterMs / 1000)));
  return response;
});
