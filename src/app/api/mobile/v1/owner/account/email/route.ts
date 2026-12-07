import { clientAddress } from '@/lib/auth/login-limits.server';
import { ownerEmailDelivery } from '@/lib/owner-email-delivery.server';
import { reportHandledServerError } from '@/lib/server-error';
import { workspaceRuntimeEnvironment } from '@/lib/workspace-routing/runtime-config.server';
import { NATIVE_API_VERSION, nativeJson, readNativeJson, withNativeAccount } from '@/lib/native-api/http.server';
import { cancelNativeOwnerEmail, requestNativeOwnerEmail } from '@/lib/native-api/profile.server';
import type { NativeReply } from '@/lib/native-api/profile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const send = (r: NativeReply) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...r.body }, r.status);
const failed = (error: unknown, method: string) => {
  reportHandledServerError(error, `/api/mobile/v1/owner/account/email ${method}`);
  return send({ status: 503, body: { state: 'unavailable' } });
};

/** POST {currentPassword, email}: the Owner's new sign-in email (Jose, Dec 6, 2026, option A). The current password
 * counts like a sign-in attempt; a single-use link goes to the new address, and the sign-in email changes only when it
 * is opened. {resend: true} sends the open request's link again. */
export async function POST(request: Request): Promise<Response> {
  return withNativeAccount(request, true, ['OWNER'], async proof => {
    try {
      const body = await readNativeJson(request, 12288);
      const delivery = ownerEmailDelivery(await workspaceRuntimeEnvironment(), request.headers);
      return send(await requestNativeOwnerEmail(proof, body, clientAddress(request.headers.get('x-forwarded-for')), delivery));
    } catch (error) { return failed(error, 'POST'); }
  });
}

/** DELETE: withdraws the open change; its link stops working. */
export async function DELETE(request: Request): Promise<Response> {
  return withNativeAccount(request, false, ['OWNER'], async proof => {
    try { return send(await cancelNativeOwnerEmail(proof)); } catch (error) { return failed(error, 'DELETE'); }
  });
}
