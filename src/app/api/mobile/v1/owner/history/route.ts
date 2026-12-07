import { withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerHistory } from '@/lib/native-api/owner-history.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/history: decided time off and shift changes, newest first ({timeOff, shiftChanges}). Read only. */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => sendReply(await readOwnerHistory(proof)));
