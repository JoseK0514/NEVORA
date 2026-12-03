import { expect, it } from '@rstest/core';
import { isPortalHistoryEntry, portalBackParent } from './portal-back-link';

it('can return to the exact in-app filter and fragment', () => {
  expect(isPortalHistoryEntry('https://app.example.test/app/schedule?location=loc-1#roster', 'https://app.example.test')).toBe(true);
  expect(portalBackParent('/app/schedule/settings')).toBe('/app/schedule');
});

it.each(['https://elsewhere.example/app', '//elsewhere.example/app', '/login', '/appish', '/app/restricted'])(
  'does not use %s as the preceding workspace page', href => {
    expect(isPortalHistoryEntry(href, 'https://app.example.test')).toBe(false);
  },
);
