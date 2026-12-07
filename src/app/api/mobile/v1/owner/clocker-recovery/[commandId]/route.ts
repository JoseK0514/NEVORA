import { withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerClockerRecovery } from '@/lib/native-api/owner-clocker-recovery.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ commandId: string }> };

/** GET /owner/clocker-recovery/{commandId}: what the Clocker's ledger recorded for that command ({receipts}). Read only. */
export const GET = (request: Request, { params }: Params) => withNativeOwner(request, false, async proof =>
  sendReply(await readOwnerClockerRecovery(proof, (await params).commandId)));
