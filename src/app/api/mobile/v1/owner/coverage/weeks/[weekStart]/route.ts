import { withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerCoverage } from '@/lib/native-api/owner-coverage.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ weekStart: string }> };

/** GET /owner/coverage/weeks/{weekStart}: the week's open places from today on, by location, with up to five people
 * who could fill each. Fill one through POST /owner/schedule/weeks/{weekStart}/shifts. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof =>
  sendReply(await readOwnerCoverage(proof, (await params).weekStart)));
