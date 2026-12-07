import { withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerCover } from '@/lib/native-api/owner-cover.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ calloutId: string }> };

/** GET /owner/cover/{calloutId}: after a can't-work is approved, the shift, where its cover stands, and who can take it. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof => {
  const { calloutId } = await params;
  return sendReply(await readOwnerCover(proof, calloutId));
});
