import {rosterReturnHref} from '@/lib/scheduling/roster-return';

/** Defaults are convenience only; the posting action still checks current authority. */
export function postingContext(value: unknown, locations: readonly {id: string}[]): {date?: string; locationId?: string} {
  const href = rosterReturnHref(value);
  if (!href) return {};
  const query = new URLSearchParams(href.split('?')[1]);
  const location = query.get('location');
  return {
    date: query.get('day') ?? query.get('week')!,
    locationId: locations.find(item => item.id === location)?.id,
  };
}
