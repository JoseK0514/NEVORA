import { nativeFailure, withNativeOwner } from '@/lib/native-api/http.server';
import { parseWeekStart } from '@/lib/native-api/owner-timecards';
import { readOwnerTimecards } from '@/lib/native-api/owner-timecards.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ weekStart: string }> };

export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof => {
  const week = parseWeekStart((await params).weekStart);
  if (!week) return nativeFailure('invalid', 400);
  return sendReply(await readOwnerTimecards(proof, week, undefined, 'summary'));
});
