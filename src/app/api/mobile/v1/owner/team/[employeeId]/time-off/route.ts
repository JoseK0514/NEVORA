import { withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerTimeOffBalance } from '@/lib/native-api/owner-availability.server';
import { sendReply } from '@/lib/native-api/owner-schedule.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/team/{id}/time-off: the person's time-off balances, each with the policy revision an adjustment names,
 * and the ledger, newest first. */
export const GET = (request: Request, { params }: { params: Promise<{ employeeId: string }> }) => withNativeOwner(request, false, async proof =>
  sendReply(await readOwnerTimeOffBalance(proof, (await params).employeeId)));
