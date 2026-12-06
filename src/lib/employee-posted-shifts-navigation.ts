import {addDays, isValidIsoDate, isValidWeekStart} from './date-utils';

export function coworkerOfferLinks(week: string, day?: string | null) {
  const validDay = day && isValidIsoDate(day) && day >= week && day <= addDays(week, 6);
  const suffix = validDay ? `&day=${day}` : '';
  return {
    schedule: `/app/schedule?week=${week}${suffix}`,
    offers: `/app/schedule?week=${week}&view=open${suffix}`,
    postings: `/app/exchange/open-shifts?week=${week}${suffix}`,
  };
}

/** Posted shifts and coworker offers are separate inventories; keep the Schedule entry that led here. */
export function postedShiftsFromSchedule(week: string, day?: string | null) {
  return `/app/exchange/open-shifts?week=${week}&from=schedule${day ? `&day=${day}` : ''}`;
}

export function postedShiftsReturn({week, from, day}: {week?: string; from?: string; day?: string}) {
  if (!week || !isValidWeekStart(week)) return {href: '/app/exchange?tab=available', toSchedule: false};
  const links = coworkerOfferLinks(week, day);
  return from === 'schedule' ? {href: links.schedule, toSchedule: true} : {href: links.offers, toSchedule: false};
}
