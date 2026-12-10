import { expect, it } from '@rstest/core';
import { isNoShowCursor, projectNoShows } from './owner-no-shows';

it('accepts only a real date and a positive sequence as a cursor', () => {
  expect(isNoShowCursor('2026-12-01:123')).toBe(true);
  expect(isNoShowCursor('2026-02-30:1')).toBe(false);
  expect(isNoShowCursor('2026-12-01:0')).toBe(false);
  expect(isNoShowCursor('2026-12-01:0123')).toBe(false);
  expect(isNoShowCursor('2026-12-01:9223372036854775808')).toBe(false);
  expect(isNoShowCursor('2026-12-01')).toBe(false);
  expect(isNoShowCursor('../2026-12-01:1')).toBe(false);
});

it('sends each record with its date, location and punch flag, and the cursor for older ones', () => {
  expect(projectNoShows({ name: 'Luis Ortiz', next: '2026-11-02:7', hasNewer: false,
    records: [{ sequence: '9', date: '2026-12-01', location: 'Loíza', punchNeedsReview: true }, { sequence: '7', date: '2026-11-02', location: 'Plaza', punchNeedsReview: false }] }))
    .toEqual({ name: 'Luis Ortiz', next: '2026-11-02:7', older: false, records: [
      { id: '9', date: '2026-12-01', location: 'Loíza', punchNeedsReview: true },
      { id: '7', date: '2026-11-02', location: 'Plaza', punchNeedsReview: false }] });
});
