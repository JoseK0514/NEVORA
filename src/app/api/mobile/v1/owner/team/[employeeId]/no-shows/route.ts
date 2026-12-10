import { withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerNoShows } from '@/lib/native-api/owner-no-shows.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ employeeId: string }> };

/** GET /owner/team/{id}/no-shows: the person's latest no-shows (twenty), newest first, with the cursor for older ones. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof => {
  const { employeeId } = await params;
  return sendReply(await readOwnerNoShows(proof, employeeId));
});
