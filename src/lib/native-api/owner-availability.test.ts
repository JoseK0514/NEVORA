import { expect, it } from '@rstest/core';
import { parseBalanceAdjustment, parseDeadline, projectTeamAvailability, projectTimeOffBalance } from './owner-availability';

it('lists who still owes availability first, with that person\'s windows by day', () => {
  const people = projectTeamAvailability([
    { employeeId: 'b', employeeName: 'Beatriz', state: 'SUBMITTED', submitted: true, windowCount: 2, submittedAt: '2026-12-05 10:00:00+00' },
    { employeeId: 'z', employeeName: 'Zoe', state: 'NOT_SUBMITTED', submitted: false, windowCount: 1 },
    { employeeId: 'a', employeeName: 'Ana', state: 'NOT_SUBMITTED', submitted: false, windowCount: 1 },
  ], [
    { id: '1', employeeId: 'b', dayOfWeek: 3, startTime: '08:00', endTime: '12:00', source: 'WEEKLY' },
    { id: '2', employeeId: 'b', dayOfWeek: 1, startTime: '13:00', endTime: '17:00' },
  ]);
  expect(people.map(p => p.employeeId)).toEqual(['a', 'z', 'b']);
  expect(people[2]).toMatchObject({ state: 'submitted', submittedAt: '2026-12-05T10:00:00.000Z', updatedAt: null,
    windows: [{ dayOfWeek: 1, startTime: '13:00', source: null }, { dayOfWeek: 3, source: 'weekly' }] });
});

it('reads a deadline as the workplace\'s own date and time, or null to clear it, and nothing extra', () => {
  const ok = { weekStart: '2026-12-14', deadline: '2026-12-10T17:00', timeZone: 'America/Puerto_Rico' };
  expect(parseDeadline(ok)).toEqual(ok);
  expect(parseDeadline({ ...ok, deadline: null })).toEqual({ ...ok, deadline: null });
  expect(parseDeadline({ ...ok, weekStart: '2026-12-15' })).toBeNull();
  expect(parseDeadline({ ...ok, deadline: '2026-12-10T17:00:00Z' })).toBeNull();
  expect(parseDeadline({ weekStart: ok.weekStart, deadline: ok.deadline })).toBeNull();
  expect(parseDeadline({ ...ok, extra: 1 })).toBeNull();
});

it('reads an adjustment as the web\'s ADJUSTMENT entry for the person in the path, and nothing else', () => {
  const body = { operationId: 'F1E2D3C4-B5A6-4789-8ABC-DEF012345678', policyCode: 'VACATION', expectedPolicyRevision: 3, effectiveDate: '2026-12-07', minutes: -120, note: ' Correction. ' };
  expect(parseBalanceAdjustment(body, 'e1')).toEqual({ kind: 'PTO_POST', operationId: body.operationId.toLowerCase(), employeeId: 'e1', policyCode: 'VACATION',
    expectedPolicyRevision: 3, effectiveDate: '2026-12-07', entryKind: 'ADJUSTMENT', quantity: -120, sourceReference: null, note: 'Correction.' });
  expect(parseBalanceAdjustment({ ...body, minutes: 0 }, 'e1')).toBeNull();
  expect(parseBalanceAdjustment({ ...body, entryKind: 'OPENING' }, 'e1')).toBeNull();
  expect(parseBalanceAdjustment({ ...body, employeeId: 'e2' }, 'e1')).toBeNull();
  expect(parseBalanceAdjustment({ ...body, policyCode: 'vacation' }, 'e1')).toBeNull();
  expect(parseBalanceAdjustment(body, '../x\n')).toBeNull();
});

it('joins each balance to its policy revision and sends the ledger with ISO times', () => {
  const view = projectTimeOffBalance({ employeeId: 'e1', checkedOn: '2026-12-07', historyTruncated: false,
    balances: [{ code: 'SICK', label: 'Sick', enabled: true, balanceMinutes: 960 }, { code: 'OLD', label: 'Old', enabled: false, balanceMinutes: 60 }],
    entries: [{ id: 7, policyCode: 'SICK', kind: 'ADJUSTMENT', minutes: 120, effectiveDate: '2026-12-01', recordedAt: '2026-12-01 14:00:00.5+00', note: 'Fix', sourceReference: 'X' }] },
  [{ code: 'SICK', label: 'Sick', enabled: true, revision: 4, fullDayMinutes: 480 }]);
  expect(view.balances).toEqual([{ code: 'SICK', label: 'Sick', enabled: true, balanceMinutes: 960, policyRevision: 4, fullDayMinutes: 480 },
    { code: 'OLD', label: 'Old', enabled: false, balanceMinutes: 60, policyRevision: null, fullDayMinutes: null }]);
  expect(view.entries).toEqual([{ id: '7', policyCode: 'SICK', kind: 'adjustment', minutes: 120, effectiveDate: '2026-12-01', recordedAt: '2026-12-01T14:00:00.500Z', note: 'Fix' }]);
});
