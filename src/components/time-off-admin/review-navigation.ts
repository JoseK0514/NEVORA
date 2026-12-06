import { inboxFilter } from '@/lib/action-center/inbox';

type Origin = { from: 'home' | 'inbox' | 'requests'; filter: string; item?: string };
type Query = Record<string, string | string[] | undefined>;
const requestId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(value);
const reviewItem = (value: unknown): value is string => typeof value === 'string' && /^[A-Z_]{1,40}:[A-Za-z0-9_.-]{1,120}$/.test(value);

/** A fixed internal destination and structured return context; never accepts an arbitrary return URL. */
export function balanceFromReviewHref(employeeId: string, id: string, origin: Origin) {
  const query = new URLSearchParams({ reviewRequest: id, reviewFrom: origin.from, reviewFilter: inboxFilter(origin.filter) });
  if (reviewItem(origin.item)) query.set('reviewItem', origin.item);
  return `/app/employees/${encodeURIComponent(employeeId)}/time-off?${query}#pto-balances`;
}

export function reviewFromBalanceHref(query: Query): string | null {
  if (!requestId(query.reviewRequest)) return null;
  const from = query.reviewFrom === 'home' || query.reviewFrom === 'inbox' ? query.reviewFrom : 'requests';
  const params = new URLSearchParams({ tab: 'pending', requestId: query.reviewRequest, from, filter: inboxFilter(query.reviewFilter) });
  if (reviewItem(query.reviewItem)) params.set('item', query.reviewItem);
  return `/app/requests?${params}`;
}
