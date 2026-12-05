/**
 * Native Employee API v1: can't work, swap and pick up. Projections copy named fields out of the web's Employee
 * services. `terms` is the server-reviewed identity of a shift (its id, assignment episode and terms fingerprint): the
 * app sends it back unchanged, so a request can only ever be made for the exact terms the person saw. It carries no
 * session authority. Pure; covered by shift-changes.test.ts.
 */
import type { EmployeeCreationSnapshot } from '@/lib/employee-creation';
import type { EmployeeExchangeSnapshot, RequestSummary } from '@/lib/employee-exchange';
import type { EmployeeRequestsSnapshot } from '@/lib/employee-requests';
import type { ShiftChangeCommand, ShiftChangeResult } from '@/lib/shift-changes/types';
import { isoInstant } from './projections';

type Slot = { date: string; startTime: string; endTime: string; location: string; position: string | null; lead: boolean | null };
const slot = (s: Slot) => ({ date: s.date, startTime: s.startTime.slice(0, 5), endTime: s.endTime.slice(0, 5), location: s.location, position: s.position, lead: s.lead === true });

export function projectCreation(read: EmployeeCreationSnapshot) {
  if (read.state !== 'ready') return { state: 'unavailable' as const };
  return {
    state: 'ready' as const, mode: read.mode, enabled: read.enabled, partial: read.partial, timeZone: read.timeZone,
    allowed: read.check.allowed, notice: read.check.notice,
    source: read.source ? { id: read.source.id, weekStart: read.source.weekStart, ...slot(read.source), terms: { ...read.source.fields } } : null,
    targets: (read.targets ?? []).map(t => ({ id: t.id, person: t.person, ...slot(t), terms: { ...t.fields } })),
  };
}

const summary = (r: RequestSummary) => ({
  id: r.id, kind: r.kind, role: r.viewer, status: r.status, date: r.date, createdAt: isoInstant(r.createdAt), with: r.counterparty, revision: r.revision,
});

export function projectShiftChanges(exchange: EmployeeExchangeSnapshot, requests: EmployeeRequestsSnapshot) {
  if (exchange.state !== 'ready') return { state: 'unavailable' as const };
  return {
    state: 'ready' as const, enabled: exchange.enabled, intakeOpen: exchange.intakeOpen ?? exchange.enabled, timeZone: exchange.timeZone,
    incoming: (exchange.incoming ?? []).map(summary), activity: (exchange.activity ?? []).map(summary),
    // Offered shifts this person may pick up. Posted open shifts stay off in the first release.
    pickUp: requests.state === 'ready' ? (requests.open ?? []).map(o => ({
      id: o.id, revision: o.revision, date: o.date, startTime: o.startTime.slice(0, 5), endTime: o.endTime.slice(0, 5), location: o.location,
      position: o.position, eligible: o.check === 'eligible', notice: o.notice, outcome: o.outcome,
    })) : [],
  };
}

export function projectShiftChangeDetail(read: EmployeeExchangeSnapshot) {
  if (read.state !== 'ready' || !read.detail) return { state: 'unavailable' as const };
  const d = read.detail;
  return {
    state: 'ready' as const, timeZone: read.timeZone, request: summary(d.summary),
    offered: d.offered ? slot(d.offered) : null, requested: d.requested ? slot(d.requested) : null,
    history: (d.history ?? []).map(e => ({ label: e.label, at: isoInstant(e.at) })),
    actions: d.checks.map(c => ({ kind: c.kind, allowed: c.allowed, notice: c.notice, outcome: c.outcome })),
    notice: d.notice, reason: d.reason,
  };
}

/** Commands an Employee may send from the phone; manager decisions stay on the web. */
export const NATIVE_SHIFT_CHANGE_KINDS: readonly ShiftChangeCommand['kind'][] = ['SUBMIT_CALLOUT', 'PROPOSE_SWAP', 'ACCEPT', 'DECLINE', 'CANCEL', 'WITHDRAW', 'CANCEL_CALLOUT'];

export function shiftChangeOutcome(result: ShiftChangeResult): { status: number; body: Record<string, unknown> } {
  switch (result.status) {
    case 'completed': case 'pending': case 'closed':
      return { status: 200, body: { state: 'done', id: result.requestId, outcome: result.status } };
    case 'blocked': return { status: 422, body: { state: 'refused', reason: result.issues[0]?.code ?? 'blocked' } };
    case 'conflict': return { status: 409, body: { state: 'changed', reason: 'conflict' } };
    case 'outcome-unknown': return { status: 202, body: { state: 'unknown' } };
    default: return { status: 422, body: { state: 'refused', reason: 'unavailable' } };
  }
}
