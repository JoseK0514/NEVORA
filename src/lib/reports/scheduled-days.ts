import {Temporal} from '@js-temporal/polyfill';
import {minutesFromNanoseconds} from '../duration-format';
import type {PeriodReports} from './project';

/* Phase 4 (U09): scheduled time per day for Reports' "Hours by day", from `PeriodReports.scheduledByDay` and nothing
 * else (and `planCoverage.unpublishedWeeks`). The rows are sparse: a day in a published week with no row has no shifts
 * and is "Nothing scheduled", never a zero. A day whose own Monday-to-Sunday week has no publication is "unpublished",
 * whatever the week before it holds. A row whose time is null for any other reason (a shift whose local start or end
 * is ambiguous or invalid) is "Scheduled time not available". Minutes are the server's elapsed time, already split at the workplace's midnight, so
 * an overnight shift counts on both days and a daylight-saving day keeps its real length (23 or 25 hours); nothing is
 * recomputed from clock times here. This is the latest published plan, not hours worked and not pay. */
export type DaySchedule =
  | {state: 'scheduled'; minutes: number}
  /** The day's week is published and has no shift that day: not an observed zero. */
  | {state: 'none'}
  /** The day's own week has no published schedule. */
  | {state: 'unpublished'}
  /** A row exists but its time can't be given. */
  | {state: 'unconfirmed'};

/** Null when the report carries no usable daily schedule (an older payload, or a basis this screen doesn't know):
 * the chart then draws no scheduled bars and says nothing about the schedule. */
/** The Monday that starts a date's week (the weeks schedules are published in). */
export function weekStart(date: string): string {
  const day = Temporal.PlainDate.from(date);
  return day.subtract({days: day.dayOfWeek - 1}).toString();
}

/** The unpublished weeks that hold any of `dates`, in order, each as its Monday and Sunday. */
export function unpublishedWeeks(report: Partial<Pick<PeriodReports, 'planCoverage'>>, dates: readonly string[]): {start: string; end: string}[] {
  const missing = new Set(report.planCoverage?.unpublishedWeeks ?? []);
  return [...new Set(dates.map(weekStart))].filter(start => missing.has(start)).sort()
    .map(start => ({start, end: Temporal.PlainDate.from(start).add({days: 6}).toString()}));
}

export function scheduledDays(report: Pick<PeriodReports, 'scheduledByDay'> & Partial<Pick<PeriodReports, 'planCoverage'>>, dates: readonly string[]): Map<string, DaySchedule> | null {
  const source = report.scheduledByDay;
  if (!source || source.basis !== 'latest_published_elapsed_v1' || (source.state !== 'complete' && source.state !== 'unpublished') || !Array.isArray(source.rows)) return null;
  const totals = new Map<string, {minutes: number; unknown: boolean}>();
  for (const row of source.rows) {
    const day = totals.get(row.date) ?? {minutes: 0, unknown: false};
    const minutes = row.scheduledNanoseconds === null || row.unresolvedScheduleCount > 0 ? null : minutesFromNanoseconds(row.scheduledNanoseconds);
    if (minutes === null) day.unknown = true; else day.minutes += minutes;
    totals.set(row.date, day);
  }
  const missing = new Set(report.planCoverage?.unpublishedWeeks ?? []);
  return new Map(dates.map(date => {
    const day = totals.get(date);
    if (missing.has(weekStart(date))) return [date, {state: 'unpublished'}] as [string, DaySchedule];
    return [date, !day ? {state: 'none'} : day.unknown ? {state: 'unconfirmed'} : {state: 'scheduled', minutes: day.minutes}] as [string, DaySchedule];
  }));
}
