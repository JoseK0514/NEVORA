import { contactEmailDelivery } from '@/lib/employee-contact-delivery.server';
import { reportHandledServerError } from '@/lib/server-error';
import { workspaceRuntimeEnvironment } from '@/lib/workspace-routing/runtime-config.server';
import { NATIVE_API_VERSION, nativeJson, readNativeJson, withNativeAccount } from '@/lib/native-api/http.server';
import { cancelNativeContact, readNativeContact, saveNativeContact } from '@/lib/native-api/profile.server';
import type { NativeReply } from '@/lib/native-api/profile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const send = (r: NativeReply) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...r.body }, r.status);
const failed = (error: unknown, method: string) => {
  reportHandledServerError(error, `/api/mobile/v1/account/contact ${method}`);
  return send({ status: 503, body: { state: 'unavailable' } });
};

/** The Employee's own contact details: the phone and email their Owner and managers reach them at. The registered
 * sign-in and recovery email never changes here (migration 0099). Same service and rules as /api/employee/profile. */
export async function GET(request: Request): Promise<Response> {
  return withNativeAccount(request, false, ['EMPLOYEE'], async proof => {
    try { return send(await readNativeContact(proof)); } catch (error) { return failed(error, 'GET'); }
  });
}

/** POST {phone, email, version}: the phone saves at once; a new email is saved as a request and a link goes to that
 * address. It changes only when the link is opened. */
export async function POST(request: Request): Promise<Response> {
  return withNativeAccount(request, true, ['EMPLOYEE'], async proof => {
    try {
      const body = await readNativeJson(request, 12288);
      const delivery = contactEmailDelivery(await workspaceRuntimeEnvironment(), request.headers);
      return send(await saveNativeContact(proof, body, delivery));
    } catch (error) { return failed(error, 'POST'); }
  });
}

/** DELETE: withdraws the open email change; its link stops working. */
export async function DELETE(request: Request): Promise<Response> {
  return withNativeAccount(request, false, ['EMPLOYEE'], async proof => {
    try { return send(await cancelNativeContact(proof)); } catch (error) { return failed(error, 'DELETE'); }
  });
}
