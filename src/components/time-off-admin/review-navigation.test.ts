import { expect, it } from '@rstest/core';
import { balanceFromReviewHref, reviewFromBalanceHref } from './review-navigation';

it.each(['requests', 'home', 'inbox'] as const)('preserves the exact paid request and %s origin through its employee balance', from => {
  const href = balanceFromReviewHref('employee-7', 'request-42', { from, filter: 'requests', item: 'TIME_OFF:request-42' });
  const balance = new URL(href, 'https://fictional.invalid');
  expect(balance.pathname).toBe('/app/employees/employee-7/time-off');
  expect(balance.hash).toBe('#pto-balances');
  const result = new URL(reviewFromBalanceHref(Object.fromEntries(balance.searchParams))!, 'https://fictional.invalid');
  expect(result.pathname).toBe('/app/requests');
  expect(Object.fromEntries(result.searchParams)).toEqual({ tab: 'pending', requestId: 'request-42', from, filter: 'requests', item: 'TIME_OFF:request-42' });
});

it('rejects missing, malformed, duplicate and external return data without changing the fixed destination', () => {
  for (const reviewRequest of [undefined, ['request-1', 'request-2'], 'https://elsewhere.invalid', '../escape', 'javascript:alert(1)']) {
    expect(reviewFromBalanceHref({ reviewRequest })).toBeNull();
  }
  const result = new URL(reviewFromBalanceHref({ reviewRequest: 'request-1', reviewFrom: '//elsewhere.invalid', reviewFilter: 'unknown', reviewItem: 'javascript:alert(1)' })!, 'https://fictional.invalid');
  expect(result.pathname).toBe('/app/requests');
  expect(Object.fromEntries(result.searchParams)).toEqual({ tab: 'pending', requestId: 'request-1', from: 'requests', filter: 'all' });
});
