import { expect, it } from '@rstest/core';
import { findHref } from './shift-week-board';

it('opens Find people with the week, day, location and hours needed to review the selected seat', () => {
  const returnTo = '/app/schedule?week=2026-11-23&location=loc-2';
  const url = new URL(findHref({ date: '2026-11-29', startTime: '00:00', endTime: '24:00', locationId: 'loc-2' }, returnTo), 'https://nevora.invalid');
  expect(Object.fromEntries(url.searchParams)).toEqual({ week: '2026-11-23', date: '2026-11-29', start: '00:00', end: '24:00', locationId: 'loc-2', rosterReturn: returnTo });
});
