// Web catch-up, gap 1 (review, Dec 9, 2026): "Working with you" reads the page's streamed coworkers read for the shift.
import {createElement, type ComponentProps} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, rs} from '@rstest/core';
rs.mock('next/link', () => ({default: ({children, scroll: _scroll, prefetch: _prefetch, ...props}: ComponentProps<'a'> & {scroll?: boolean; prefetch?: boolean}) => createElement('a', props, children)}));
rs.mock('next/navigation', () => ({useRouter: () => ({refresh: () => {}, push: () => {}, replace: () => {}}), usePathname: () => '/app'}));
import {HOME_SOURCES} from '../../lib/employee-home/project';
import type {HomeSnapshot, PublishedAssignment} from '../../lib/employee-home/types';
import type {ShiftCoworkersRead} from '../../lib/data/employee-shift-coworkers.server';
const {EmployeeHomeB} = await import('./home-b');

const at = '2026-11-17T22:00:00.000Z', zone = 'America/Puerto_Rico';
const next: PublishedAssignment = {shiftId: 'own-wed', assignmentEpisodeId: 'ep', termsRevision: 1, weekStart: '2026-11-16', date: '2026-11-18',
  startAt: '2026-11-18T13:00:00Z', endAt: '2026-11-18T21:00:00Z', locationId: 'main', locationLabel: 'Condado', positionLabel: 'Front desk', designatedLead: false, publicationRevisionId: 'pub-1'};
const snapshot: HomeSnapshot = {observedAt: at, authority: 'a'.repeat(64), validForMs: 45000, timeZone: zone, publicationState: 'complete',
  sources: Object.fromEntries(HOME_SOURCES.map(key => [key, {state: 'complete', observedAt: at, version: 'v', reason: null}])) as HomeSnapshot['sources'],
  nextShift: next, currentShift: null, attention: []};
/** A promise React reads at once (as a streamed one that already arrived). */
const settled = (read: ShiftCoworkersRead) => Object.assign(Promise.resolve(read), {status: 'fulfilled', value: read});
const pending = () => new Promise<ShiftCoworkersRead>(() => {});
const card = (coworkers?: Record<string, Promise<ShiftCoworkersRead>>) => {
  const html = renderToStaticMarkup(<EmployeeHomeB snapshot={snapshot} partial={false} todos={[]} week={null} name="Ana" date="Today" place="Condado" waiting={null}
    loading={false} paused={false} denied={false} refreshing={false} onRetry={() => {}} weekTodo={() => ({title: '', detail: ''})} coworkers={coworkers}/>);
  return html.slice(html.indexOf('id="b-home-shift"'), html.indexOf('</section>', html.indexOf('id="b-home-shift"')));
};

describe('Working with you', () => {
  it('lists who else works there, by short name, role and hours', () => {
    const out = card({'own-wed': settled({state: 'ready', more: true, coworkers: [{name: 'Luis O.', positionName: 'Kitchen', startTime: '09:00', endTime: '17:00'}]})});
    expect(out).toContain('<h3 class="eb-fe__cap" id="eb-fe-people-own-wed">Working with you</h3>');
    expect(out).toContain('<span class="eb-fe__name">Luis O.</span><span class="eb-fe__role">Kitchen</span>');
    expect(out).toContain('More people work this shift than shown here.');
    expect(out).not.toContain('eb-fe__retry');
  });
  it('says nobody else is on, shows its shape while the read streams in, and shows no list without a read', () => {
    expect(card({'own-wed': settled({state: 'ready', more: false, coworkers: []})})).toContain('class="eb-fe__line"');
    const loading = card({'own-wed': pending()});
    expect(loading).toContain('<div class="eb-fe__bones" role="status"><span class="b-sr">Loading coworkers</span>');
    expect(card()).not.toContain('Working with you');
    expect(card({'another-shift': pending()})).not.toContain('Working with you');
  });
  it('says a failed read with a Try again named by its own words, which stays put while it runs', () => {
    const out = card({'own-wed': settled({state: 'unavailable'})});
    expect(out).toContain('<div class="eb-fe__retry" role="status"><span>Coworkers didn’t load.</span><button type="button" class="b-btn b-btn--quiet eb-fe__again">Try again</button></div>');
    expect(out).not.toMatch(/eb-fe__again"[^>]*(aria-label|disabled=)/);
  });
  it('names Add to calendar by its own words first', () => {
    expect(card()).toMatch(/<button type="button" aria-label="Add to calendar, Wed, Nov 18">/);
  });
});
