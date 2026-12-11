import { withNativeEmployee } from '@/lib/native-api/http.server';
import { payStubList } from '@/lib/native-api/pay-stubs.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ cursor: string }> };

/** GET /employee/pay/statements/older/{cursor}: the next 100, from the olderCursor of the page before. */
export const GET = (request: Request, { params }: Params) =>
  withNativeEmployee(request, false, async proof => payStubList(proof, (await params).cursor));
