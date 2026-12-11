import { withNativeOwner } from '@/lib/native-api/http.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';
import { readOwnerScheduleSettings } from '@/lib/native-api/owner-schedule-settings.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/schedule-settings: staffing per location, the request policy and the week start. */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => sendReply(await readOwnerScheduleSettings(proof)));
