import { expect, it } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildShiftBoard } from '@/app/app/schedule/shift-board-model';
import { PortalLangProvider } from '@/lib/i18n/portal-lang';
import { findHref, ShiftDayBoard, ShiftWeekGrid } from './shift-week-board';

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
