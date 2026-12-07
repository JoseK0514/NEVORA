import { withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerTimecards } from '@/lib/native-api/owner-timecards.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /owner/timecards: this Monday–Sunday week of timecards (in the company's time zone), one row per person, with the
 * web's issues (which block approval) and information flags (missed punch, long shift, over hours). Another week:
 * /owner/timecards/weeks/{monday}.
 */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => sendReply(await readOwnerTimecards(proof, null)));
