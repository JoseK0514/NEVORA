import { expect, it } from '@rstest/core';
import type { CalloutRecord } from '@/lib/data/callouts';
import type { ExchangeRecord } from '@/lib/data/exchanges';
import type { TimeOffListItem } from '@/lib/data/requests';
import { HISTORY_TIME_OFF_LIMIT, projectShiftChangeHistory, projectTimeOffHistory } from './owner-history';

const leave = (id: string, status: TimeOffListItem['status'], over: Partial<TimeOffListItem> = {}): TimeOffListItem => ({
  id, employeeId: 'e1', employeeName: 'Ana Fictional', startDate: '2035-11-03', endDate: '2035-11-04', status,
  createdAt: '2035-10-01 12:00:00+00', reason: 'PRIVATE', declineNote: 'PRIVATE', ...over,
});

it('keeps each decided time off once, newest decision first, names who decided it, and drops reasons and notes', () => {
  const off = leave('b', 'CANCELLED', { reviewedAt: '2035-10-02T10:00:00Z', cancelledAt: '2035-10-05T10:00:00.000Z', cancelledByName: 'Owner Q' });
  const { items, more } = projectTimeOffHistory([
    leave('a', 'APPROVED', { reviewedAt: '2035-10-03 09:00:00+00', reviewerName: 'Owner Q' }),
    off, off, // the declined list and the cancelled list both carry a cancellation by someone else
    leave('c', 'CANCELLED', { reviewedAt: '2035-10-04T10:00:00Z', withdrawnByEmployee: true }),
    leave('d', 'DENIED', { reviewedAt: '2035-10-01T13:00:00Z', reviewerName: 'Owner Q' }),
    leave('p', 'PENDING'),
  ]);
  expect(more).toBe(false);
  expect(items.map(i => [i.id, i.outcome, i.decidedBy, i.decidedAt])).toEqual([
    ['b', 'cancelled', 'Owner Q', '2035-10-05T10:00:00.000Z'],
    ['c', 'cancelled', null, '2035-10-04T10:00:00.000Z'],
    ['a', 'approved', 'Owner Q', '2035-10-03T09:00:00.000Z'],
    ['d', 'declined', 'Owner Q', '2035-10-01T13:00:00.000Z'],
  ]);
  expect(items[0]).toMatchObject({ type: 'time_off', requestedAt: '2035-10-01T12:00:00.000Z', startDate: '2035-11-03', endDate: '2035-11-04', shift: null });
  expect(JSON.stringify(items)).not.toContain('PRIVATE');
});

it('sends at most the newest decisions and says older ones exist', () => {
  const many = Array.from({ length: HISTORY_TIME_OFF_LIMIT + 1 }, (_, n) => leave(`t${n}`, 'APPROVED', { reviewedAt: new Date(Date.UTC(2035, 0, 1) + n * 60_000).toISOString() }));
  const { items, more } = projectTimeOffHistory(many);
  expect(items).toHaveLength(HISTORY_TIME_OFF_LIMIT);
  expect(more).toBe(true);
  expect(items[0].id).toBe(`t${HISTORY_TIME_OFF_LIMIT}`);
  expect(items.some(i => i.id === 't0')).toBe(false);
});

it('reads finished swaps, cover requests and can\'t-work reports, and never a pending one or a can\'t-work note', () => {
  const shift = (date: string) => ({ id: 's', scheduleId: 'w', employeeId: 'e1', employeeName: 'A', locationId: 'l', locationName: 'Calle Loíza', weekStart: '2035-12-03', date, startTime: '08:00', endTime: '16:00' });
  const exchange = (id: string, kind: ExchangeRecord['kind'], status: ExchangeRecord['status']) => ({ id, kind, status, requestedByEmployeeId: 'e1', requestedByName: 'Ana',
    requestedByRole: 'EMPLOYEE', targetEmployeeName: kind === 'SWAP' ? 'Luis' : undefined, sourceShift: shift('2035-12-04'), targetShift: kind === 'SWAP' ? shift('2035-12-05') : undefined,
    createdAt: '2035-12-01T10:00:00.000Z' }) as ExchangeRecord;
  const callout = (id: string, status: CalloutRecord['status']) => ({ id, shiftId: 's', employeeId: 'e2', employeeName: 'Rosa', locationId: 'l', locationName: 'Calle Loíza',
    weekStart: '2035-12-03', date: '2035-12-06', startTime: '09:00', endTime: '17:00', reasonCode: 'ILLNESS', reasonNote: 'NOTE-PRIVATE', status, createdAt: '2035-12-02 08:00:00+00' }) as CalloutRecord;
  const decided = new Map<string, string | null>([['x1', '2035-12-03T09:00:00.000Z'], ['c1', '2035-12-02T09:00:00.000Z']]);
  const items = projectShiftChangeHistory(
    [exchange('x1', 'SWAP', 'APPROVED'), exchange('x2', 'COVERAGE', 'EXPIRED'), exchange('x3', 'SWAP', 'MANAGER_PENDING')],
    [callout('c1', 'DENIED'), callout('c2', 'PENDING')], decided);
  expect(items.map(i => [i.id, i.type, i.outcome])).toEqual([['x1', 'swap', 'approved'], ['c1', 'cant_work', 'declined'], ['x2', 'cover', 'expired']]);
  expect(items[0]).toMatchObject({ otherName: 'Luis', shift: { date: '2035-12-04', positionName: null }, otherShift: { date: '2035-12-05' } });
  expect(items[1]).toMatchObject({ employeeId: 'e2', requestedAt: '2035-12-02T08:00:00.000Z', shift: { startTime: '09:00', locationName: 'Calle Loíza' } });
  // No recorded history: the request time still orders it, and nothing is made up for the decision.
  expect(items[2].decidedAt).toBeNull();
  expect(JSON.stringify(items)).not.toContain('NOTE-PRIVATE');
});
