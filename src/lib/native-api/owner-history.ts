import type { CalloutRecord } from '@/lib/data/callouts';
import type { ExchangeRecord, ExchangeShift } from '@/lib/data/exchanges';
import type { TimeOffListItem } from '@/lib/data/requests';
import { isoInstant } from './projections';

/**
 * Decided history for the Owner (GET /owner/history): requests that are no longer waiting, from the web's own reads
 * (the time-off decided lists and the shift-change Activity tab). The phone searches it by person and type. Private
 * notes stay out: a can't-work note, a time-off reason and a decline note are not part of history.
 */

export type HistoryType = 'time_off' | 'swap' | 'cover' | 'cant_work';
export type HistoryOutcome = 'approved' | 'declined' | 'cancelled' | 'expired';

/** The newest time-off decisions the phone receives; older ones stay on the web. */
export const HISTORY_TIME_OFF_LIMIT = 200;

export type HistoryShift = { date: string; startTime: string; endTime: string; locationName: string; positionName: string | null };
export type HistoryItem = {
  type: HistoryType; id: string; employeeId: string; name: string; otherName: string | null;
  outcome: HistoryOutcome; requestedAt: string; decidedAt: string | null; decidedBy: string | null;
  startDate: string; endDate: string; startTime: string | null; endTime: string | null;
  shift: HistoryShift | null; otherShift: HistoryShift | null; ownChange?: true;
};

const newestFirst = (a: HistoryItem, b: HistoryItem) =>
  (b.decidedAt ?? b.requestedAt).localeCompare(a.decidedAt ?? a.requestedAt) || a.id.localeCompare(b.id);

/** Approved, declined and cancelled time off, once each (the web's declined list also carries cancellations made by
 * someone else), newest decision first, at most HISTORY_TIME_OFF_LIMIT. */
export function projectTimeOffHistory(items: TimeOffListItem[]): { items: HistoryItem[]; more: boolean } {
  const byId = new Map<string, HistoryItem>();
  for (const item of items) {
    if (item.status === 'PENDING' || byId.has(item.id)) continue;
    const cancelled = item.status === 'CANCELLED';
    byId.set(item.id, {
      type: 'time_off', id: item.id, employeeId: item.employeeId, name: item.employeeName, otherName: null,
      outcome: item.status === 'APPROVED' ? 'approved' : cancelled ? 'cancelled' : 'declined',
      requestedAt: isoInstant(item.createdAt), decidedAt: isoInstant(cancelled ? item.cancelledAt ?? item.reviewedAt : item.reviewedAt),
      // A withdrawal names nobody: the person withdrew their own request.
      decidedBy: cancelled ? (item.withdrawnByEmployee ? null : item.cancelledByName ?? null) : item.reviewerName ?? null,
      startDate: item.startDate, endDate: item.endDate, startTime: item.startTime ?? null, endTime: item.endTime ?? null,
      shift: null, otherShift: null, ...(item.ownChange ? { ownChange: true as const } : {}),
    });
  }
  const all = [...byId.values()].sort(newestFirst);
  return { items: all.slice(0, HISTORY_TIME_OFF_LIMIT), more: all.length > HISTORY_TIME_OFF_LIMIT };
}

const place = (s: ExchangeShift): HistoryShift => ({
  date: s.date, startTime: s.startTime, endTime: s.endTime, locationName: s.locationName, positionName: s.positionName ?? null,
});
const exchangeOutcome: Partial<Record<ExchangeRecord['status'], HistoryOutcome>> = {
  APPROVED: 'approved', DENIED: 'declined', CANCELLED: 'cancelled', EXPIRED: 'expired',
};
const calloutOutcome: Partial<Record<CalloutRecord['status'], HistoryOutcome>> = {
  APPROVED: 'approved', DENIED: 'declined', CANCELLED: 'cancelled',
};

/** The web's Activity tab: finished swaps and cover requests, then can't-work reports. `decidedAt` is the last event
 * the web's history recorded for the request, when it could be read. */
export function projectShiftChangeHistory(exchanges: ExchangeRecord[], callouts: CalloutRecord[], decided: Map<string, string | null>): HistoryItem[] {
  const items: HistoryItem[] = [];
  for (const e of exchanges) {
    const outcome = exchangeOutcome[e.status];
    if (!outcome) continue;
    items.push({
      type: e.kind === 'SWAP' ? 'swap' : 'cover', id: e.id, employeeId: e.requestedByEmployeeId, name: e.requestedByName,
      otherName: e.targetEmployeeName ?? null, outcome, requestedAt: isoInstant(e.createdAt), decidedAt: isoInstant(decided.get(e.id) ?? null),
      decidedBy: null, startDate: e.sourceShift.date, endDate: e.sourceShift.date, startTime: null, endTime: null,
      shift: place(e.sourceShift), otherShift: e.targetShift ? place(e.targetShift) : null,
    });
  }
  for (const c of callouts) {
    const outcome = calloutOutcome[c.status];
    if (!outcome) continue;
    items.push({
      type: 'cant_work', id: c.id, employeeId: c.employeeId, name: c.employeeName, otherName: null, outcome,
      requestedAt: isoInstant(c.createdAt), decidedAt: isoInstant(decided.get(c.id) ?? null), decidedBy: null,
      startDate: c.date, endDate: c.date, startTime: null, endTime: null,
      shift: { date: c.date, startTime: c.startTime, endTime: c.endTime, locationName: c.locationName, positionName: null },
      otherShift: null,
    });
  }
  return items.sort(newestFirst);
}
