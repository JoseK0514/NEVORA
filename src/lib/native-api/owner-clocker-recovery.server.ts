import 'server-only';
import { readClockerRecoveryReview } from '@/lib/clocker/recovery-review.server';
import { ClockerReviewError, listClockerReviewRequests } from '@/lib/clocker/review-requests.server';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import type { SqlExecutor } from '@/lib/notifications/types';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import type { Reply } from './owner-schedule.server';
import { isoInstant } from './projections';

/**
 * Clocker recovery review for the Owner's iPhone: the same two reads as the web's /app/clocker-recovery. When a shared
 * Clocker lost its answer, someone there asked the Owner to check; the Owner sees what the device's ledger recorded.
 * Read only: nothing here commits, replays or deletes a punch. Fixing time is "Fix time" on the timecard.
 */
const result = (r: ({ state: 'ready' } & Record<string, unknown>) | { state: 'unavailable'; reason: string }): Reply =>
  r.state === 'ready' ? { status: 200, body: r as unknown as Record<string, unknown> }
    : { status: r.reason === 'access_denied' ? 403 : 503, body: { state: r.reason === 'access_denied' ? 'denied' : 'unavailable' } };
const invalid = (): Reply => ({ status: 400, body: { state: 'invalid' } });

/** GET /owner/clocker-recovery[/older/{cursor}]: the requests from Clockers, newest first, 50 a page. */
export async function listOwnerClockerRecovery(proof: SessionMutationProof, cursor: string | null, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  try {
    const r = await listClockerReviewRequests(proof, cursor === null ? {} : { cursor }, ex);
    if (r.state !== 'ready') return result(r);
    // Timestamps go out as ISO 8601 UTC, the one form the app reads.
    return result({ ...r, observedAt: isoInstant(r.observedAt), requests: r.requests.map(q => ({ ...q, requestedAt: isoInstant(q.requestedAt) })) });
  }
  catch (error) { return error instanceof ClockerReviewError && error.code === 'INVALID' ? invalid() : { status: 503, body: { state: 'unavailable' } }; }
}

/** GET /owner/clocker-recovery/{commandId}: what that Clocker command recorded, if anything (receipts may be empty). */
export async function readOwnerClockerRecovery(proof: SessionMutationProof, commandId: string, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(commandId)) return invalid();
  try {
    const r = await readClockerRecoveryReview(proof, commandId, ex);
    if (r.state !== 'ready') return result(r);
    return result({ ...r, observedAt: isoInstant(r.observedAt), receipts: r.receipts.map(x => ({ ...x, performedAt: isoInstant(x.performedAt) })) });
  }
  catch { return { status: 503, body: { state: 'unavailable' } }; }
}
