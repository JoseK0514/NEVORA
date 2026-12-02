import {Temporal} from '@js-temporal/polyfill';
import type {PeriodReports} from './project';
import {recordedByEmployeeDay} from './recorded-days';
import {weekStart} from './scheduled-days';

/* Wave 2 (Dec 2, 2026; findings 18 and 54): recorded time against the published plan, from the report Insights already
 * reads (no new read). Day by day: each day's recorded time (each card's captured calendar) against that day's published
 * time (`scheduledByDay`, split at the workplace's midnight). Only days that are over are compared, so "This week so far"
 * never counts today's later shifts as time not worked; a period that has ended is compared whole and matches the printed
 * report's "Scheduled vs recorded" table. A difference is given only when every compared day has a published plan whose
 * times can be read. Otherwise the reason is returned, never a zero or a guessed difference. Late clock-ins are not
 * counted here (Jose, Dec 2: not until the early clock-in rule has shipped and been checked). */

export type PlanGap =
  /** Recorded time against the plan, in whole minutes (0 is "on plan"). */
  | {state: 'over' | 'under' | 'on'; minutes: number}
  /** A compared day's week has no published schedule. */
  | {state: 'unpublished'}
  /** A compared day holds a shift whose time can't be read. */
  | {state: 'unconfirmed'}
  /** The daily figures couldn't be read (an older payload, or days that don't add up). */
  | {state: 'unavailable'}
  /** No day of the period is over yet (this week, on its first day). */
  | {state: 'not_yet'}
  /** Nothing scheduled and nothing recorded on the compared days. */
  | {state: 'empty'};

export type PersonPlanGap = {employeeId: string; name: string | null; recordedNanoseconds: string; gap: PlanGap};
export type PlanComparison = {
  /** 'period': every day of the period is over. 'yesterday': the period runs to today; today and later are left out. */
  through: 'period' | 'yesterday';
  total: PlanGap;
  /** One row per person with recorded or scheduled time on the compared days, by name. Empty when no day can be compared. */
  people: PersonPlanGap[];
};

/** A gap that carries a difference (over, under or on plan). */
export const isCompared = (gap: PlanGap): gap is Extract<PlanGap, {minutes: number}> => 'minutes' in gap;

function gapOf(recorded: bigint, planned: bigint): PlanGap {
  if (recorded === BigInt(0) && planned === BigInt(0)) return {state: 'empty'};
  const difference = recorded - planned;
  const minutes = Number((difference < BigInt(0) ? -difference : difference) / BigInt(60_000_000_000));
  return {state: minutes === 0 ? 'on' : difference > BigInt(0) ? 'over' : 'under', minutes};
}

/** The workplace's date at the report's observation. */
function observedDate(report: Pick<PeriodReports, 'observedAt' | 'timeZone'>): string | null {
  try { return Temporal.Instant.from(report.observedAt).toZonedDateTimeISO(report.timeZone).toPlainDate().toString(); } catch { return null; }
}

export function planComparison(report: PeriodReports): PlanComparison {
  const today = observedDate(report);
  const finished = today !== null && report.period.endDate < today;
  const through = finished ? 'period' : 'yesterday';
  const none = (total: PlanGap): PlanComparison => ({through, total, people: []});
  if (today === null) return none({state: 'unavailable'});
  const days: string[] = [];
  try {
    for (let day = Temporal.PlainDate.from(report.period.startDate); Temporal.PlainDate.compare(day, Temporal.PlainDate.from(report.period.endDate)) <= 0 && day.toString() < today; day = day.add({days: 1})) days.push(day.toString());
  } catch { return none({state: 'unavailable'}); }
  if (!days.length) return none({state: 'not_yet'});
  const source = report.scheduledByDay;
  if (!source || source.basis !== 'latest_published_elapsed_v1' || !Array.isArray(source.rows)) return none({state: 'unavailable'});
  const missing = new Set(report.planCoverage?.unpublishedWeeks ?? []);
  if (days.some(day => missing.has(weekStart(day)))) return none({state: 'unpublished'});
  const recorded = recordedByEmployeeDay(report);
  if (!recorded) return none({state: 'unavailable'});

  const wanted = new Set(days);
  const planned = new Map<string, bigint>(), unreadable = new Set<string>();
  for (const row of source.rows) {
    if (!wanted.has(row.date)) continue;
    if (row.scheduledNanoseconds === null || row.unresolvedScheduleCount > 0 || !/^\d+$/.test(row.scheduledNanoseconds)) { unreadable.add(row.employeeId); continue; }
    planned.set(row.employeeId, (planned.get(row.employeeId) ?? BigInt(0)) + BigInt(row.scheduledNanoseconds));
  }
  const names = new Map(report.cards.map(item => [item.card.employeeId, item.card.employeeName]));
  const periodRecorded = new Map(report.hoursByEmployee.map(row => [row.id, row.recordedNanoseconds]));
  const ids = [...new Set([...recorded.keys(), ...planned.keys(), ...unreadable])];
  let totalRecorded = BigInt(0), totalPlanned = BigInt(0);
  const people = ids.map((employeeId): PersonPlanGap => {
    const worked = days.reduce((sum, day) => sum + (recorded.get(employeeId)?.get(day) ?? BigInt(0)), BigInt(0));
    const plan = planned.get(employeeId) ?? BigInt(0);
    totalRecorded += worked; totalPlanned += plan;
    return {employeeId, name: names.get(employeeId) ?? null, recordedNanoseconds: periodRecorded.get(employeeId) ?? '0',
      gap: unreadable.has(employeeId) ? {state: 'unconfirmed'} : gapOf(worked, plan)};
  }).filter(person => person.gap.state !== 'empty')
    .sort((a, b) => (a.name ?? '￿').localeCompare(b.name ?? '￿') || a.employeeId.localeCompare(b.employeeId));
  const total: PlanGap = unreadable.size ? {state: 'unconfirmed'} : gapOf(totalRecorded, totalPlanned);
  // Nothing planned or recorded before today says nothing about today or later days (a business closed Mondays, say),
  // so a running period waits for today instead of reading "Nothing scheduled".
  return {through, total: total.state === 'empty' && through === 'yesterday' ? {state: 'not_yet'} : total, people};
}
