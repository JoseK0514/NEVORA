import { Temporal } from '@js-temporal/polyfill';
import { OPEN_ENTRY_REVIEW_LIMIT_HOURS } from '@/lib/attendance/project';
import { addDays, weekStartFor } from '@/lib/date-utils';
import { parseCorrectionRequestCommand, type CorrectionRequestCommand } from '@/lib/time-corrections/validation';
import type { TimecardIssue } from '@/lib/timecards/project';
import type { TimecardItem } from '@/lib/timecards/read-model';
import { batchExclusion } from '@/lib/timecards/reviewed-batch';
import { isoInstant } from './projections';

/**
 * Timecards for the Owner's iPhone (Phase 2 Owner, Dec 7, 2026): one Monday–Sunday week of the web's own timecards
 * (readTimecards), approved one card at a time through the web's own command (mutateTimecard). Payroll stays on the web.
 *
 * `issues` are the web's codes and the only thing that blocks approval. `flags` are information for the Owner and
 * block nothing:
 * - missed_punch: a clock-out or break end is missing (the web's open_entry / open_break).
 * - long_shift: one entry lasted more than OPEN_ENTRY_REVIEW_LIMIT_HOURS (12), the web's own review limit for open time.
 * - over_hours: the week's recorded time is over the person's maximum weekly hours from their scheduling settings.
 * A "break short" flag isn't here: the web has no break-length rule to measure against (pending Jose).
 */
export type TimecardFlag = 'missed_punch' | 'long_shift' | 'over_hours';
export type TimecardBlock = 'self' | 'issues' | 'state';

const NS_PER_MINUTE = BigInt(60_000_000_000);
const LONG_SHIFT_NS = BigInt(OPEN_ENTRY_REVIEW_LIMIT_HOURS) * BigInt(60) * NS_PER_MINUTE;
const ns = (instant: string) => Temporal.Instant.from(instant).epochNanoseconds;
const minutes = (nanoseconds: string) => Number(BigInt(nanoseconds) / NS_PER_MINUTE);

export function timecardFlags(item: TimecardItem, maximumWeeklyHours: number | null): TimecardFlag[] {
  const { card } = item;
  const flags: TimecardFlag[] = [];
  if (card.issues.some(i => i === 'open_entry' || i === 'open_break')) flags.push('missed_punch');
  if (card.entries.some(e => e.endAt !== null && ns(e.endAt) - ns(e.startAt) > LONG_SHIFT_NS)) flags.push('long_shift');
  if (maximumWeeklyHours !== null && minutes(card.recordedNanoseconds) > maximumWeeklyHours * 60) flags.push('over_hours');
  return flags;
}

export type OwnerTimecardPerson = {
  employeeId: string; name: string;
  state: 'draft' | 'reopened' | 'needs_review' | 'approved' | 'finalized';
  revision: number; sourceHash: string;
  recordedMinutes: number; breakMinutes: number; maximumWeeklyHours: number | null;
  issues: TimecardIssue[]; flags: TimecardFlag[];
  /** Why "Approve" isn't offered: an issue to fix first or already decided. Null when it is. */
  blockedBy: TimecardBlock | null;
  pendingCorrections: number;
  ownChange?: true;
  entries: {
    id: string; startAt: string; endAt: string | null; locationId: string; locationName: string; positionName: string | null;
    /** Already changed by an approved fix: only the web changes it again. A recorded entry can get "Fix time". */
    adjusted: boolean; recordedOffline?: true; breaks: { id: string; name: string; startAt: string; endAt: string | null }[];
  }[];
};

