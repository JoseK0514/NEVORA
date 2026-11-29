import {Temporal} from '@js-temporal/polyfill';
import {addDays, weekStartFor} from './date-utils';
import type {EmployeeTimeReady} from './employee-time';
import {overlapNanoseconds, timecardDayBoundaries} from './timecards/project';

type WeekEntry = {id: string; clockInAt: string; clockOutAt: string | null; elapsedSeconds: number; breakSeconds: number};
const ns = (at: string) => Temporal.Instant.from(at).epochNanoseconds;
const wholeSeconds = (duration: bigint) => Number(duration / BigInt(1_000_000_000));

/** Raw punches from the tablet. Weekly rows are clipped for display. Their IDs still open the complete original punch. */
export function recordedWeek(data: EmployeeTimeReady) {
  const weekStart = weekStartFor(data.date), weekEnd = addDays(weekStart, 6);
  const boundaries = data.weekBoundaries ?? timecardDayBoundaries({startDate: weekStart, endDate: weekEnd}, data.timeZone);
  const cuts = boundaries.map(day => ns(day.at)), first = cuts[0], after = cuts[cuts.length - 1];
  const observed = ns(data.observedAt);
  const byId = new Map([...data.recent.entries, ...data.today.entries].map(entry => [entry.id, entry]));
  const week: WeekEntry[] = [];
  const daily = new Map<string, bigint>();
  let worked = BigInt(0), breaks = BigInt(0);
  for (const entry of byId.values()) {
    const left = ns(entry.clockInAt), right = entry.clockOutAt ? ns(entry.clockOutAt) : observed;
    // Include a fresh clock-in with zero elapsed time, but exclude a prior shift ending exactly at midnight.
    if (left >= after || right < first || (right === first && left < first)) continue;
    const duration = overlapNanoseconds(left, right, first, after);
    const pause = entry.breaks.reduce((sum, item) => sum + overlapNanoseconds(ns(item.startAt), item.endAt ? ns(item.endAt) : observed, first, after), BigInt(0));
    week.push({id: entry.id, clockInAt: left < first ? boundaries[0].at : entry.clockInAt,
      clockOutAt: right > after ? boundaries[boundaries.length - 1].at : entry.clockOutAt,
      elapsedSeconds: wholeSeconds(duration), breakSeconds: wholeSeconds(pause)});
    worked += duration;
    breaks += pause;
    for (let i = 0; i < cuts.length - 1; i++) {
      const part = overlapNanoseconds(left, right, cuts[i], cuts[i + 1]);
      if (part > 0) daily.set(boundaries[i].date, (daily.get(boundaries[i].date) ?? BigInt(0)) + part);
    }
  }
  week.sort((a, b) => Temporal.Instant.compare(a.clockInAt, b.clockInAt) || a.id.localeCompare(b.id));
  // Earlier entries cannot extend beyond the oldest retained clock-in in this validated, nonoverlapping history.
  const oldest = data.recent.entries.reduce<bigint | null>((min, entry) => {
    const at = ns(entry.clockInAt);
    return min === null || at < min ? at : min;
  }, null);
  const partial = data.recent.entries.length < data.recent.total && (oldest === null || oldest > first);
  const dailyMinutes = new Map([...daily].map(([date, duration]) => [date, Math.floor(wholeSeconds(duration) / 60)]));
  return {weekStart, weekEnd, week, partial, worked: wholeSeconds(worked), breaks: wholeSeconds(breaks), dailyMinutes};
}
