import {addDays, isValidIsoDate, isValidWeekStart} from './date-utils';

/** Posted shifts and coworker offers are separate inventories; keep the Schedule entry that led here. */
export function postedShiftsFromSchedule(week: string, day?: string | null) {
  return `/app/exchange/open-shifts?week=${week}&from=schedule${day ? `&day=${day}` : ''}`;
}

export function postedShiftsReturn({week, from, day}: {week?: string; from?: string; day?: string}) {
  if (!week || !isValidWeekStart(week)) return {href: '/app/exchange?tab=available', toSchedule: false};
  if (from !== 'schedule') return {href: `/app/schedule?week=${week}&view=open`, toSchedule: false};
  const selected = day && isValidIsoDate(day) && day >= week && day <= addDays(week, 6);
  return {href: `/app/schedule?week=${week}${selected ? `&day=${day}` : ''}`, toSchedule: true};
}
