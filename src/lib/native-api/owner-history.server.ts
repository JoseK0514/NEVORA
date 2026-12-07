import 'server-only';
import { withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { listTeamCalloutHistory } from '@/lib/data/callouts';
import { listTeamExchangeActivity } from '@/lib/data/exchanges';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { listWorkforceLeave } from '@/lib/data/requests';
import { readShiftChangeHistoryView } from '@/lib/data/shift-change-views';
import { getWorkspace } from '@/lib/data/workspaces';
import type { SqlExecutor } from '@/lib/notifications/types';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { projectShiftChangeHistory, projectTimeOffHistory } from './owner-history';
import type { Reply } from './owner-schedule.server';

const unavailable = { state: 'unavailable' } as const;

/** The web's decided time-off lists (Requests > Approved, Declined, Cancelled), read as the Owner. */
async function timeOff(proof: SessionMutationProof, ex: SqlExecutor) {
  const reads = await Promise.all((['APPROVED', 'DECLINED', 'CANCELLED'] as const).map(status => listWorkforceLeave(proof, status, ex).catch(() => null)));
  if (reads.some(r => r?.state !== 'ready')) return unavailable;
  const all = reads.flatMap(r => (r?.state === 'ready' ? r.data : []));
  return { state: 'ready' as const, ...projectTimeOffHistory(all) };
}

/** The web's shift-change Activity tab (src/components/manager-shift-requests.tsx): the latest 30 finished swaps and
 * cover requests and the latest 30 can't-work reports, each with its recorded history, four at a time. */
async function shiftChanges(proof: SessionMutationProof, ex: SqlExecutor) {
  const source = await withOperationalCompany(proof, async () => {
    const [exchanges, callouts] = await Promise.all([listTeamExchangeActivity(true), listTeamCalloutHistory()]);
    const ids = [...exchanges.map(e => e.id), ...callouts.map(c => c.id)];
    const decided = new Map<string, string | null>();
    for (let start = 0; start < ids.length; start += 4) {
      await Promise.all(ids.slice(start, start + 4).map(async id => {
        const events = await readShiftChangeHistoryView(proof, id, ex).catch(() => null);
        decided.set(id, events?.length ? events[events.length - 1].at : null);
      }));
    }
    return projectShiftChangeHistory(exchanges, callouts, decided);
  }, ex).catch(() => null);
  return source?.state === 'ready' ? { state: 'ready' as const, items: source.data } : unavailable;
}

/** GET /owner/history: decided requests by kind, newest first. A kind that can't be read says so instead of looking
 * empty. Read only. */
export async function readOwnerHistory(proof: SessionMutationProof, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  // The route admits Owners only; this holds the same line for any other caller.
  if (proof.employee.role !== 'OWNER') return { status: 403, body: { state: 'denied' } };
  const [workspace, leave, changes] = await Promise.all([getWorkspace(ex).catch(() => null), timeOff(proof, ex), shiftChanges(proof, ex)]);
  if (!workspace) return { status: 503, body: { state: 'unavailable' } };
  return { status: 200, body: { state: 'ready', observedAt: new Date().toISOString(), timeZone: workspace.timeZone, timeOff: leave, shiftChanges: changes } };
}
