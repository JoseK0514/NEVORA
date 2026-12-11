/**
 * Native Employee API v1: Time (hours) and Availability. Each projection copies named fields out of the web's own
 * reads (readEmployeeHours, readEmployeePlanning), so view authorities and raw rows never reach the phone. Hours are
 * recorded intervals with breaks shown separately, never deducted, and there is no overtime, exactly like the web.
 * Pure; covered by hours.test.ts.
 */
import type { EmployeeHoursSnapshot, HoursCorrectionResult, HoursDecision } from '@/lib/employee-hours';
import type { EmployeeTimeEntry } from '@/lib/employee-time';
import type { EmployeePlanningSnapshot, PlanningHours } from '@/lib/employee-planning';
import { planningChangedDays } from '@/lib/employee-planning';
import { isValidWeekStart } from '@/lib/date-utils';
import { isoInstant } from './projections';

export type NativeBreak = { id: string; name: string | null; startAt: string; endAt: string | null };
export type NativeHoursEntry = {
  id: string; locationId: string | null; locationName: string; startAt: string; endAt: string | null;
  seconds: number; breakSeconds: number; breaks: NativeBreak[]; corrected: boolean; canFix: boolean; recordedOffline?: true;
};
export type NativeHoursNow =
  | { state: 'ready'; timeZone: string; date: string; current: NativeHoursEntry | null; todaySeconds: number; todayBreakSeconds: number }
  | { state: 'unavailable' };
export type NativeHoursWeek =
  | { state: 'ready'; timeZone: string; start: string; end: string; status: 'NONE' | 'DRAFT' | 'APPROVED' | 'FINALIZED' | 'REOPENED' | 'NEEDS_REVIEW';
      seconds: number; breakSeconds: number; pendingCorrections: number; entries: NativeHoursEntry[] }
  | { state: 'unavailable' };
export type NativeCorrection = {
  id: string; kind: 'ENTRY_BOUNDARY' | 'BREAK_BOUNDARY' | 'MISSING_ENTRY'; status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string; locationName: string; breakName: string | null;
  originalStartAt: string | null; originalEndAt: string | null; proposedStartAt: string; proposedEndAt: string; reason: string;
  decidedAt: string | null; decidedBy: string | null; note: string | null;
};
export type NativeCorrections =
  | { state: 'ready'; timeZone: string; basis: string; locations: { id: string; name: string }[]; waiting: NativeCorrection[]; decided: NativeCorrection[] }
  | { state: 'unavailable' };
export type NativeAvailability =
  | { state: 'ready'; enabled: boolean; timeZone: string; selection: string; basis: string; windows: PlanningHours[];
      deadline: string | null; submitted: boolean; locked: boolean; nextWeek: string }
  | { state: 'unavailable' };

const wholeSeconds = (nanoseconds: string) => Number(BigInt(nanoseconds) / BigInt(1_000_000_000));
const seconds = (from: string, to: string | null, now: string) => Math.max(0, Math.floor((Date.parse(to ?? now) - Date.parse(from)) / 1000));

function liveEntry(e: EmployeeTimeEntry): NativeHoursEntry {
  return {
    id: e.id, locationId: null, locationName: e.locationName, startAt: isoInstant(e.clockInAt), endAt: isoInstant(e.clockOutAt),
    seconds: e.elapsedSeconds, breakSeconds: e.breakSeconds, corrected: false, canFix: false,
    ...(e.recordedOffline ? { recordedOffline: true as const } : {}),
    breaks: e.breaks.map(b => ({ id: b.id, name: b.name, startAt: isoInstant(b.startAt), endAt: isoInstant(b.endAt) })),
  };
}

/** GET /employee/hours: the shift running now and today's total. */
export function projectHoursNow(read: EmployeeHoursSnapshot): NativeHoursNow {
  if (read.state !== 'ready' || read.view !== 'records' || read.data.state !== 'ready') return { state: 'unavailable' };
  const d = read.data;
  return { state: 'ready', timeZone: read.timeZone, date: d.date, current: d.current ? liveEntry(d.current) : null,
    todaySeconds: d.today.recordedSeconds, todayBreakSeconds: d.today.breakSeconds };
}

/** Monday to Sunday, the web's timecard week. */
export function hoursWeek(start: string): { start: string; end: string } | null {
  if (!isValidWeekStart(start)) return null;
  const end = new Date(`${start}T12:00:00Z`); end.setUTCDate(end.getUTCDate() + 6);
  return { start, end: end.toISOString().slice(0, 10) };
}

