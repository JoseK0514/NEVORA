import { expect, it } from '@rstest/core';
import { coverFindHref, coverReturnHref, coverWindow, MIN_COVER_MINUTES } from './cover-window';

// Fictional shifts in Puerto Rico time (UTC-4, no daylight saving).
const zone = 'America/Puerto_Rico';
const at = (local: string) => Date.parse(`${local}-04:00`);
const shift = (start: string, end: string) => ({ startAt: new Date(at(start)).toISOString(), endAt: new Date(at(end)).toISOString() });

it('covers the whole shift when it has not started yet', () => {
  expect(coverWindow(shift('2026-12-02T18:00', '2026-12-02T23:45'), at('2026-12-02T17:20'), zone)).toMatchObject({
    date: '2026-12-02', weekStart: '2026-11-30', startTime: '18:00', endTime: '23:45',
  });
});

it('covers from now, rounded up to the next 5 minutes, once the shift has started', () => {
  const day = shift('2026-12-02T18:00', '2026-12-02T23:45');
  expect(coverWindow(day, at('2026-12-02T21:07:30'), zone)).toMatchObject({ date: '2026-12-02', startTime: '21:10', endTime: '23:45' });
  // On a 5-minute mark it starts there, not 5 minutes later.
  expect(coverWindow(day, at('2026-12-02T21:10'), zone)).toMatchObject({ startTime: '21:10' });
});

it('offers no cover when a shift is nearly over or has ended', () => {
  const day = shift('2026-12-02T18:00', '2026-12-02T23:45');
  // 23:30 leaves exactly the minimum; 23:31 rounds to 23:35, which leaves 10 minutes.
  expect(coverWindow(day, at('2026-12-02T23:30'), zone)).toMatchObject({ startTime: '23:30', endTime: '23:45' });
  expect(MIN_COVER_MINUTES).toBe(15);
  expect(coverWindow(day, at('2026-12-02T23:31'), zone)).toBeNull();
  expect(coverWindow(day, at('2026-12-02T23:45'), zone)).toBeNull();
  expect(coverWindow(day, at('2026-12-03T01:00'), zone)).toBeNull();
});

it('keeps an overnight shift overnight before midnight and starts on the next day after it', () => {
  const night = shift('2026-12-06T22:00', '2026-12-07T06:00');
  // Sunday night: the cover starts Sunday and ends Monday morning (end before start, as a stored overnight shift).
  expect(coverWindow(night, at('2026-12-06T23:12'), zone)).toMatchObject({ date: '2026-12-06', weekStart: '2026-11-30', startTime: '23:15', endTime: '06:00' });
  // After midnight the cover is a Monday shift, in Monday's week.
  expect(coverWindow(night, at('2026-12-07T01:58'), zone)).toMatchObject({ date: '2026-12-07', weekStart: '2026-12-07', startTime: '02:00', endTime: '06:00' });
  // A shift ending at midnight ends at 00:00.
  expect(coverWindow(shift('2026-12-02T16:00', '2026-12-03T00:00'), at('2026-12-02T20:00'), zone)).toMatchObject({ startTime: '20:00', endTime: '00:00' });
});

it('refuses times it cannot read', () => {
  expect(coverWindow({ startAt: 'nope', endAt: '2026-12-02T23:45:00Z' }, at('2026-12-02T20:00'), zone)).toBeNull();
  expect(coverWindow(shift('2026-12-02T18:00', '2026-12-02T18:00'), at('2026-12-02T17:00'), zone)).toBeNull();
});

it('links to the Find cover page for the same hours, place and position, back to that Schedule day', () => {
  const window = coverWindow(shift('2026-12-02T18:00', '2026-12-02T23:45'), at('2026-12-02T21:07'), zone)!;
  expect(coverReturnHref(window, 'loc one')).toBe('/app/schedule?week=2026-11-30&location=loc+one&day=2026-12-02');
  const href = new URL(coverFindHref(window, 'loc one', 'pos-1'), 'https://example.test');
  expect(href.pathname).toBe('/app/schedule/coverage');
  expect(Object.fromEntries(href.searchParams)).toEqual({ week: '2026-11-30', date: '2026-12-02', start: '21:10', end: '23:45', locationId: 'loc one', positionId: 'pos-1',
    rosterReturn: '/app/schedule?week=2026-11-30&location=loc+one&day=2026-12-02' });
  expect(coverFindHref(window, 'loc-1', null)).not.toContain('positionId');
});
