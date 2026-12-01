import {addDays, isValidIsoDate, isValidWeekStart} from './date-utils';

type Tool = 'calendar' | 'device-alerts';
type Param = string | string[] | undefined;
type ScheduleParams = {week?: Param; day?: Param; view?: Param; intent?: Param};
export type AccountToolParams = ScheduleParams & {from?: Param};

const origins = {
  profile: {href: '/app/profile', label: 'Profile'},
  more: {href: '/app/more', label: 'More'},
  notifications: {href: '/app/notifications', label: 'Notifications'},
  home: {href: '/app', label: 'Home'},
  time: {href: '/app/my-time', label: 'Time'},
  pay: {href: '/app/my-pay', label: 'Pay'},
  requests: {href: '/app/requests/hub', label: 'Requests'},
  schedule: {href: '/app/schedule', label: 'Schedule'},
  exchange: {href: '/app/exchange?tab=available', label: 'Pick up and swap'},
} as const;
type Origin = keyof typeof origins;

function scheduleContext({week, day, view, intent}: ScheduleParams) {
  const params = new URLSearchParams();
  if (typeof week === 'string' && isValidWeekStart(week)) {
    params.set('week', week);
    if (typeof day === 'string' && isValidIsoDate(day) && day >= week && day <= addDays(week, 6)) params.set('day', day);
  }
  if (view === 'open') params.set('view', 'open');
  else if (intent === 'swap') params.set('intent', 'swap');
  return params;
}

export function accountToolFromSchedule(tool: Tool, schedule: ScheduleParams) {
  const suffix = scheduleContext(schedule).toString();
  return `/app/profile/${tool}?from=schedule${suffix ? '&' + suffix : ''}`;
}

/** The account menu can appear on every page. Carry only destinations whose return state we can reconstruct. */
export function accountToolFromMenu(tool: Tool, pathname: string | null, query: Pick<URLSearchParams, 'get'> | null) {
  if (pathname === origins.schedule.href) {
    const value = (key: string) => query?.get(key) ?? undefined;
    return accountToolFromSchedule(tool, {week: value('week'), day: value('day'), view: value('view'), intent: value('intent')});
  }
  const path = pathname === '/app/exchange' && query?.get('tab') === 'available' ? origins.exchange.href : pathname;
  const name = Object.entries(origins).find(([, source]) => source.href === path)?.[0];
  return `/app/profile/${tool}${name ? '?from=' + name : ''}`;
}

/** Back to Profile lands on the row that opened the page: Profile focuses `#profile-…` (or its phone screen's `b-profile-…`). */
const profileRows: Record<Tool, string> = {calendar: '#profile-calendar-link', 'device-alerts': '#profile-alerts-link'};

export function accountToolReturn(tool: Tool, params: AccountToolParams) {
  const {from} = params;
  const origin: Origin = typeof from === 'string' && Object.hasOwn(origins, from)
    ? from as Origin : tool === 'calendar' ? 'more' : 'notifications';
  const query = origin === 'schedule' ? scheduleContext(params).toString() : '';
  return {href: origins[origin].href + (query ? '?' + query : '') + (origin === 'profile' ? profileRows[tool] : ''), label: origins[origin].label};
}
