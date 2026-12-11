import {expect, it} from '@rstest/core';
import {planningOutcome, projectTimeOff} from './time-off';

const row = (id: string, status: string, extra: Record<string, unknown> = {}) => ({id, startDate: '2026-12-10', endDate: '2026-12-10', startTime: null, endTime: null, note: null,
  status, createdAt: '2026-12-01 10:00:00+00', reviewedAt: null, reviewer: null, ...extra});

it('splits one read into waiting by leave date and decided by newest decision, without the view authority', () => {
  const read = projectTimeOff({state: 'ready', kind: 'planning', view: 'timeoff', selection: 'list', authority: 'f'.repeat(64), observedAt: '2026-12-05T00:00:00Z', validForMs: 1000, timeZone: 'America/Puerto_Rico', enabled: true,
    data: {requests: [
      row('a1b2c3d4-0000-4000-8000-000000000001', 'PENDING', {startDate: '2026-12-20', endDate: '2026-12-20'}),
      row('legacy-1', 'PENDING', {startDate: '2026-12-12', endDate: '2026-12-12', startTime: '09:00:00', endTime: '13:00:00'}),
      row('d1', 'APPROVED', {reviewedAt: '2026-12-02 10:00:00+00', reviewer: 'Morgan Lee'}),
      row('d2', 'DENIED', {reviewedAt: '2026-12-03 10:00:00+00', reviewer: 'Morgan Lee', declineNote: 'Short staffed'}),
      row('d3', 'CANCELLED', {withdrawnByEmployee: true, reviewedAt: '2026-12-04 10:00:00+00'}),
    ] as never}} as never);
  if (read.state !== 'ready') throw Error('expected ready');
  expect(read.waiting.map(r => [r.id, r.canWithdraw, r.startTime])).toEqual([['legacy-1', false, '09:00'], ['a1b2c3d4-0000-4000-8000-000000000001', true, null]]);
  expect(read.decided.map(r => [r.id, r.status])).toEqual([['d3', 'WITHDRAWN'], ['d2', 'DENIED'], ['d1', 'APPROVED']]);
  expect(read.decided[1]).toMatchObject({decidedBy: 'Morgan Lee', declineNote: 'Short staffed', decidedAt: '2026-12-03T10:00:00.000Z', requestedAt: '2026-12-01T10:00:00.000Z'});
  expect(JSON.stringify(read)).not.toContain('ffff');
  expect(projectTimeOff({state: 'unavailable', reason: 'read_failed'})).toEqual({state: 'unavailable'});
});

it('maps planning outcomes to the native command vocabulary', () => {
  expect(planningOutcome({state: 'complete', requestId: 'r'})).toEqual({status: 200, body: {state: 'done', id: 'r'}});
  expect(planningOutcome({state: 'conflict', requestId: 'r'}).status).toBe(409);
  expect(planningOutcome({state: 'unknown', requestId: 'r'}).status).toBe(202);
  expect(planningOutcome({state: 'disabled', requestId: null})).toEqual({status: 422, body: {state: 'refused', reason: 'disabled'}});
  expect(planningOutcome({state: 'invalid', requestId: null}).status).toBe(400);
});
