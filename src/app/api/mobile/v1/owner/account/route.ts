import { reportHandledServerError } from '@/lib/server-error';
import { NATIVE_API_VERSION, nativeJson, readNativeJson, withNativeAccount } from '@/lib/native-api/http.server';
import { readNativeOwnerAccount, saveNativeOwnerPhone } from '@/lib/native-api/profile.server';
import type { NativeReply } from '@/lib/native-api/profile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const send = (r: NativeReply) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...r.body }, r.status);
const failed = (error: unknown, method: string) => {
  reportHandledServerError(error, `/api/mobile/v1/owner/account ${method}`);
  return send({ status: 503, body: { state: 'unavailable' } });
};

/** The Owner's own phone and sign-in email, with the email change waiting for its link (Jose, Dec 6, 2026, option A;
 * migration 0104). The reply has the Employee contact read's shape; `contact.email` is the sign-in email. */
export async function GET(request: Request): Promise<Response> {
  return withNativeAccount(request, false, ['OWNER'], async proof => {
    try { return send(await readNativeOwnerAccount(proof)); } catch (error) { return failed(error, 'GET'); }
  });
}

/** POST {phone, version}: the Owner's phone saves at once, as on the web. */
export async function POST(request: Request): Promise<Response> {
  return withNativeAccount(request, true, ['OWNER'], async proof => {
    try { return send(await saveNativeOwnerPhone(proof, await readNativeJson(request, 8192))); } catch (error) { return failed(error, 'POST'); }
  });
}
