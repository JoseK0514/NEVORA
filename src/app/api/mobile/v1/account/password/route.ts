import { after } from 'next/server';
import { clientAddress } from '@/lib/auth/login-limits.server';
import { recoveryDelivery } from '@/lib/auth/recovery-delivery.server';
import { reportHandledServerError } from '@/lib/server-error';
import { workspaceRuntimeEnvironment } from '@/lib/workspace-routing/runtime-config.server';
import { NATIVE_API_VERSION, nativeJson, readNativeJson, withNativeAccount } from '@/lib/native-api/http.server';
import { changeNativePassword } from '@/lib/native-api/profile.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST {currentPassword, newPassword, confirmation}: change my password, for Employees and Owners. Same service and
 * checks as /api/auth/change-password: the current password counts like a sign-in attempt, and a change ends every
 * session of the person, this app's included, so the app signs in again. The "password changed" email goes to the
 * registered address after the reply, as on the web. */
export async function POST(request: Request): Promise<Response> {
  return withNativeAccount(request, true, ['EMPLOYEE', 'OWNER'], async proof => {
    try {
      const body = await readNativeJson(request, 16384);
      const delivery = recoveryDelivery(await workspaceRuntimeEnvironment(), request.headers);
      const notify = delivery?.notifyReset ? {
        async notifyReset(email: string, context?: Parameters<NonNullable<typeof delivery.notifyReset>>[1]) {
          after(async () => { await delivery.notifyReset?.(email, context).catch(() => undefined); });
        },
      } : null;
      const result = await changeNativePassword(proof, body, clientAddress(request.headers.get('x-forwarded-for')), notify);
      return nativeJson({ apiVersion: NATIVE_API_VERSION, ...result.body }, result.status);
    } catch (error) {
      reportHandledServerError(error, '/api/mobile/v1/account/password');
      return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'unavailable' }, 503);
    }
  });
}
