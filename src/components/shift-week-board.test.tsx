import { expect, it } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildShiftBoard } from '@/app/app/schedule/shift-board-model';
import { PortalLangProvider } from '@/lib/i18n/portal-lang';
import { findHref, ShiftDayBoard, ShiftWeekGrid, showsOwnHours } from './shift-week-board';

it('opens Find people with the week, day, location and hours needed to review the selected seat', () => {
  const returnTo = '/app/schedule?week=2026-11-23&location=loc-2';
  const url = new URL(findHref({ date: '2026-11-29', startTime: '00:00', endTime: '24:00', locationId: 'loc-2' }, returnTo), 'https://nevora.invalid');
  expect(Object.fromEntries(url.searchParams)).toEqual({ week: '2026-11-23', date: '2026-11-29', start: '00:00', end: '24:00', locationId: 'loc-2', rosterReturn: returnTo });
});


it.each(['en', 'es'] as const)('names the actual shift and both states on calendar links in %s', lang => {
  const date = '2026-12-01';
  const board = buildShiftBoard({
    asOf: { date, time: '05:00' },
    dates: [date],
    locations: [{ id: 'main', name: 'Calle Loíza' }, { id: 'west', name: 'Santurce' }],
    windows: [{ locationId: 'main', dayOfWeek: 2, startTime: '06:00', endTime: '14:30', minimumStaff: 1 }],
    defaults: new Map(),
    names: new Map([['worker', 'Ana Colón']]),
    shifts: [
      { id: 'first', date, locationId: 'main', startTime: '08:00:00', endTime: '12:00:00', employeeId: 'worker', draft: true, changed: true },
      { id: 'second', date, locationId: 'west', startTime: '15:00', endTime: '19:00', employeeId: 'worker', draft: false },
    ],
  });
  const returnTo = '/app/schedule?week=2026-11-30';
  const day = <ShiftDayBoard board={board} date={date} returnTo={returnTo} />;
  const week = <ShiftWeekGrid board={board} dates={[date]} today={date} returnTo={returnTo} byPersonHref={returnTo} weekStart="2026-11-30" />;
  for (const view of [day, week]) {
    const html = renderToStaticMarkup(<PortalLangProvider lang={lang}>{view}</PortalLangProvider>);
    // Dec 2, 2026 (WCAG 2.5.3): no aria-label; the tile is named by its own text, the extra facts in its hidden words.
    const name = (id: string) => html.match(new RegExp(`data-cover-shift="${id}"[^>]*>([\\s\\S]*?)</a>`))?.[1]?.replace(/<[^>]+>/g, ' ');
    const first = name('first');
    const second = name('second');
    expect(first).toContain('Ana Colón');
    expect(first).toContain('Calle Loíza');
    expect(first).toContain(lang === 'es' ? 'martes' : 'Tuesday');
    expect(first).toMatch(/8:00.*12:00/);
    expect(first).toContain(lang === 'es' ? 'borrador' : 'draft');
    expect(first).toContain(lang === 'es' ? 'Cambiado' : 'Changed');
    expect(second).toContain('Santurce');
    expect(second).toMatch(/3:00.*7:00/);
  }
});

// Finding 13 (Dec 2, 2026, Wave 2): a tile shows its own hours where its row doesn't already say them.
it('decides when a tile shows its own hours', () => {
  expect(showsOwnHours({ startTime: '06:00', endTime: '14:30' }, { startTime: '06:00:00', endTime: '14:30:00' })).toBe(false);
  expect(showsOwnHours({ startTime: '08:00', endTime: '12:00' }, { startTime: '06:00', endTime: '14:30' })).toBe(true);
  expect(showsOwnHours({ startTime: '08:00', endTime: '12:00' }, { startTime: '00:00', endTime: '24:00' })).toBe(true);
  expect(showsOwnHours({ startTime: '08:00', endTime: '12:00' }, null)).toBe(true);
});

it.each(['en', 'es'] as const)('shows hours on tiles whose row does not say them, and names them first in %s', lang => {
  const date = '2026-12-01';
  const board = buildShiftBoard({
    asOf: { date, time: '05:00' },
    dates: [date],
    locations: [{ id: 'main', name: 'Calle Loíza' }],
    windows: [{ locationId: 'main', dayOfWeek: 2, startTime: '06:00', endTime: '14:30', minimumStaff: 1 }],
    defaults: new Map(),
    names: new Map([['a', 'Ana Colón'], ['b', 'Luis Rivera']]),
    shifts: [
      { id: 'match', date, locationId: 'main', startTime: '06:00', endTime: '14:30', employeeId: 'a', draft: false },
      { id: 'evening', date, locationId: 'main', startTime: '18:00', endTime: '23:00', employeeId: 'b', draft: false },
    ],
  });
  const returnTo = '/app/schedule?week=2026-11-30';
  for (const view of [<ShiftDayBoard key="d" board={board} date={date} returnTo={returnTo} />,
    <ShiftWeekGrid key="w" board={board} dates={[date]} today={date} returnTo={returnTo} byPersonHref={returnTo} weekStart="2026-11-30" />]) {
    const html = renderToStaticMarkup(<PortalLangProvider lang={lang}>{view}</PortalLangProvider>);
    const tile = (id: string) => html.match(new RegExp(`data-cover-shift="${id}"[^>]*>([\\s\\S]*?)</a>`))?.[1] ?? '';
    // On its own shift time, the row already says the hours.
    expect(tile('match')).not.toContain('swb-p__time');
    // On "Other shifts" the tile shows them, and its accessible name starts with the words it shows, without repeating them.
    const evening = tile('evening');
    expect(evening).toContain('class="swb-p__time c-num"');
    const spoken = evening.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const shown = evening.replace(/<span class="b-sr">[\s\S]*?<\/span>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(spoken.startsWith(shown)).toBe(true);
    expect(shown).toMatch(/6:00.*11:00/);
    expect(spoken.slice(shown.length)).not.toMatch(/6:00.*11:00/);
  }
  const grid = renderToStaticMarkup(<PortalLangProvider lang={lang}>
    <ShiftWeekGrid board={board} dates={[date]} today={date} returnTo={returnTo} byPersonHref={returnTo} weekStart="2026-11-30" /></PortalLangProvider>);
  expect(grid).toContain(lang === 'es' ? '<span>Se necesita 1</span>' : '<span>Needs 1</span>');
  expect(grid).not.toMatch(/1 person|1 persona/);
});
