import { expect, it } from '@rstest/core';
import { availabilityHref, availabilityReturnHref } from './availability-return';

it('round trips only the displayed Availability context for the same week', () => {
  const href = availabilityHref('2030-10-14', 'loc-1', true, true, 'worker / 1');
  expect(href).toBe('/app/availability?week=2030-10-14&location=loc-1&from=schedule&by=person&employeeId=worker+%2F+1');
  expect(availabilityReturnHref(href, '2030-10-14')).toBe(href);
  expect(availabilityReturnHref(href, '2030-10-07')).toBeUndefined();
});
it.each(['//evil.invalid','https://evil.invalid/app/availability?week=2030-10-14','/app/availability?week=invalid','/app/availability?week=2030-10-14&from=unknown','/app/availability?week=2030-10-14&by=person','/app/availability?week=2030-10-14&edit=deadline','/app/availability?week=2030-10-14&week=2030-10-14','/app/availability?week=2030-10-14#other'])('rejects noncanonical context %s', value => {
  expect(availabilityReturnHref(value, '2030-10-14')).toBeUndefined();
});
