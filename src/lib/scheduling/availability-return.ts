import { isValidWeekStart } from '../date-utils';

/** Navigation context only. The deadline remains a workspace-week write. */
export type AvailabilityFilter = 'all' | 'missing' | 'submitted';
export function availabilityHref(week: string, location?: string, fromSchedule = false, byPerson = false, employeeId?: string, filter?: AvailabilityFilter) {
  const query = new URLSearchParams({ week });
  if (location) query.set('location', location);
  if (fromSchedule) query.set('from', 'schedule');
  if (fromSchedule && byPerson) query.set('by', 'person');
  if (employeeId) query.set('employeeId', employeeId);
  if (filter) query.set('filter', filter);
  return `/app/availability?${query}`;
}

/** Reject other destinations, extra parameters and a different week's editor. */
export function availabilityReturnHref(value: unknown, week: string) {
  const prefix = '/app/availability?';
  if (typeof value !== 'string' || !value.startsWith(prefix) || value.length > 1200 || !isValidWeekStart(week)) return undefined;
  const query = new URLSearchParams(value.slice(prefix.length));
  const location = query.get('location'), employeeId = query.get('employeeId');
  if (query.get('week') !== week || (location && location.length > 200) || (employeeId && employeeId.length > 200)) return undefined;
  const filter = query.get('filter');
  if (filter && !['all', 'missing', 'submitted'].includes(filter)) return undefined;
  return availabilityHref(week, location ?? undefined, query.get('from') === 'schedule', query.get('by') === 'person', employeeId ?? undefined, (filter || undefined) as AvailabilityFilter | undefined) === value ? value : undefined;
}
