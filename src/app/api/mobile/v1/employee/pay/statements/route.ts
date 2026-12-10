import { withNativeEmployee } from '@/lib/native-api/http.server';
import { payStubList } from '@/lib/native-api/pay-stubs.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /employee/pay/statements: the signed-in Employee's pay stubs, newest first, 100 at a time.
 * 200 ready { stubs, olderCursor }; turned off 404 unsupported; denied 403; unavailable 503. */
export const GET = (request: Request) => withNativeEmployee(request, false, proof => payStubList(proof, null));
