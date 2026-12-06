import {newestLeaveDecisionFirst} from '@/lib/employee-leave-status';

/** Keep a one-day request on the newly selected day. Keep an explicit end if it is still in range. */
export function endForLeaveStart(previousStart: string, previousEnd: string, start: string) {
  return !previousEnd || previousEnd === previousStart || previousEnd < start ? start : previousEnd;
}

export function isTimeOffListFilter(filter?: string): filter is 'waiting' | 'all' | 'decided' {
  return filter === 'waiting' || filter === 'all' || filter === 'decided';
}

export function timeOffListHref(filter: string) {
  return filter === 'all' || filter === 'decided' ? `/app/requests?filter=${filter}` : '/app/requests';
}

export function timeOffNewHref(filter: string) {
  return filter === 'all' || filter === 'decided' ? `/app/requests?tab=new&filter=${filter}` : '/app/requests?tab=new';
}

export function timeOffDetailHref(id: string, filter: string) {
  const query = new URLSearchParams({requestId: id});
  if (isTimeOffListFilter(filter)) query.set('filter', filter);
  return '/app/requests?' + query;
}

type DatedRequest = { startDate: string; status: string; reviewedAt?: string | null; cancelledAt?: string | null };

/** Waiting requests come first by leave date. Completed requests follow in decision order. */
export function timeOffRows<T extends DatedRequest>(rows: readonly T[], filter: string) {
  const waiting = rows.filter(row => row.status === 'PENDING').sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (filter !== 'all' && filter !== 'decided') return waiting;
  const decided = rows.filter(row => row.status !== 'PENDING').sort(newestLeaveDecisionFirst);
  return filter === 'all' ? [...waiting, ...decided] : decided;
}
