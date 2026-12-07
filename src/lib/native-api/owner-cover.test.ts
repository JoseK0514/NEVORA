import { expect, it } from '@rstest/core';
import { COVER_REOFFER_COOLDOWN_MINUTES, coverOfferEventKey, coverSkipped, coverStatus, isCoverId, parseCoverOffer, projectCoverPeople, type CoverCandidateFacts } from './owner-cover';

const person = (over: Partial<CoverCandidateFacts> = {}): CoverCandidateFacts => ({
  employeeId: 'BEN', name: 'Ben Fictional', decision: 'ELIGIBLE',
  week: { existingHours: 16, projectedHours: 24, maximumHours: 40, targetHours: 32 },
  primaryLocationId: 'loc-1', availabilityConfirmed: true, invitedAt: null, ...over,
});

it('keeps the rules order and names why each person is listed', () => {
  const listed = projectCoverPeople([
    person(),
    person({ employeeId: 'CAL', name: 'Cal Fictional', decision: 'MANAGER_REVIEW', primaryLocationId: 'loc-2', availabilityConfirmed: false,
      week: { existingHours: 38, projectedHours: 46, maximumHours: 48 }, invitedAt: '2030-10-08T12:00:00.000Z' }),
  ], 'loc-1');
  expect(listed.map(p => p.employeeId)).toEqual(['BEN', 'CAL']);
  expect(listed[0]).toEqual({ employeeId: 'BEN', name: 'Ben Fictional', needsYourOk: false, weekHours: 16, afterHours: 24, limit: 40,
    targetHours: 32, reasons: ['under_target', 'home_location', 'availability_confirmed'], invitedAt: null });
  // No target: "under target" can't be claimed. Review routing is the rules' call, shown as "needs your OK".
  expect(listed[1]).toMatchObject({ needsYourOk: true, targetHours: null, reasons: [], afterHours: 46, invitedAt: '2030-10-08T12:00:00.000Z' });
});

it('says nothing about hours the rules did not project', () => {
  expect(projectCoverPeople([person({ week: null, primaryLocationId: null, availabilityConfirmed: false })], 'loc-1')[0])
    .toMatchObject({ weekHours: 0, afterHours: 0, limit: null, targetHours: null, reasons: [] });
  // At the target is not under it.
  expect(projectCoverPeople([person({ week: { existingHours: 32, projectedHours: 40, maximumHours: 40, targetHours: 32 } })], 'loc-9')[0].reasons)
    .toEqual(['availability_confirmed']);
});

it('maps the effective request status, deadlines included', () => {
  expect(coverStatus('OPEN')).toBe('open');
  expect(coverStatus('MANAGER_PENDING')).toBe('waiting');
  expect(coverStatus('EMPLOYEE_PENDING')).toBe('waiting');
  expect(coverStatus('APPROVED')).toBe('covered');
  for (const closed of ['DENIED', 'CANCELLED', 'EXPIRED', 'STALE']) expect(coverStatus(closed)).toBe('closed');
  expect(coverStatus(null)).toBe('not_open');
});

it('accepts an offer of 1 to 20 different people under one operation', () => {
  const op = '8f14e45f-ceea-4e7a-9a6b-1f0e2d3c4b5a';
  expect(parseCoverOffer({ operationId: op.toUpperCase(), employeeIds: ['BEN', 'CAL'] })).toEqual({ operationId: op, employeeIds: ['BEN', 'CAL'] });
  expect(parseCoverOffer({ operationId: op, employeeIds: [] })).toBeNull();
  expect(parseCoverOffer({ operationId: op, employeeIds: ['BEN', 'BEN'] })).toBeNull();
  expect(parseCoverOffer({ operationId: op, employeeIds: Array.from({ length: 21 }, (_, i) => `E${i}`) })).toBeNull();
  expect(parseCoverOffer({ operationId: 'not-a-uuid', employeeIds: ['BEN'] })).toBeNull();
  expect(parseCoverOffer({ operationId: op, employeeIds: ['bad id'] })).toBeNull();
  expect(parseCoverOffer(null)).toBeNull();
  expect(isCoverId('callout-1')).toBe(true);
  expect(isCoverId('../x')).toBe(false);
});

it('keys each offered notification by request, person and operation', () => {
  const key = coverOfferEventKey('test', 'req-1', 'BEN', 'op-1');
  expect(key).toBe('test:COVERAGE_OFFER:req-1:BEN:op-1');
  expect(key.split(':')[4]).toBe('op-1');
});

it('says why each person asked for was not sent the offer', () => {
  expect(coverSkipped(['A', 'B', 'C'], ['A'], new Set(['B']))).toEqual([
    { employeeId: 'B', reason: 'recently_offered' }, { employeeId: 'C', reason: 'not_eligible' },
  ]);
  expect(coverSkipped(['A'], ['A'], new Set(['A']))).toEqual([]);
  expect(COVER_REOFFER_COOLDOWN_MINUTES).toBe(15);
});
