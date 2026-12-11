import type { AvailabilitySubmissionListItem } from '@/lib/data/availability-submissions';
import type { AvailabilityRecord } from '@/lib/data/availability';
import { isValidWeekStart } from '@/lib/date-utils';
import { parseWorkforceCommand, type WorkforceCommand } from '@/lib/workforce/contracts';
import { isoInstant } from './projections';

/**
 * Team availability and the weekly deadline, and one person's time-off balance, for the Owner's iPhone. The web's own
 * reads and commands keep every rule; these functions choose fields and read request bodies exactly.
 */

const exact = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const record = (input: unknown): Record<string, unknown> | null =>
  typeof input === 'object' && input !== null && !Array.isArray(input) ? input as Record<string, unknown> : null;

/** Who still owes availability first (as the web orders it), then by fewest windows, then by name. */
export function projectTeamAvailability(statuses: AvailabilitySubmissionListItem[], windows: Array<AvailabilityRecord & { employeeId: string }>) {
  const byPerson = new Map<string, typeof windows>();
  for (const w of windows) byPerson.set(w.employeeId, [...(byPerson.get(w.employeeId) ?? []), w]);
  return [...statuses]
    .sort((a, b) => Number(a.submitted) - Number(b.submitted) || a.windowCount - b.windowCount || a.employeeName.localeCompare(b.employeeName))
    .map(s => ({
      employeeId: s.employeeId, name: s.employeeName, state: s.state.toLowerCase(), submitted: s.submitted, windowCount: s.windowCount,
      submittedAt: isoInstant(s.submittedAt ?? null), updatedAt: isoInstant(s.updatedAt ?? null),
      windows: (byPerson.get(s.employeeId) ?? [])
        .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
        .map(w => ({ dayOfWeek: w.dayOfWeek, startTime: w.startTime, endTime: w.endTime, source: w.source?.toLowerCase() ?? null })),
    }));
}

/** Setting or clearing a week's deadline: the Monday, the deadline as the workplace's own date and time
 * ("2026-12-10T17:00", or null to clear it), and the time zone the Owner saw, so a zone change refuses the save. */
export type DeadlineCommand = { weekStart: string; deadline: string | null; timeZone: string };
export function parseDeadline(input: unknown): DeadlineCommand | null {
  const v = record(input);
  if (!v || !exact(v, ['weekStart', 'deadline', 'timeZone'])) return null;
  if (typeof v.weekStart !== 'string' || !isValidWeekStart(v.weekStart)) return null;
  if (v.deadline !== null && (typeof v.deadline !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v.deadline))) return null;
  if (typeof v.timeZone !== 'string' || v.timeZone.length < 1 || v.timeZone.length > 64) return null;
  return { weekStart: v.weekStart, deadline: v.deadline, timeZone: v.timeZone };
}

type Policy = { code: string; label: string; enabled: boolean; revision: number; fullDayMinutes: number };
type Account = { employeeId: string; checkedOn: string; balances: unknown[]; entries: unknown[]; historyTruncated: boolean };

/** A balance with the policy revision an adjustment must name, and the ledger newest first. */
export function projectTimeOffBalance(account: Account, policies: Policy[]) {
  const byCode = new Map(policies.map(p => [p.code, p]));
  return {
    employeeId: account.employeeId, checkedOn: account.checkedOn, historyTruncated: account.historyTruncated,
    balances: (account.balances as { code: string; label: string; enabled: boolean; balanceMinutes: number }[]).map(b => ({
      code: b.code, label: b.label, enabled: b.enabled, balanceMinutes: Number(b.balanceMinutes),
      policyRevision: byCode.get(b.code)?.revision ?? null, fullDayMinutes: byCode.get(b.code)?.fullDayMinutes ?? null,
    })),
    entries: (account.entries as { id: string; policyCode: string; kind: string; minutes: number; effectiveDate: string; recordedAt: string; note: string | null }[]).map(e => ({
      id: String(e.id), policyCode: e.policyCode, kind: String(e.kind).toLowerCase(), minutes: Number(e.minutes),
      effectiveDate: e.effectiveDate, recordedAt: isoInstant(e.recordedAt), note: e.note ?? null,
    })),
  };
}

/** An adjustment is the web's PTO_POST ADJUSTMENT command for this person; opening balances, earned time and
 * carryover stay on the web. */
export function parseBalanceAdjustment(input: unknown, employeeId: string): Extract<WorkforceCommand, { kind: 'PTO_POST' }> | null {
  const v = record(input);
  if (!v || !exact(v, ['operationId', 'policyCode', 'expectedPolicyRevision', 'effectiveDate', 'minutes', 'note'])) return null;
  const command = parseWorkforceCommand({ kind: 'PTO_POST', operationId: v.operationId, employeeId, policyCode: v.policyCode,
    expectedPolicyRevision: v.expectedPolicyRevision, effectiveDate: v.effectiveDate, entryKind: 'ADJUSTMENT', quantity: v.minutes,
    sourceReference: null, note: v.note });
  return command?.kind === 'PTO_POST' ? command : null;
}
