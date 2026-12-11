import { reportHandledServerError } from '@/lib/server-error';
import { NATIVE_API_VERSION, nativeJson, readNativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { manageNativeCalendar, readNativeCalendar } from '@/lib/native-api/calendar.server';
import type { NativeReply } from '@/lib/native-api/profile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const send = (r: NativeReply) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...r.body }, r.status);
const failed = (error: unknown, method: string) => {
  reportHandledServerError(error, `/api/mobile/v1/employee/calendar ${method}`);
  return send({ status: 503, body: { state: 'unavailable' } });
};

/** The Employee's private calendar link: on, off or none, and the generation the next change is checked against. Same
 * service and rules as /api/employee/calendar-subscriptions. The link itself is never readable after it was shown. */
export async function GET(request: Request): Promise<Response> {
  return withNativeEmployee(request, false, async proof => {
    try { return send(await readNativeCalendar(proof)); } catch (error) { return failed(error, 'GET'); }
  });
}

/** POST {kind: issue | rotate | revoke, operationId, expectedGeneration}: a new link (shown once), a replacement that
 * stops the old one at once, or turning the link off. */
export async function POST(request: Request): Promise<Response> {
  return withNativeEmployee(request, true, async proof => {
    try { return send(await manageNativeCalendar(proof, await readNativeJson(request, 4096))); } catch (error) { return failed(error, 'POST'); }
  });
}
