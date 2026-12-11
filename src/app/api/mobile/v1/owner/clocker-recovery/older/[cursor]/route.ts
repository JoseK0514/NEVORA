import { withNativeOwner } from '@/lib/native-api/http.server';
import { listOwnerClockerRecovery } from '@/lib/native-api/owner-clocker-recovery.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ cursor: string }> };

/** GET /owner/clocker-recovery/older/{cursor}: the next page after a list's nextCursor. Read only. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof =>
  sendReply(await listOwnerClockerRecovery(proof, (await params).cursor)));
