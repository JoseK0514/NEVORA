import { withNativeEmployee } from '@/lib/native-api/http.server';
import { payStubDocument } from '@/lib/native-api/pay-stubs.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/** GET /employee/pay/statements/{id}: the stub's original PDF (no-store, X-Content-SHA256), only the person's own.
 * Failures are JSON: not_found 404, turned off 404 unsupported, unavailable 503. */
export const GET = (request: Request, { params }: Params) =>
  withNativeEmployee(request, false, async proof => payStubDocument(proof, (await params).id));
