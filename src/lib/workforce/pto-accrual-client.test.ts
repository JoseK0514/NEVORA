import {afterEach, expect, it, rs} from '@rstest/core';
import {
  parseAccrualRead,
  parseAccrualResult,
  readAccruals,
  sendAccrual,
} from './pto-accrual-client';
import type {AccrualCommand} from './pto-accrual-contract';
const operationId = '11111111-1111-4111-8111-111111111111';
const vacation = '22222222-2222-4222-8222-222222222222',
  sick = '33333333-3333-4333-8333-333333333333';
const evidence = {
  reference: 'payroll-jan',
  coverage: 'STANDARD',
  windowMethod: 'HIRE_ANNIVERSARY',
  vacationVestsOn: '2026-01-01',
  openingBalancesReconciled: true,
  unresolvedTime: false,
  regularMinutes: 7800,
  overtimeMinutes: 0,
  paidBreakMinutes: 0,
  vacationUsedMinutes: 0,
  sickUsedMinutes: 0,
  catastrophicLeaveMinutes: 0,
  day: {kind: 'FIXED', minutes: 480},
} as const;
const command: AccrualCommand = {
  timecardOperationId: operationId,
  policyIds: {vacation, sick},
  evidence,
};
const entries = [
  {
    policyCode: 'SICK' as const,
    policyId: sick,
    qualifyingMinutes: 0,
    awardMinutes: 0,
    changeMinutes: 0,
    ledgerEntryId: null,
  },
  {
    policyCode: 'VACATION' as const,
    policyId: vacation,
    qualifyingMinutes: 0,
    awardMinutes: 0,
    changeMinutes: 0,
    ledgerEntryId: null,
  },
];
const operation = {
  operationId,
  employeeId: 'employee',
  employeeName: 'Fictional Person',
  startDate: '2026-01-01',
  endDate: '2026-01-31',
  revision: 1,
  current: true,
  receipts: entries.map(e => ({
    ...e,
    policyLabel: 'Original policy',
    policyRevision: 1,
    recordedAt: '2026-02-01T00:00:00Z',
    evidence,
  })),
};
afterEach(() => {
  rs.restoreAllMocks();
  rs.unstubAllGlobals();
});
it('recovers zero awards and one-policy receipts while binding exact operation or period', () => {
  expect(
    parseAccrualRead({state: 'ready', operations: [operation]}, {operationId})[0].receipts,
  ).toHaveLength(2);
  expect(
    parseAccrualRead(
      {state: 'ready', operations: [{...operation, receipts: operation.receipts.slice(0, 1)}]},
      {startDate: '2026-01-01', endDate: '2026-01-31'},
    )[0].receipts,
  ).toHaveLength(1);
  expect(() =>
    parseAccrualRead({state: 'ready', operations: [operation]}, {operationId: vacation}),
  ).toThrow();
  expect(() =>
    parseAccrualRead({state: 'ready', operations: [operation, operation]}, {operationId}),
  ).toThrow();
  expect(() =>
    parseAccrualRead(
      {
        state: 'ready',
        operations: [{...operation, receipts: [{...operation.receipts[0], changeMinutes: 1}]}],
      },
      {operationId},
    ),
  ).toThrow();
});
it.each([401, 403, 503])(
  'distinguishes read and write failure %s without stale data',
  async status => {
    rs.stubGlobal(
      'fetch',
      rs.fn(async () => new Response('', {status})),
    );
    expect(await readAccruals({operationId})).toEqual({
      kind: status === 401 ? 'signed_out' : status === 403 ? 'denied' : 'unavailable',
    });
    expect(await sendAccrual(command, 'post')).toEqual({
      kind: status === 401 ? 'signed_out' : status === 403 ? 'denied' : 'unknown',
    });
  },
);
it('keeps malformed and lost write responses unknown; recognizes only matching policies', () => {
  const ready = {state: 'saved', rule: 'PR_ACT_180_2017', vacationDeferred: false, entries};
  expect(parseAccrualResult(200, ready, command, 'post').kind).toBe('saved');
  expect(
    parseAccrualResult(
      200,
      {...ready, entries: [entries[0], {...entries[1], policyId: sick}]},
      command,
      'post',
    ),
  ).toEqual({kind: 'unknown'});
  expect(parseAccrualResult(200, {}, command, 'post')).toEqual({kind: 'unknown'});
  expect(parseAccrualResult(0, null, command, 'post')).toEqual({kind: 'unknown'});
  expect(
    parseAccrualResult(409, {state: 'review_required', reasons: ['CLOSED_YEAR']}, command, 'post'),
  ).toEqual({kind: 'review_required', reasons: ['CLOSED_YEAR']});
});
it('posts the reviewed expectation and retains the exact operation identity', async () => {
  const fetcher = rs.fn(async (_path: string, _options: RequestInit) =>
    Response.json({state: 'saved', rule: 'PR_ACT_180_2017', vacationDeferred: false, entries}),
  );
  rs.stubGlobal('fetch', fetcher);
  await sendAccrual(command, 'post', {entries, vacationDeferred: false});
  const options = fetcher.mock.calls[0][1] as RequestInit;
  expect(options.credentials).toBe('same-origin');
  expect(options.cache).toBe('no-store');
  const body = JSON.parse(String(options.body));
  expect(body.timecardOperationId).toBe(operationId);
  expect(body.expectedVacationDeferred).toBe(false);
  expect(body.expectedEntries).toEqual(entries.map(({ledgerEntryId: _, ...e}) => e));
});
