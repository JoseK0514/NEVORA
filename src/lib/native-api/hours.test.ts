import { expect, it } from '@rstest/core';
import { availabilityCommand, correctionOutcome, hoursWeek, projectAvailability, projectCorrections, projectHoursNow, projectHoursWeek } from './hours';

const lifetime = { state: 'ready', kind: 'hours', authority: 'f'.repeat(64), observedAt: '2026-12-05T16:00:00Z', validForMs: 1000, timeZone: 'America/Puerto_Rico' };

it('reads the shift running now and today without the view authority', () => {
  const read = projectHoursNow({ ...lifetime, view: 'records', selection: 'overview', data: {
    state: 'ready', observedAt: '2026-12-05T16:00:00Z', validForMs: 1000, timeZone: 'America/Puerto_Rico', date: '2026-12-05',
    current: { id: 'e1', locationName: 'Condado', clockInAt: '2026-12-05 11:58:00+00', clockOutAt: null, state: 'ON_BREAK', elapsedSeconds: 14520, breakSeconds: 600,
      breaks: [{ id: 'b1', startAt: '2026-12-05T15:50:00Z', endAt: null, name: 'Meal', elapsedSeconds: 600 }] },
    today: { entries: [], recordedSeconds: 14520, breakSeconds: 600 }, recent: { entries: [], total: 0, limit: 20 },
  } } as never);
  expect(read).toMatchObject({ state: 'ready', date: '2026-12-05', todaySeconds: 14520, todayBreakSeconds: 600,
    current: { id: 'e1', startAt: '2026-12-05T11:58:00.000Z', endAt: null, breaks: [{ name: 'Meal', endAt: null }], canFix: false } });
  expect(JSON.stringify(read)).not.toContain('ffff');
  expect(projectHoursNow({ state: 'unavailable', reason: 'read_failed' })).toEqual({ state: 'unavailable' });
});

it('pages whole Monday-to-Sunday weeks only', () => {
  expect(hoursWeek('2026-11-30')).toEqual({ start: '2026-11-30', end: '2026-12-06' });
  expect(hoursWeek('2026-12-01')).toBeNull();
  expect(hoursWeek('nope')).toBeNull();
});

it('projects one week of timecards, with breaks shown but not deducted and only finished punches fixable', () => {
  const card = { observedAt: '2026-12-05T16:00:00Z', recordedNanoseconds: String(BigInt(9 * 3600) * BigInt(1e9)), breakNanoseconds: String(BigInt(1800) * BigInt(1e9)), pendingCorrections: 1,
    entries: [
      { id: 'e2', locationId: 'loc-1', locationName: 'Condado', sourceKind: 'RECORDED', startAt: '2026-12-02T12:00:00Z', endAt: '2026-12-02T20:00:00Z',
        breaks: [{ id: 'b1', startAt: '2026-12-02T16:00:00Z', endAt: '2026-12-02T16:30:00Z', name: 'Meal' }] },
      { id: 'e1', locationId: 'loc-1', locationName: 'Condado', sourceKind: 'ADJUSTMENT', startAt: '2026-12-01T12:00:00Z', endAt: '2026-12-01T13:00:00Z', breaks: [] },
      { id: 'e3', locationId: 'loc-1', locationName: 'Condado', sourceKind: 'RECORDED', startAt: '2026-12-05T15:00:00Z', endAt: null, breaks: [] },
    ] };
  const read = projectHoursWeek({ ...lifetime, view: 'cards', selection: '2026-11-30_2026-12-06', data: { state: 'ready', observedAt: card.observedAt, validForMs: 1, period: { startDate: '2026-11-30', endDate: '2026-12-06' },
    cards: [{ state: 'DRAFT', card }] } } as never, '2026-11-30', '2026-12-06');
  if (read.state !== 'ready') throw Error('expected ready');
  expect([read.status, read.seconds, read.breakSeconds, read.pendingCorrections]).toEqual(['DRAFT', 32400, 1800, 1]);
  expect(read.entries.map(e => [e.id, e.seconds, e.breakSeconds, e.corrected, e.canFix])).toEqual([
    ['e1', 3600, 0, true, false], ['e2', 28800, 1800, false, true], ['e3', 3600, 0, false, false]]);
  const empty = projectHoursWeek({ ...lifetime, view: 'cards', selection: '2026-11-23_2026-11-29', data: { state: 'ready', observedAt: card.observedAt, validForMs: 1, period: { startDate: '2026-11-23', endDate: '2026-11-29' }, cards: [] } } as never, '2026-11-23', '2026-11-29');
  expect(empty).toMatchObject({ status: 'NONE', seconds: 0, entries: [] });
});