/** GET /employee/hours/weeks/{monday}: one week's timecard; a week with no time is NONE with zero hours. */
export function projectHoursWeek(read: EmployeeHoursSnapshot, start: string, end: string): NativeHoursWeek {
  if (read.state !== 'ready' || read.view !== 'cards' || read.data.state !== 'ready') return { state: 'unavailable' };
  const item = read.data.cards[0];
  if (!item) return { state: 'ready', timeZone: read.timeZone, start, end, status: 'NONE', seconds: 0, breakSeconds: 0, pendingCorrections: 0, entries: [] };
  const card = item.card, now = card.observedAt;
  const entries = card.entries.map((e): NativeHoursEntry => {
    const breaks = e.breaks.map(b => ({ id: b.id, name: b.name || null, startAt: isoInstant(b.startAt), endAt: isoInstant(b.endAt) }));
    return {
      id: e.id, locationId: e.locationId, locationName: e.locationName, startAt: isoInstant(e.startAt), endAt: isoInstant(e.endAt),
      seconds: seconds(e.startAt, e.endAt, now), breakSeconds: e.breaks.reduce((n, b) => n + seconds(b.startAt, b.endAt, now), 0), breaks,
      corrected: e.sourceKind === 'ADJUSTMENT',
      ...(e.recordedOffline ? { recordedOffline: true as const } : {}),
      // The web's "Fix" targets a finished recorded punch; corrected time and a shift still running go through missed time.
      canFix: e.sourceKind === 'RECORDED' && e.endAt !== null && item.state !== 'FINALIZED',
    };
  }).sort((a, b) => a.startAt.localeCompare(b.startAt));
  return {
    state: 'ready', timeZone: read.timeZone, start, end, status: item.state,
    seconds: wholeSeconds(card.recordedNanoseconds), breakSeconds: wholeSeconds(card.breakNanoseconds),
    pendingCorrections: card.pendingCorrections, entries,
  };
}

/** GET /employee/hours/corrections: own requests split into waiting and decided, with the basis a new request needs. */
export function projectCorrections(read: EmployeeHoursSnapshot): NativeCorrections {
  if (read.state !== 'ready' || read.view !== 'corrections' || read.data.snapshot.state !== 'ready') return { state: 'unavailable' };
  const s = read.data.snapshot, decisions = new Map<string, HoursDecision>(read.data.decisions.map(d => [d.requestId, d]));
  const one = (r: (typeof s.requests)[number]): NativeCorrection => {
    const d = decisions.get(r.id);
    return {
      id: r.id, kind: r.kind as NativeCorrection['kind'], status: r.status, createdAt: isoInstant(r.createdAt),
      locationName: r.locationName, breakName: r.breakName,
      originalStartAt: isoInstant(r.originalStartAt), originalEndAt: isoInstant(r.originalEndAt),
      proposedStartAt: isoInstant(r.proposedStartAt), proposedEndAt: isoInstant(r.proposedEndAt), reason: r.reason,
      decidedAt: d ? isoInstant(d.at) : null, decidedBy: d?.by ?? null, note: d?.note ?? null,
    };
  };
  return {
    state: 'ready', timeZone: read.timeZone, basis: read.data.basis, locations: s.locations.map(l => ({ id: l.id, name: l.name })),
    waiting: s.requests.filter(r => r.status === 'PENDING').map(one).sort((a, b) => a.proposedStartAt.localeCompare(b.proposedStartAt)),
    decided: s.requests.filter(r => r.status !== 'PENDING').map(one).sort((a, b) => (b.decidedAt ?? b.createdAt).localeCompare(a.decidedAt ?? a.createdAt)),
  };
}

/** Correction outcomes in the shared native command vocabulary. A retry with the same operationId is idempotent. */
export function correctionOutcome(result: HoursCorrectionResult): { status: number; body: Record<string, unknown> } {
  switch (result.status) {
    case 'recorded': return { status: 200, body: { state: 'done', id: result.requestId } };
    case 'conflict': return { status: 409, body: { state: 'changed', reason: 'conflict' } };
    case 'blocked': return result.reason === 'stale_source'
      ? { status: 409, body: { state: 'changed', reason: 'stale_source' } }
      : { status: 422, body: { state: 'refused', reason: result.reason } };
    case 'invalid': return { status: 400, body: { state: 'invalid' } };
    case 'denied': return { status: 422, body: { state: 'refused', reason: 'denied' } };
    default: return { status: 202, body: { state: 'unknown' } };
  }
}

/** GET /employee/availability/{normal|monday}: the web's planning read without its authority. */
export function projectAvailability(read: EmployeePlanningSnapshot): NativeAvailability {
  if (read.state !== 'ready' || read.view !== 'availability') return { state: 'unavailable' };
  const d = read.data;
  return { state: 'ready', enabled: read.enabled, timeZone: read.timeZone, selection: read.selection, basis: d.basis,
    windows: [...d.windows].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)),
    deadline: d.deadline, submitted: d.submitted, locked: d.locked, nextWeek: d.nextWeek };
}

/**
 * POST /employee/availability/{selection} {basis, windows, confirmEmpty}: the web's availability command. The days that
 * changed are worked out here against the read the app saw (same basis), so the phone can't misstate them.
 */
export function availabilityCommand(selection: string, body: unknown, seen: NativeAvailability) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (Object.keys(b).sort().join() !== 'basis,confirmEmpty,windows' || typeof b.basis !== 'string' || typeof b.confirmEmpty !== 'boolean' || !Array.isArray(b.windows)) return null;
  if (seen.state !== 'ready' || seen.basis !== b.basis) return { kind: 'availability' as const, selection, basis: b.basis, windows: b.windows as PlanningHours[], changedDays: [0, 1, 2, 3, 4, 5, 6], confirmEmpty: b.confirmEmpty };
  return { kind: 'availability' as const, selection, basis: b.basis, windows: b.windows as PlanningHours[],
    changedDays: planningChangedDays(seen.windows, b.windows as PlanningHours[], b.confirmEmpty), confirmEmpty: b.confirmEmpty };
}
