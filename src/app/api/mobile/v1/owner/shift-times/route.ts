import { withNativeOwner } from '@/lib/native-api/http.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';
import { readOwnerShiftTimes } from '@/lib/native-api/owner-shift-times.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/shift-times: each active location's shift times, default people per shift and save version. */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => sendReply(await readOwnerShiftTimes(proof)));
