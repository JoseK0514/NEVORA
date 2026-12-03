import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it, rs} from '@rstest/core';
import {EmployeeScheduleCorp} from './employee-schedule-corp';
import type {EmployeeMyScheduleProps} from './employee-my-schedule';

rs.mock('next/link', () => ({default: ({children, scroll: _scroll, prefetch: _prefetch, ...props}: React.ComponentProps<'a'> & {scroll?: boolean; prefetch?: boolean}) => createElement('a', props, children)}));
rs.mock('next/navigation', () => ({useRouter: () => ({push: rs.fn(), replace: rs.fn()})}));

/* Nov 1 upscale (S12, S5, S13, B12) on fictional data: today is Sunday, Nov 1, 2026. */
const shift = (id: string, date: string, startTime = '08:00', endTime = '16:00') => ({id, scheduleId: 's', employeeId: 'self', employeeName: 'Fictional Employee', locationId: 'condado', date, startTime, endTime,
  positionName: 'Barista', isDesignatedLead: false, isCalloutApproved: false, scheduleStatus: 'PUBLISHED' as const});
const base: EmployeeMyScheduleProps = {weekStart: '2026-10-26', today: '2026-11-01', observedAt: '2026-11-01T14:00:00Z', timeZone: 'America/Puerto_Rico', state: 'published',
  shifts: [shift('a', '2026-10-26'), shift('b', '2026-10-27'), shift('c', '2026-10-29'), shift('d', '2026-10-30')], locations: [{id: 'condado', shortName: 'Condado'}], acknowledged: false,
  modules: {timeOff: true, marketplace: true, payStatements: true} as EmployeeMyScheduleProps['modules'], openShifts: {available: [], requested: []} as unknown as EmployeeMyScheduleProps['openShifts']};
