import { readEmployeeHome } from '@/lib/data/employee-home.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { projectHome } from '@/lib/native-api/projections';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Home: current and next published shift, and the person's open items. Wraps the web Home reader. */
export const GET = (request: Request) => withNativeEmployee(request, false, async proof => {
  const read = await readEmployeeHome(proof);
  if (read.state === 'unauthorized') return nativeFailure('denied', 403);
  const home = projectHome(read);
  return home.state === 'unavailable' ? nativeFailure('unavailable', 503) : nativeJson({ apiVersion: NATIVE_API_VERSION, ...home });
});
