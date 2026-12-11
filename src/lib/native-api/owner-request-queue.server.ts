import 'server-only';
import { randomUUID } from 'node:crypto';
import { withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { listPendingCallouts } from '@/lib/data/callouts';
import { listManagerPendingExchanges } from '@/lib/data/exchanges';
import { listWorkforceLeave } from '@/lib/data/requests';
import { readShiftChangeAvailability } from '@/lib/data/shift-changes';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { projectShiftChanges, projectTimeOff, type Approval, type Section } from './owner';

const unavailable = { state: 'unavailable' } as const;

export async function readOwnerTimeOffQueue(proof: SessionMutationProof): Promise<Section<ReturnType<typeof projectTimeOff>[number]>> {
  const read = await listWorkforceLeave(proof, 'PENDING').catch(() => null);
  return read?.state === 'ready' ? { state: 'ready', items: projectTimeOff(read.data) } : unavailable;
}

/** The web's manager queue (src/components/manager-shift-requests.tsx): company-wide reads, then the same eligibility
 * check per request, four at a time. */
export async function readOwnerShiftChangeQueue(proof: SessionMutationProof, onlyId?: string): Promise<Section<ReturnType<typeof projectShiftChanges>[number]>> {
  const source = await withOperationalCompany(proof, async () => {
    const [exchanges, reports] = await Promise.all([listManagerPendingExchanges(), listPendingCallouts()]);
    const pending = onlyId ? exchanges.filter(item => item.id === onlyId) : exchanges;
    const callouts = onlyId ? reports.filter(item => item.id === onlyId) : reports;
    const candidates = [
      ...pending.filter(e => e.status === 'MANAGER_PENDING').map(({ id, requestRevision }) => ({ id, requestRevision, kind: 'MANAGER_APPROVE' as const })),
      ...callouts.map(({ id, requestRevision }) => ({ id, requestRevision, kind: 'APPROVE_CALLOUT' as const })),
    ];
    const approvals = new Map<string, Approval>();
    for (let start = 0; start < candidates.length; start += 4) {
      await Promise.all(candidates.slice(start, start + 4).map(async ({ id, requestRevision, kind }) => {
        approvals.set(id, requestRevision
          ? await readShiftChangeAvailability(proof, { kind, requestId: id, expectedRevision: requestRevision, operationId: randomUUID() }).catch(() => ({ allowed: false, notice: null }))
          : { allowed: false, notice: null });
      }));
    }
    return projectShiftChanges(pending, callouts, approvals);
  }).catch(() => null);
  return source?.state === 'ready' ? { state: 'ready', items: source.data } : unavailable;
}
