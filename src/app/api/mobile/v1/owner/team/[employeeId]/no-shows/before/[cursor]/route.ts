import { nativeFailure, withNativeOwner } from '@/lib/native-api/http.server';
import { isNoShowCursor } from '@/lib/native-api/owner-no-shows';
import { readOwnerNoShows } from '@/lib/native-api/owner-no-shows.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ employeeId: string; cursor: string }> };

/** GET /owner/team/{id}/no-shows/before/{date:sequence}: the twenty no-shows older than the cursor. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof => {
  const { employeeId, cursor } = await params;
  if (!isNoShowCursor(cursor)) return nativeFailure('invalid', 400);
  return sendReply(await readOwnerNoShows(proof, employeeId, cursor));
});