const html = (props: Partial<EmployeeMyScheduleProps> = {}) => renderToStaticMarkup(createElement(EmployeeScheduleCorp, {...base, ...props}));
const days = (output: string) => [...output.matchAll(/<a [^>]*aria-label="(\w+day),[^>]*>/g)].map(match => [match[1], /class="([^"]*)"/.exec(match[0])?.[1] ?? '']);

it('S12: past days are quiet, today is the selected day, and a chosen day is solid while today keeps its ring', () => {
  const strip = days(html());
  expect(strip).toContainEqual(['Monday', 'is-past is-work']);expect(strip).toContainEqual(['Wednesday', 'is-past']);
  expect(strip).toContainEqual(['Sunday', 'is-today is-on']);
  const chosen = days(html({selectedDay: '2026-10-30'}));
  expect(chosen).toContainEqual(['Friday', 'is-past is-work is-on']);expect(chosen).toContainEqual(['Sunday', 'is-today']);
  // Next week: future shift days keep the tint (is-work) and nothing is past.
  const next = days(html({weekStart: '2026-11-02', shifts: [shift('e', '2026-11-03')]}));
  expect(next).toContainEqual(['Tuesday', 'is-work']);expect(next.some(([, cls]) => cls.includes('is-past'))).toBe(false);
});

it('links directly to management postings when the employee has no coworker activity', () => {
  const output = html({selectedDay: '2026-10-30'});
  expect(output).toContain('href="/app/exchange/open-shifts?week=2026-10-26&amp;from=schedule&amp;day=2026-10-30"');
  expect(output).toContain('Shifts posted by management');
  expect(output).not.toContain('href="/app/schedule?week=2026-10-26&amp;view=open"');
  expect(output).not.toContain('None right now');
});

it('keeps an independent route for pending, blocked and unverified coworker shifts', () => {
  const offer = {id:'offer', date:'2026-10-30', startTime:'09:00', endTime:'15:00', location:'Condado', position:'Barista', href:'/app/exchange'};
  for (const [openShifts, detail] of [
    [{available:[], requested:[offer]}, 'Waiting for your manager'],
    [{available:[], requested:[], unavailable:[{...offer, reasons:['Availability']}]}, 'Why other shifts aren’t available'],
    [null, 'Couldn’t check right now'],
  ] as const) {
    const output = html({openShifts:openShifts as EmployeeMyScheduleProps['openShifts']});
    expect(output).toContain('href="/app/exchange/open-shifts?week=2026-10-26&amp;from=schedule"');
    expect(output).toContain('href="/app/schedule?week=2026-10-26&amp;view=open"');
    expect(output).toContain(detail);
  }
  const closed = html({modules:{...base.modules!,marketplace:false}});
  expect(closed).not.toContain('href="/app/exchange/open-shifts?week=');
});

it('M5: an empty Open shifts page is one left-aligned card with a title, a sentence and one next step', () => {
  const output = html({view: 'open'}), plain = output.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  expect(output).toContain('c-esched__empty');expect(plain).toContain('No coworker offers right now');expect(plain).toContain('When a teammate offers a shift you can work, it shows here.');
  expect(output).toContain('href="/app/profile/device-alerts?from=schedule&amp;week=2026-10-26&amp;view=open"');expect(output).not.toMatch(/c-btn/);
});

it('S5/S12: the shift panel is titled "Tomorrow, Nov 2" with its details on one line in a card, and no day pill', () => {
  const output = html({weekStart: '2026-11-02', shifts: [shift('m', '2026-11-02')], selectedShift: 'm'});
  const sheet = output.slice(output.indexOf('c-esheet'));
  expect(sheet).toMatch(/id="shift-m-title">Tomorrow, Nov(\s|&nbsp;| )2</);
  expect(sheet).toContain('c-card c-sheet__shift c-esheet__card');
  expect(sheet.replace(/[  ]/g, ' ')).toContain('Barista · Condado · 8 h');
  expect(sheet).not.toContain('c-sheet__facts');expect(sheet.slice(0, sheet.indexOf('c-sheet__actions'))).not.toContain('c-pill');
});

it('Phase 9 (spec 1.4): a shift row says its time fact as quiet text beside the time, not as a teal chip', () => {
  const output = html({weekStart: '2026-11-02', shifts: [shift('m', '2026-11-02'), shift('n', '2026-11-04')]});
  const agenda = output.slice(output.indexOf('id="b-my-agenda"'), output.indexOf('</section>', output.indexOf('id="b-my-agenda"')));
  expect(agenda).toMatch(/<span class="b-row__tt">[^<]*<\/span><span class="b-status">Tomorrow<\/span><\/span>/);
  expect(agenda).not.toContain('b-chip--teal');
});

it('gaps G66: no Schedule row or open-shifts row carries a label that differs from what it shows', () => {
  const output = html({openShifts: {available: [{id: 'o1', date: '2026-10-31', startTime: '09:00', endTime: '13:00', position: 'Barista', location: 'Condado', href: '/app/exchange/o1'}], requested: []} as unknown as EmployeeMyScheduleProps['openShifts'],
    weekStart: '2026-11-02', shifts: [shift('m', '2026-11-02'), shift('n', '2026-11-04')]});
  // Rows that open a shift or the Open shifts page have no aria-label.
  for (const match of output.matchAll(/<a [^>]*class="(?:b-row b-row--link|c-row)"[^>]*>/g)) expect(match[0]).not.toContain('aria-label');
  expect(output).toContain('1 shift offered by a coworker');
  // The phone row's day is spoken: the day lead isn't hidden, and a space keeps "Mon" and "2" apart.
  expect(output).toMatch(/<span class="b-day eb-day[^"]*"><span>Mon<\/span><span class="b-sr"> <\/span><b>2<\/b><\/span>/);
});

it('shows the address for a visible assignment and drops it on an unavailable week', () => {
  const row = {...shift('qa-address', '2026-11-01'), locationAddress: '21 Calle Norte\nLocal <B>'};
  const ready = html({shifts: [row]});
  expect(ready).toContain('21 Calle Norte\nLocal &lt;B&gt;');
  expect(html({state: 'unavailable', shifts: [row]})).not.toContain('21 Calle Norte');
  expect(html({shifts: [{...row, locationAddress: null}]})).not.toContain('class="assignment-address"');
});

it('carries the selected Schedule day through coworker offers, posted work and alerts', () => {
  const selectedDay = '2026-10-30';
  const week = '2026-10-26';
  const offer = {id:'offer', date:selectedDay, startTime:'09:00', endTime:'15:00', location:'Condado', position:'Barista', href:'/app/exchange'};
  const mySchedule = html({selectedDay, openShifts:{available:[offer], requested:[]}});
  expect(mySchedule).toContain(`href="/app/schedule?week=${week}&amp;view=open&amp;day=${selectedDay}"`);
  const offers = html({view:'open', selectedDay});
  expect(offers).toContain(`href="/app/schedule?week=${week}&amp;day=${selectedDay}"`);
  expect(offers).toContain(`href="/app/exchange/open-shifts?week=${week}&amp;day=${selectedDay}"`);
  expect(offers).toContain(`href="/app/profile/device-alerts?from=schedule&amp;week=${week}&amp;day=${selectedDay}&amp;view=open"`);
});

it('Wave 3 (finding 22): arriving from Can’t work or Swap shift, the chooser comes first under the week and lists the shifts it applies to', () => {
  const next = {weekStart: '2026-11-02', shifts: [shift('m', '2026-11-02'), {...shift('t', '2026-11-03'), isCalloutApproved: true}, shift('w', '2026-11-04')]};
  const callout = html({...next, intent: 'callout', confirmation: createElement('button', null, 'Confirm'), confirmationNeeded: true});
  // Phone and Employee desktop (B): the card is the stack's first card, before Confirm, with the two shifts that can still be called out.
  const b = callout.slice(callout.indexOf('class="b-stack"'), callout.indexOf('class="c-title'));
  expect(b.indexOf('id="b-choose"')).toBeGreaterThan(-1);
  expect(b.indexOf('id="b-choose"')).toBeLessThan(b.indexOf('id="b-my-review"'));
  const card = b.slice(b.indexOf('id="b-choose"'), b.indexOf('id="b-my-review"'));
  expect(card).toContain('Choose the shift you can’t work');
  expect(card).toContain('Open the shift, then choose “I can’t work this shift”.');
  expect(card).toContain('shift=m');expect(card).toContain('shift=w');expect(card).not.toContain('shift=t');
  expect(card).toContain('intent=callout&amp;shift=m');
  // Corporate layout (a Lead's desktop): the same card right under the week card, its rows opening the same panel.
  const corp = callout.slice(callout.indexOf('class="c-title'));
  const corpCard = corp.slice(corp.indexOf('Choose the shift you can’t work'), corp.indexOf('id="my-agenda"'));
  expect(corpCard).toContain('href="/app/exchange/callout?shiftId=w"');expect(corpCard).not.toContain('shiftId=t');
  expect(corpCard).toContain('id="choose-c-w-title"');
  // Swap lists upcoming shifts and the panel's own action.
  const swap = html({...next, intent: 'swap'});
  expect(swap).toContain('Open the shift, then choose “Swap with someone”.');
  expect(swap).toContain('href="/app/exchange/swap?sourceShiftId=w"');
  // A chosen day narrows the list, not the chooser: its links open the shift in the whole week (review fix).
  const dayChosen = html({...next, intent: 'callout', selectedDay: '2026-11-02'});
  const chosenCard = dayChosen.slice(dayChosen.indexOf('id="b-choose"'));
  expect(chosenCard).toContain('href="/app/schedule?week=2026-11-02&amp;intent=callout&amp;shift=w"');
  expect(chosenCard.slice(0, chosenCard.indexOf('</section>'))).not.toContain('day=2026-11-02&amp;intent=callout&amp;shift=w');
  // Without an intent there is no chooser.
  expect(html(next)).not.toContain('id="b-choose"');
  // No duplicate ids: each row's panel title has its own id.
  const ids = [...callout.matchAll(/id="([^"]+)"/g)].map(match => match[1]);
  expect(ids.length).toBe(new Set(ids).size);
});

it('Wave 3 (finding 23): the Schedule rows about extra work say what each holds, and the second is Extra shifts', () => {
  const output = html();
  expect(output).toContain('Shifts posted by management');expect(output).toContain('Open shifts you can pick up');
  expect(output).toContain('Extra shifts');expect(output).toContain('Ask for shifts in an upcoming week');
  expect(output).not.toContain('>Shift requests<');
  const es = html({lang: 'es'});
  for (const value of ['Turnos publicados por la gerencia', 'Turnos disponibles que puedes tomar', 'Turnos extra', 'Pide turnos para las próximas semanas']) expect(es).toContain(value);
  expect(es).not.toContain('Solicitudes de turnos<');
});

it('Audit F-04: an approved can’t-work shift stays listed but leaves the week’s hours and shift count', () => {
  const week = {weekStart: '2026-11-02', today: '2026-11-02', observedAt: '2026-11-02T12:00:00Z',
    shifts: [shift('m', '2026-11-02', '09:00', '13:00'), {...shift('f', '2026-11-06', '09:00', '17:00'), isCalloutApproved: true}]};
  const output = html({...week, confirmation: createElement('button', null, 'Confirm'), confirmationNeeded: true});
  // Hours labels keep the number and "h" together with a no-break space.
  expect(output).toMatch(/>4\sh this week</);
  expect(output).not.toMatch(/12\sh this week/);
  expect(output).toMatch(/1\sshift(?!s)/);
  expect(output).not.toMatch(/2\sshifts/);
  expect(output).toContain('Can’t work · approved');
});
