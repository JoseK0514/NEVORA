import { businessDate } from '@/lib/business-time';
import { getWorkspace } from '@/lib/data/workspaces';
import { weekStartFor } from '@/lib/date-utils';
import { nativeFailure, withNativeOwner } from '@/lib/native-api/http.server';
import { isWeekStart } from '@/lib/native-api/owner-schedule';
import { readOwnerWeek, sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ weekStart: string }> };

/** GET /owner/schedule/weeks/{monday|current}: the week at every location, drafts and published, with each shift's version. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof => {
  const { weekStart: selected } = await params;
  const weekStart = selected === 'current' ? weekStartFor(businessDate(new Date(), (await getWorkspace()).timeZone)) : selected;
  if (!isWeekStart(weekStart)) return nativeFailure('invalid', 400);
  return sendReply(await readOwnerWeek(proof, weekStart));
});
