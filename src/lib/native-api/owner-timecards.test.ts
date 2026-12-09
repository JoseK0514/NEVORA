import { expect, it } from '@rstest/core';
import type { TimecardItem } from '@/lib/timecards/read-model';
import { parseTimeFix, parseTimecardApproval, parseWeekStart, projectOwnerTimecard, projectOwnerTimecardSummary, timecardFlags, weekOf } from './owner-timecards';

const entry = (id: string, startAt: string, endAt: string | null) => ({
  id, locationId: 'loc-1', locationName: 'Calle Loíza', positionId: null, positionName: null, sourceKind: 'RECORDED' as const,
  adjustmentId: null, recordedVersion: 1, startAt, endAt, rawStartAt: startAt, rawEndAt: endAt, breaks: [],
});
const item = (over: { issues?: string[]; recordedHours?: number; entries?: ReturnType<typeof entry>[]; state?: TimecardItem['state']; employeeId?: string } = {}) => ({
  sourceHash: 'a'.repeat(32), revision: 0, state: over.state ?? 'DRAFT', history: [], source: {},
  card: {
    employeeId: over.employeeId ?? 'BEN', employeeName: 'Ben Fictional', startDate: '2026-09-21', endDate: '2026-09-27',
    issues: over.issues ?? [], pendingCorrections: 0, entries: over.entries ?? [], corrections: [],
    recordedNanoseconds: String(BigInt(Math.round((over.recordedHours ?? 8) * 60)) * BigInt(60_000_000_000)), breakNanoseconds: '0',
  },
}) as unknown as TimecardItem;

it('flags a missing punch, a shift over 12 hours and a week over the person\'s maximum, and nothing else', () => {
  expect(timecardFlags(item(), 40)).toEqual([]);
  expect(timecardFlags(item({ issues: ['open_break'] }), null)).toEqual(['missed_punch']);
  expect(timecardFlags(item({ issues: ['pending_correction'] }), null)).toEqual([]);
  expect(timecardFlags(item({ entries: [entry('a', '2026-09-22T10:00:00Z', '2026-09-22T22:00:00Z')] }), null)).toEqual([]);
  expect(timecardFlags(item({ entries: [entry('a', '2026-09-22T10:00:00Z', '2026-09-22T22:01:00Z')] }), null)).toEqual(['long_shift']);
  // An open entry is a missed punch, not a long shift.
  expect(timecardFlags(item({ entries: [entry('a', '2026-09-22T10:00:00Z', null)] }), null)).toEqual([]);
  expect(timecardFlags(item({ recordedHours: 40 }), 40)).toEqual([]);
  expect(timecardFlags(item({ recordedHours: 40.5 }), 40)).toEqual(['over_hours']);
});

it('offers Approve on clean cards still to decide, including the Owner’s', () => {
  expect(projectOwnerTimecard(item(), 'OWNER', null)).toMatchObject({ state: 'draft', recordedMinutes: 480, blockedBy: null });
  expect(projectOwnerTimecard(item({ employeeId: 'OWNER' }), 'OWNER', null).blockedBy).toBeNull();
  expect(projectOwnerTimecard(item({ issues: ['period_open'] }), 'OWNER', null).blockedBy).toBe('issues');
  expect(projectOwnerTimecard(item({ state: 'APPROVED' }), 'OWNER', null)).toMatchObject({ state: 'approved', blockedBy: 'state' });
  expect(projectOwnerTimecard(item({ state: 'NEEDS_REVIEW' }), 'OWNER', null).blockedBy).toBe(null);
});

it('takes a Monday as the week and refuses any other day', () => {
  expect(parseWeekStart(null)).toBe(null);
  expect(parseWeekStart('2026-09-21')).toBe('2026-09-21');
  expect(parseWeekStart('2026-09-22')).toBeUndefined();
  expect(parseWeekStart('2026-02-30')).toBeUndefined();
  expect(parseWeekStart('21/09/2026')).toBeUndefined();
  expect(weekOf('2026-12-28')).toEqual({ startDate: '2026-12-28', endDate: '2027-01-03' });
});

it('summarizes only cards still awaiting approval and sums minutes for the ready cards', () => {
  const cards = [item({ employeeId: 'OWNER', recordedHours: 4 }), item({ state: 'NEEDS_REVIEW' }),
    item({ issues: ['open_entry'] }), item({ state: 'APPROVED' }), item({ state: 'FINALIZED' })];
  expect(projectOwnerTimecardSummary(cards, 'OWNER')).toEqual({ ready: 2, held: 1, recordedMinutes: 720 });
  expect(projectOwnerTimecardSummary([], 'OWNER')).toEqual({ ready: 0, held: 0, recordedMinutes: 0 });
});

it('reads one approval bound to a revision and source hash, and nothing extra', () => {
  const ok = { operationId: 'F1E2D3C4-B5A6-4789-8abc-def012345678', employeeId: 'c34-a', weekStart: '2026-09-21', expectedRevision: 0, expectedSourceHash: 'b'.repeat(32) };
  expect(parseTimecardApproval(ok)).toEqual({ ...ok, operationId: ok.operationId.toLowerCase() });
  expect(parseTimecardApproval({ ...ok, action: 'FINALIZE' })).toBeNull();
  expect(parseTimecardApproval({ ...ok, weekStart: '2026-09-22' })).toBeNull();
  expect(parseTimecardApproval({ ...ok, expectedRevision: -1 })).toBeNull();
  expect(parseTimecardApproval({ ...ok, expectedSourceHash: 'B'.repeat(32) })).toBeNull();
  expect(parseTimecardApproval({ ...ok, employeeId: '../x' })).toBeNull();
  expect(parseTimecardApproval([ok])).toBeNull();
});

it('reads a "Fix time" for one person in the web\'s correction shape, leaving shift-linked fixes to the web', () => {
  const command = { operationId: '0f1e2d3c-4b5a-4987-8abc-def012345678', kind: 'ENTRY_BOUNDARY', timeEntryId: 'TC-A1',
    proposedStartAt: '2026-09-22T12:00:00Z', proposedEndAt: '2026-09-22T19:30:00Z', reason: 'Forgot to clock out.' };
  expect(parseTimeFix({ employeeId: 'c34-a', ...command })).toEqual({ employeeId: 'c34-a', command });
  const missing = { operationId: command.operationId, kind: 'MISSING_ENTRY', locationId: 'loc-1', proposedStartAt: command.proposedStartAt, proposedEndAt: command.proposedEndAt, reason: 'Clocker was down.' };
  expect(parseTimeFix({ employeeId: 'c34-a', ...missing })?.command.kind).toBe('MISSING_ENTRY');
  expect(parseTimeFix({ employeeId: 'c34-a', ...missing, assignmentId: 'shift-1' })).toBeNull();
  expect(parseTimeFix({ ...command })).toBeNull();
  expect(parseTimeFix({ employeeId: 'c34-a', ...command, proposedEndAt: '2026-09-22T11:00:00Z' })).toBeNull();
  expect(parseTimeFix({ employeeId: 'c34-a', ...command, reason: '' })).toBeNull();
});
