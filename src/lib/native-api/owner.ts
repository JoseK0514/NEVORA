import type { CalloutRecord } from '@/lib/data/callouts';
import type { ExchangeRecord, ExchangeShift } from '@/lib/data/exchanges';
import type { TimeOffListItem } from '@/lib/data/requests';
import type { ShiftChangeCommand } from '@/lib/shift-changes/types';
import type { ManagerCorrectionItem } from '@/lib/time-corrections/read-model';
import type { Today, TodayShift } from '@/lib/today/project';

/**
 * The Owner's native views of the web's own reads. Nothing here decides who may act: the web services that produce
 * these records, and the services that take the decisions, keep every permission, revision and lifecycle rule. These
 * functions only choose the fields the iPhone shows.
 */

export type Section<T> = { state: 'ready'; items: T[] } | { state: 'unavailable' };

/** Instants go to the phone as ISO 8601. Some reads carry Postgres text (`2026-12-05 11:55:47.354+00`), which the
 * web's Date.parse accepts and Swift's ISO 8601 decoder doesn't. */
function instant(value: string): string;
function instant(value: string | null | undefined): string | null;
function instant(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : value;
}

/** Today: who is working now and who missed a clock-in, from the same read as the web's Today. */
export function projectOwnerToday(today: Extract<Today, { state: 'ready' }>) {
  const shift = (s: TodayShift) => {
    const elapsed = Math.floor((Date.parse(today.observedAt) - Date.parse(s.startAt)) / 60_000);
    return {
      id: s.id, employeeId: s.employeeId, employeeName: s.employeeName, locationName: s.locationName,
      positionName: s.positionName ?? null, startAt: instant(s.startAt), endAt: instant(s.endAt), status: s.status,
      firstClockInAt: instant(s.firstClockInAt), late: s.late, lateMinutes: s.lateMinutes ?? null,
      ...(s.status === 'not_clocked_in' && elapsed > 0 ? { minutesSinceStart: elapsed } : {}),
    };
  };
  return {
    state: 'ready' as const, observedAt: instant(today.observedAt), today: today.today, timeZone: today.timeZone,
    clockerRegistered: today.clockerRegistered ?? null,
    pendingOpenShiftClaims: today.pendingOpenShiftClaims ?? null,
    counts: today.counts,
    shifts: today.shifts.map(shift),
    missed: today.missed.map(shift),
  };
}

export function projectTimeOff(items: TimeOffListItem[]) {
  return items.filter(item => item.status === 'PENDING').map(item => ({
    id: item.id, employeeName: item.employeeName, startDate: item.startDate, endDate: item.endDate,
    startTime: item.startTime ?? null, endTime: item.endTime ?? null, reason: item.reason ?? null,
    ptoMinutes: item.ptoMinutes ?? null, ptoPolicyLabel: item.ptoPolicyLabel ?? null, createdAt: item.createdAt,
  }));
}

const place = (s: ExchangeShift) => ({
  date: s.date, startTime: s.startTime, endTime: s.endTime, locationName: s.locationName, positionName: s.positionName ?? null,
});

export type Approval = { allowed: boolean; notice?: string | null };

/** Swaps and cover requests waiting on a manager, then can't-work reports. canApprove is the web's own eligibility
 * check (readShiftChangeAvailability) for the same revision; the server checks again when the Owner decides. */
export function projectShiftChanges(exchanges: ExchangeRecord[], callouts: CalloutRecord[], approvals: Map<string, Approval>) {
  const approval = (id: string) => approvals.get(id) ?? { allowed: false, notice: null };
  return [
    ...exchanges.filter(e => e.status === 'MANAGER_PENDING' && e.requestRevision).map(e => ({
      id: e.id, kind: e.kind === 'SWAP' ? 'swap' as const : 'cover' as const, revision: e.requestRevision!,
      employeeName: e.requestedByName, otherName: e.targetEmployeeName ?? null,
      shift: place(e.sourceShift), otherShift: e.targetShift ? place(e.targetShift) : null,
      reasonCode: null, note: null, createdAt: e.createdAt,
      canApprove: approval(e.id).allowed, notice: approval(e.id).allowed ? null : approval(e.id).notice ?? null,
    })),
    ...callouts.filter(c => c.status === 'PENDING' && c.requestRevision).map(c => ({
      id: c.id, kind: 'cantWork' as const, revision: c.requestRevision!,
      employeeName: c.employeeName, otherName: null,
      shift: { date: c.date, startTime: c.startTime, endTime: c.endTime, locationName: c.locationName, positionName: null },
      otherShift: null, reasonCode: c.reasonCode, note: c.reasonNote ?? null, createdAt: c.createdAt,
      canApprove: approval(c.id).allowed, notice: approval(c.id).allowed ? null : approval(c.id).notice ?? null,
    })),
  ];
}

/** Time fixes waiting on review. A fix that concerns the Owner is shown but can't be decided by them (the service
 * refuses self-review; the web shows it the same way). */
export function projectTimeFixes(items: ManagerCorrectionItem[]) {
  return items.filter(item => item.status === 'PENDING').map(item => ({
    id: item.id, revision: item.revision, kind: item.kind, employeeName: item.employeeName, locationName: item.locationName,
    originalStartAt: instant(item.originalStartAt), originalEndAt: instant(item.originalEndAt),
    proposedStartAt: instant(item.proposedStartAt), proposedEndAt: instant(item.proposedEndAt),
    breakName: item.breakName, reason: item.reason, createdAt: item.createdAt,
    // Declining stays open after the recorded time changed (the review rejects before checking it), never on the Owner's own fix.
    canDecide: !item.isSelf && !item.baseChanged, canDecline: !item.isSelf, baseChanged: item.baseChanged,
  }));
}

export const OWNER_SHIFT_CHANGE_KINDS: readonly ShiftChangeCommand['kind'][] = ['MANAGER_APPROVE', 'MANAGER_DECLINE', 'APPROVE_CALLOUT', 'DECLINE_CALLOUT'];

const REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;
const cleanNote = (value: unknown): string | null | undefined => {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.includes('\0') || value.trim().length > 500) return undefined;
  return value.trim() || null;
};

/** The time-off decision the web's form takes: approve, or decline with an optional note of up to 500 characters. */
export function parseTimeOffDecision(body: unknown): { requestId: string; status: 'APPROVED' | 'DENIED'; note: string | null } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const value = body as Record<string, unknown>;
  const keys = Object.keys(value);
  if (keys.some(key => !['type', 'requestId', 'decision', 'note'].includes(key))) return null;
  if (typeof value.requestId !== 'string' || !REQUEST_ID.test(value.requestId)) return null;
  if (value.decision !== 'approve' && value.decision !== 'decline') return null;
  const note = cleanNote(value.note);
  if (note === undefined || (value.decision === 'approve' && note)) return null;
  return { requestId: value.requestId, status: value.decision === 'approve' ? 'APPROVED' : 'DENIED', note };
}
