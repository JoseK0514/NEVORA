import { withNativeOwner } from '@/lib/native-api/http.server';
import { listOwnerClockerRecovery } from '@/lib/native-api/owner-clocker-recovery.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/clocker-recovery: Clocker review requests, newest first ({requests, nextCursor}). Older ones:
 * /owner/clocker-recovery/older/{nextCursor}. Read only. */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => sendReply(await listOwnerClockerRecovery(proof, null)));