export function projectOwnerTimecard(item: TimecardItem, actorId: string, maximumWeeklyHours: number | null): OwnerTimecardPerson {
  const { card } = item;
  return {
    employeeId: card.employeeId, name: card.employeeName,
    state: item.state.toLowerCase() as OwnerTimecardPerson['state'],
    revision: item.revision, sourceHash: item.sourceHash,
    recordedMinutes: minutes(card.recordedNanoseconds), breakMinutes: minutes(card.breakNanoseconds), maximumWeeklyHours,
    issues: card.issues, flags: timecardFlags(item, maximumWeeklyHours),
    blockedBy: batchExclusion(item, actorId, 'APPROVE', true),
    pendingCorrections: card.pendingCorrections,
    ...(item.history.at(0)?.ownChange ? { ownChange: true as const } : {}),
    entries: card.entries.map(e => ({
      // ISO 8601 UTC with milliseconds, the one form the app reads (raw punches can carry microseconds).
      id: e.id, startAt: isoInstant(e.startAt), endAt: isoInstant(e.endAt), locationId: e.locationId, locationName: e.locationName,
      positionName: e.positionName, adjusted: e.sourceKind === 'ADJUSTMENT',
      ...(e.recordedOffline ? { recordedOffline: true as const } : {}),
      breaks: e.breaks.map(b => ({ id: b.id, name: b.name, startAt: isoInstant(b.startAt), endAt: isoInstant(b.endAt) })),
    })),
  };
}

export function projectOwnerTimecardSummary(cards: readonly TimecardItem[], actorId: string) {
  const waiting = cards.filter(item => item.state !== 'APPROVED' && item.state !== 'FINALIZED');
  const ready = waiting.filter(item => batchExclusion(item, actorId, 'APPROVE', true) === null);
  return {
    ready: ready.length,
    held: waiting.length - ready.length,
    recordedMinutes: ready.reduce((total, { card }) => total + minutes(card.recordedNanoseconds), 0),
  };
}

const DATE = /^\d{4}-\d\d-\d\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID = /^[A-Za-z0-9_.:-]{1,200}$/;

/** A Monday, as the web's week (weekStartFor). Anything else isn't a week this screen shows. */
export function parseWeekStart(value: string | null): string | null | undefined {
  if (value === null) return null;
  if (!DATE.test(value)) return undefined;
  try { Temporal.PlainDate.from(value); } catch { return undefined; }
  return weekStartFor(value) === value ? value : undefined;
}
export const weekOf = (weekStart: string) => ({ startDate: weekStart, endDate: addDays(weekStart, 6) });

export type OwnerTimecardApproval = { operationId: string; employeeId: string; weekStart: string; expectedRevision: number; expectedSourceHash: string };

/** POST /owner/timecards/approve: one person, one week, bound to the revision and source the Owner looked at. */
export function parseTimecardApproval(body: unknown): OwnerTimecardApproval | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const v = body as Record<string, unknown>;
  if (Object.keys(v).some(k => !['operationId', 'employeeId', 'weekStart', 'expectedRevision', 'expectedSourceHash'].includes(k))) return null;
  if (typeof v.operationId !== 'string' || !UUID.test(v.operationId)) return null;
  if (typeof v.employeeId !== 'string' || !ID.test(v.employeeId)) return null;
  if (typeof v.weekStart !== 'string' || !parseWeekStart(v.weekStart)) return null;
  if (!Number.isSafeInteger(v.expectedRevision) || Number(v.expectedRevision) < 0) return null;
  if (typeof v.expectedSourceHash !== 'string' || !/^[a-f0-9]{32}$/.test(v.expectedSourceHash)) return null;
  return { operationId: v.operationId.toLowerCase(), employeeId: v.employeeId, weekStart: v.weekStart,
    expectedRevision: Number(v.expectedRevision), expectedSourceHash: v.expectedSourceHash };
}

export type OwnerTimeFix = { employeeId: string; command: CorrectionRequestCommand };

/**
 * POST /owner/timecards/fix: "Fix time" for someone else, the web's delegated correction. Three kinds, as on the web: a
 * clock-in/out (ENTRY_BOUNDARY), a break (BREAK_BOUNDARY), or a missing entry at a location (MISSING_ENTRY). Fixes tied
 * to a published shift or replacing an earlier fix stay on the web.
 */
export function parseTimeFix(body: unknown): OwnerTimeFix | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { employeeId, ...rest } = body as Record<string, unknown>;
  if (typeof employeeId !== 'string' || !ID.test(employeeId)) return null;
  if ('assignmentId' in rest || 'targetAdjustmentId' in rest || 'expectedBaseRevision' in rest) return null;
  try { return { employeeId, command: parseCorrectionRequestCommand(rest) }; } catch { return null; }
}
