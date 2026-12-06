import {expect, it} from '@rstest/core';
import {parseAccrualSelector, receiptStatus, accrualBackHref} from './pto-accrual-contract';
it('accepts only an exact operation or bounded period selector', () => {
  expect(parseAccrualSelector({operationId: '11111111-1111-4111-8111-111111111111'})).toEqual({
    operationId: '11111111-1111-4111-8111-111111111111',
  });
  expect(parseAccrualSelector({startDate: '2026-01-01', endDate: '2026-01-31'})).toEqual({
    startDate: '2026-01-01',
    endDate: '2026-01-31',
  });
  for (const value of [
    {operationId: 'bad'},
    {startDate: '2026-01-01', endDate: '2026-02-01'},
    {startDate: '2026-02-30', endDate: '2026-03-01'},
    {operationId: '11111111-1111-4111-8111-111111111111', employeeId: 'other'},
  ])
    expect(parseAccrualSelector(value)).toBeNull();
});
it('distinguishes no receipt, one-policy receipt and both zero awards', () => {
  expect(receiptStatus([])).toBe('not_posted');
  expect(receiptStatus([{policyCode: 'SICK'}])).toBe('partial');
  expect(receiptStatus([{policyCode: 'SICK'}, {policyCode: 'VACATION'}])).toBe('recorded');
});

it('returns only to an authorized operation period for the fixed timecards origin', () => {
  const op = {employeeId: 'Person / 1', startDate: '2026-01-01', endDate: '2026-01-31'};
  expect(accrualBackHref('timecards', op)).toBe(
    '/app/timecards?start=2026-01-01&end=2026-01-31#timecard-Person%20%2F%201',
  );
  expect(accrualBackHref('https://other.invalid', op)).toBe('/app/settings/time-off');
  expect(accrualBackHref('timecards')).toBe('/app/settings/time-off');
});