it('splits corrections into waiting and decided, attaching who decided', () => {
  const item = (id: string, status: string, start: string) => ({ id, kind: 'ENTRY_BOUNDARY', status, revision: 1, createdAt: '2026-12-01 10:00:00+00', locationId: 'loc-1', locationName: 'Condado',
    originalStartAt: '2026-12-01T12:00:00Z', originalEndAt: '2026-12-01T20:00:00Z', proposedStartAt: start, proposedEndAt: '2026-12-01T20:00:00Z', breakName: null, reason: 'Forgot to clock in', baseChanged: false, context: { state: 'none' } });
  const read = projectCorrections({ ...lifetime, view: 'corrections', selection: 'list', data: { basis: 'a'.repeat(32), decisions: [{ requestId: 'r2', status: 'REJECTED', at: '2026-12-03 10:00:00+00', by: 'Morgan Lee', note: 'Camera shows 8:10' }],
    snapshot: { state: 'ready', observedAt: '2026-12-05T16:00:00Z', timeZone: 'America/Puerto_Rico', totalRequests: 2, locations: [{ id: 'loc-1', name: 'Condado' }], targets: [],
      requests: [item('r1', 'PENDING', '2026-12-01T11:50:00Z'), item('r2', 'REJECTED', '2026-12-01T11:45:00Z')] } } } as never);
  if (read.state !== 'ready') throw Error('expected ready');
  expect(read.basis).toBe('a'.repeat(32));
  expect(read.waiting.map(r => r.id)).toEqual(['r1']);
  expect(read.decided[0]).toMatchObject({ id: 'r2', decidedBy: 'Morgan Lee', note: 'Camera shows 8:10', decidedAt: '2026-12-03T10:00:00.000Z', createdAt: '2026-12-01T10:00:00.000Z' });
});

it('maps correction outcomes to the native command vocabulary', () => {
  expect(correctionOutcome({ status: 'recorded', operationId: 'r', requestId: 'r' })).toEqual({ status: 200, body: { state: 'done', id: 'r' } });
  expect(correctionOutcome({ status: 'blocked', reason: 'stale_source' })).toEqual({ status: 409, body: { state: 'changed', reason: 'stale_source' } });
  expect(correctionOutcome({ status: 'blocked', reason: 'finalized_period' })).toEqual({ status: 422, body: { state: 'refused', reason: 'finalized_period' } });
  expect(correctionOutcome({ status: 'conflict' }).status).toBe(409);
  expect(correctionOutcome({ status: 'invalid' }).status).toBe(400);
  expect(correctionOutcome({ status: 'denied' }).status).toBe(422);
  expect(correctionOutcome({ status: 'unknown' }).status).toBe(202);
});

it('builds the availability command from the read the app saw, with the changed days worked out on the server', () => {
  const seen = projectAvailability({ state: 'ready', kind: 'planning', view: 'availability', selection: '2026-12-07', authority: 'f'.repeat(64), observedAt: '2026-12-05T16:00:00Z', validForMs: 1, timeZone: 'America/Puerto_Rico', enabled: true,
    data: { basis: 'b'.repeat(32), windows: [{ dayOfWeek: 2, startTime: '09:00', endTime: '17:00' }, { dayOfWeek: 1, startTime: '09:00', endTime: '17:00' }], deadline: '2026-12-04', submitted: true, locked: false, nextWeek: '2026-12-07' } } as never);
  expect(seen).toMatchObject({ state: 'ready', basis: 'b'.repeat(32), windows: [{ dayOfWeek: 1 }, { dayOfWeek: 2 }] });
  expect(JSON.stringify(seen)).not.toContain('ffff');
  const windows = [{ dayOfWeek: 1, startTime: '09:00', endTime: '17:00' }, { dayOfWeek: 2, startTime: '12:00', endTime: '20:00' }];
  expect(availabilityCommand('2026-12-07', { basis: 'b'.repeat(32), windows, confirmEmpty: false }, seen)).toEqual({ kind: 'availability', selection: '2026-12-07', basis: 'b'.repeat(32), windows, changedDays: [2], confirmEmpty: false });
  expect(availabilityCommand('2026-12-07', { basis: 'b'.repeat(32), windows, confirmEmpty: false, extra: 1 }, seen)).toBeNull();
  expect(availabilityCommand('2026-12-07', { basis: 'c'.repeat(32), windows, confirmEmpty: false }, seen)?.changedDays).toEqual([0, 1, 2, 3, 4, 5, 6]);
});
