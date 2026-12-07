import { withNativeOwner } from '@/lib/native-api/http.server';
import { exportOwnerHours } from '@/lib/native-api/owner-hours-export.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ startDate: string; endDate: string; language: string }> };

/** GET /owner/hours-export/{start}/{end}/{en|es}: the web's Reports CSV for 1 to 31 days, as a file to share.
 * Failures are JSON: invalid 400, denied 403, unavailable 503. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof => {
  const { startDate, endDate, language } = await params;
  const result = await exportOwnerHours(proof, startDate, endDate, language);
  if (!('csv' in result)) return sendReply(result);
  return new Response(result.csv, { headers: {
    'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${result.filename}"`,
    'cache-control': 'private, no-store, max-age=0', 'pragma': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  } });
});
