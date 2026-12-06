import type {ManagerAdvisorLocation} from '@/lib/owner-advisor/manager-contracts';
import type {ManagerRondoAnswer, ManagerRondoContext, ManagerRondoQuery, ManagerRondoRead, ManagerRondoWeek} from './manager-client';

type Reader = <T extends ManagerRondoContext | ManagerRondoWeek | ManagerRondoAnswer>(query: ManagerRondoQuery, signal?: AbortSignal) => Promise<ManagerRondoRead<T>>;
/** Each site is independently authorized. Never present a partial sum as All or extend a source lease. */
export async function readAllManagerLocations<T extends ManagerRondoWeek | ManagerRondoAnswer>(
  read: Reader, query: Exclude<ManagerRondoQuery, {view: 'context'}>, locations: readonly ManagerAdvisorLocation[], label: string, signal?: AbortSignal,
): Promise<ManagerRondoRead<T>> {
  const ids = [...new Set(locations.map(location => location.id))];
  if (!ids.length) return {kind: 'forbidden'};
  const results = await Promise.all(ids.map(locationId => read<T>({...query, locationId}, signal)));
  if (signal?.aborted) return {kind: 'aborted'};
  // Authorization/session failures take precedence over network failures so private details are cleared.
  for (const kind of ['session', 'forbidden', 'disabled', 'aborted', 'invalid', 'unavailable'] as const)
    if (results.some(result => result.kind === kind)) return {kind};
  const ready = results.filter((result): result is Extract<ManagerRondoRead<T>, {kind: 'ok'}> => result.kind === 'ok');
  const receivedAt = Math.max(...ready.map(result => result.receivedAt));
  const expiresAt = Math.min(...ready.map(result => result.receivedAt + result.data.validForMs));
  if (expiresAt <= receivedAt) return {kind: 'unavailable'};
  const first = ready[0].data;
  const common = {...first, location: {id: 'all', name: label}, observedAt: ready.map(result => result.data.observedAt).sort()[0], validForMs: expiresAt - receivedAt};
  if (query.view === 'answer') return {kind: 'ok', receivedAt, data: {...common, value: ready.reduce((sum, result) => sum + (result.data as ManagerRondoAnswer).value, 0)} as T};
  const weeks = ready.map(result => result.data as ManagerRondoWeek);
  const dates = weeks[0].days.map(day => day.date);
  if (weeks.some(week => week.days.length !== dates.length || week.days.some((day, index) => day.date !== dates[index]))) return {kind: 'unavailable'};
  const days = dates.map((date, index) => weeks.reduce((sum, week) => ({date,
    draftShifts: sum.draftShifts + week.days[index].draftShifts,
    publishedShifts: sum.publishedShifts + week.days[index].publishedShifts,
    releasedShifts: sum.releasedShifts + week.days[index].releasedShifts,
    scheduledMinutes: sum.scheduledMinutes + week.days[index].scheduledMinutes,
  }), {date, draftShifts: 0, publishedShifts: 0, releasedShifts: 0, scheduledMinutes: 0}));
  return {kind: 'ok', receivedAt, data: {...common, days} as T};
}
