import { readEmployeeExchange } from '@/lib/data/employee-exchange.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { projectShiftChangeDetail } from '@/lib/native-api/shift-changes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /employee/shift-changes/{id}: one request with the actions the server allows now (accept, decline, cancel…). */
export const GET = (request: Request, context: { params: Promise<{ request: string }> }) => withNativeEmployee(request, false, async proof => {
  const { request: id } = await context.params;
  const read = projectShiftChangeDetail(await readEmployeeExchange(proof, undefined, id));
  return read.state === 'ready' ? nativeJson({ apiVersion: NATIVE_API_VERSION, ...read }) : nativeFailure('not_found', 404);
});
