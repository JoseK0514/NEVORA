import { readFileSync } from 'node:fs';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from '@rstest/core';
import { buildShiftBoard } from '@/app/app/schedule/shift-board-model';
import { PortalLangProvider } from '@/lib/i18n/portal-lang';
import { ShiftDayBoard, ShiftWeekGrid } from './shift-week-board';

/* WCAG 2.5.3 Label in Name (Dec 1, 2026): these linked rows are named by what they show. Each one used to pass a
 * `label` that became an aria-label differing from the visible words ("Open schedule, couldn't check", "All time off
 * requests", "Request a correction" without "Something wrong?"), which axe reports as label-content-name-mismatch. */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('linked rows take their accessible name from their visible text', () => {
  it('Employee Home source rows (Corp, quiet and Direction B) set no differing label', () => {
    expect(read('./employee-home-corp.tsx')).not.toMatch(/openWithState/);
    expect(read('./employee-home-quiet.tsx')).not.toMatch(/openWithState/);
    expect(read('./employee-b/home-b.tsx')).not.toMatch(/openSource/);
  });
  it('the Time correction row is named by its visible line', () => {
    expect(read('./employee-mobile/hours-corp.tsx')).not.toMatch(/<CorpRow href=\{fix\} label=/);
  });
  it('the manager inbox More rows are named by their titles', () => {
    expect(read('./manager-inbox-corp.tsx')).not.toMatch(/label=\{c\.(allTimeOffLabel|allShiftRequestsLabel|laterLabel)\}/);
  });
  it('the kit gallery sample rows are named by their content', () => {
    expect(read('./ui-preview/kit-preview.tsx')).not.toMatch(/href=\{sample\}\s*label=/);
  });
});

/* WCAG 2.5.3 (Dec 2, 2026, W1-D): each person tile on the week by shift is named by what it shows ("Marcus R.", then
 * "Changed"), with the full name, day, time, place and draft state after it as hidden words. It used to carry an
 * aria-label that began with the full name, which axe reported on 40 tiles. Names wrap in full inside the tile. */
describe('week by shift person tiles', () => {
  const date = '2026-12-01';
  const board = buildShiftBoard({
    asOf: { date, time: '05:00' }, dates: [date],
    locations: [{ id: 'main', name: 'Calle Loíza' }],
    windows: [{ locationId: 'main', dayOfWeek: 2, startTime: '06:00', endTime: '14:30', minimumStaff: 1 }],
    defaults: new Map(),
    names: new Map([['m', 'Marcus Reed'], ['c', 'Carmen Díaz']]),
    shifts: [
      { id: 'marcus', date, locationId: 'main', startTime: '06:00', endTime: '14:30', employeeId: 'm', draft: true, changed: true },
      { id: 'carmen', date, locationId: 'main', startTime: '06:00', endTime: '14:30', employeeId: 'c', draft: false },
    ],
  });
  const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const hiddenGone = (html: string) => html.replace(/<span [^>]*aria-hidden="true"[^>]*>[^<]*<\/span>/g, '');
  /** The spoken name of a link with no aria-label: its text, less what is aria-hidden. */
  const spoken = (link: string) => words(hiddenGone(link));
  /** What a sighted user reads on it: the same, less the screen-reader-only words. */
  const shown = (link: string) => words(hiddenGone(link).replace(/<span class="b-sr">[^<]*<\/span>/g, ''));
  const tiles = (html: string) => [...html.matchAll(/<a [^>]*data-cover-shift="[^"]+"[^>]*>[\s\S]*?<\/a>/g)].map(match => match[0]);

  it.each(['en', 'es'] as const)('names each tile by its visible words first, then the shift, in %s', lang => {
    const returnTo = '/app/schedule?week=2026-11-30';
    const views = [
      createElement(ShiftWeekGrid, { board, dates: [date], today: date, returnTo, byPersonHref: returnTo, weekStart: '2026-11-30' }),
      createElement(ShiftDayBoard, { board, date, returnTo }),
    ];
    for (const [index, view] of views.entries()) {
      const links = tiles(renderToStaticMarkup(createElement(PortalLangProvider, { lang } as ComponentProps<typeof PortalLangProvider>, view)));
      expect(links).toHaveLength(2);
      const marcus = links.find(link => link.includes('"marcus"')) ?? '', carmen = links.find(link => link.includes('"carmen"')) ?? '';
      for (const link of links) {
        expect(link).not.toContain('aria-label');
        expect(spoken(link).startsWith(`${shown(link)} ,`)).toBe(true);
        expect(spoken(link)).toContain('Calle Loíza');
        expect(spoken(link)).toContain(lang === 'es' ? 'martes' : 'Tuesday');
      }
      // The week shows "Marcus R." and says the full name after it; the phone day shows the full name once.
      expect(shown(marcus)).toBe(`${index === 0 ? 'Marcus R.' : 'Marcus Reed'} ${lang === 'es' ? 'Cambiado' : 'Changed'}`);
      expect(shown(carmen)).toBe(index === 0 ? 'Carmen D.' : 'Carmen Díaz');
      expect(spoken(marcus)).toContain(lang === 'es' ? 'borrador' : 'draft');
      expect(spoken(carmen)).not.toContain(lang === 'es' ? 'borrador' : 'draft');
      expect(spoken(marcus).match(/Marcus Reed/g)).toHaveLength(1);
    }
  });

  it('lets a name wrap in full inside its tile, with no ellipsis and no clipping', () => {
    const css = read('./shift-week-board.css');
    const rules = [...css.matchAll(/([^{}]*\.swb-p\b[^{}]*)\{([^}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));
    expect(rules.length).toBeGreaterThan(3);
    for (const { selector, body } of rules) {
      expect(body, selector).not.toMatch(/text-overflow|line-clamp/);
      expect(body, selector).not.toMatch(/white-space:\s*nowrap|overflow:\s*(hidden|clip)/);
    }
    expect(css).toMatch(/\.swb-p \.swb-p__name \{[^}]*white-space: normal;[^}]*overflow-wrap: anywhere;/);
  });

  it('draws "By person" as the teal link its rule asks for, over the global inherited link colour', () => {
    expect(read('./shift-week-board.css')).toMatch(/\.swb__switch \{[^}]*min-height: 44px;[^}]*color: var\(--b-teal\) !important;/);
  });
});
