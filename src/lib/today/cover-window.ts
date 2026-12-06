import { weekStartFor } from "@/lib/date-utils";
import { rosterHref, withRosterReturn } from "@/lib/scheduling/roster-return";

/** Missed clock-in (Jose, Dec 2, 2026, finding 14): "Find someone to cover" offers the rest of a shift that started with
 * no clock-in. The cover runs from now (rounded up to the next 5 minutes, so it never starts in the past) or from the
 * shift's start when it hasn't started, to the shift's end, in business-local wall time. A shift with less than
 * `MIN_COVER_MINUTES` left offers no cover. The first person's shift is left as it is: nothing is recorded as an
 * absence, and the owner decides on the timecard. */
export const COVER_ROUND_MINUTES = 5;
export const MIN_COVER_MINUTES = 15;
const MINUTE = 60_000;

export type CoverWindow = {
  /** Business-local date the cover starts on (a cover after midnight on an overnight shift starts on the next day). */
  date: string;
  weekStart: string;
  /** "HH:MM", business-local; an end at or before the start ends on the next day, as a stored overnight shift does. */
  startTime: string;
  endTime: string;
  startAt: string;
  endAt: string;
};

function local(at: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(at));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? "";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

export function coverWindow(shift: { startAt: string; endAt: string }, now: number, timeZone: string): CoverWindow | null {
  const start = Date.parse(shift.startAt), end = Date.parse(shift.endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(now) || end <= start || now >= end) return null;
  const step = COVER_ROUND_MINUTES * MINUTE;
  const from = now <= start ? start : Math.ceil(now / step) * step;
  if (end - from < MIN_COVER_MINUTES * MINUTE) return null;
  try {
    const first = local(from, timeZone), last = local(end, timeZone);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(first.date) || !/^\d{2}:\d{2}$/.test(first.time) || !/^\d{2}:\d{2}$/.test(last.time)) return null;
    return { date: first.date, weekStart: weekStartFor(first.date), startTime: first.time, endTime: last.time,
      startAt: new Date(from).toISOString(), endAt: new Date(end).toISOString() };
  } catch { return null; }
}

/** The Schedule day the cover belongs to, which the Find cover page and the hours editor come back to. */
export function coverReturnHref(window: CoverWindow, locationId: string) {
  return rosterHref(window.weekStart, locationId, window.date);
}

/** The existing Find cover page for the same hours, place and position (a location-limited Manager's way to cover, and
 * the link when the sheet can't read who can work). */
export function coverFindHref(window: CoverWindow, locationId: string, positionId?: string | null) {
  const query = new URLSearchParams({ week: window.weekStart, date: window.date, start: window.startTime, end: window.endTime, locationId });
  if (positionId) query.set("positionId", positionId);
  return withRosterReturn(`/app/schedule/coverage?${query}`, coverReturnHref(window, locationId));
}
