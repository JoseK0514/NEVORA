import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, rs } from '@rstest/core';
import type { TodayShift } from '@/lib/today/project';
rs.mock('next/link', () => ({default: ({children, prefetch: _prefetch, ...props}: ComponentProps<'a'> & {prefetch?: boolean}) => createElement('a', props, children)}));
rs.mock('../quiet/quiet-sheet', () => ({QuietSheet: ({children}: {children: import('react').ReactNode}) => children, useSheetClose: () => undefined}));
// The who-can-cover list reads server actions; here it is a stand-in that shows what the sheet asks it for.
rs.mock('../cover-sheet', () => ({CoverPanel: (props: Record<string, unknown>) => createElement('div', {'data-cover-panel': JSON.stringify(props)})}));
const { coverableShifts, shiftsInHour, StaffingInspection, StaffingPersonDetails, staffingStatus } = await import('./staffing-inspection');
const shift: TodayShift = {id: 'shift-one', employeeId: 'fictional', employeeName: 'Ana R.', locationId: 'loc-one', locationName: 'Condado', positionName: 'Barista', startAt: '2026-11-28T13:00:00Z', endAt: '2026-11-28T21:00:00Z', status: 'no_punches', firstClockInAt: null, late: false};
it('selects only overlapping shifts, including partial hours, without end-boundary leakage', () => {
  const hour = Date.parse('2026-11-28T14:00:00Z');
  const ended = {...shift, id: 'ended', endAt: new Date(hour).toISOString()};
  const next = {...shift, id: 'next', startAt: new Date(hour + 3_600_000).toISOString()};
  const partial = {...shift, id: 'partial', startAt: new Date(hour + 1_800_000).toISOString()};
  expect(shiftsInHour([shift, ended, next, partial], hour).map(item => item.id)).toEqual(['shift-one', 'partial']);
  expect(shiftsInHour([shift], Date.parse('2026-11-28T23:00:00Z'))).toEqual([]);
});
it.each(['en', 'es'] as const)('shows scheduled times and contextual destinations for missed clock-ins in %s', lang => {
  const html = renderToStaticMarkup(<StaffingPersonDetails employeeId="fictional" shifts={[shift]} open={[]} timeZone="America/Puerto_Rico" lang={lang}/>);
  expect(html).toContain('Ana R.');
  expect(html).toContain('Condado');
  expect(html).toContain('9:00');
  expect(html).toContain('5:00');
  expect(html).toContain(lang === 'en' ? 'No punches for this shift' : 'Sin ponches en este turno');
  expect(html).toContain('/app/schedule?week=2026-11-23&amp;location=loc-one&amp;day=2026-11-28');
  expect(html).toContain('/app/timecards#timecard-fictional');
  expect(html).toContain('/app/employees/fictional');
  expect(html).not.toContain('tel:');
});
it('keeps upcoming shifts distinct from missing clock-ins', () => {
  expect(staffingStatus({...shift, status: 'upcoming'}, 'en')).toBe('Upcoming');
  expect(staffingStatus({...shift, status: 'not_clocked_in'}, 'es')).toBe('Sin ponchar entrada');
});

it('offers a return to the selected hour only when the person was opened from that hour', () => {
  const props = { onSelect: () => {}, onClose: () => {}, shifts: [shift], open: [], timeZone: 'America/Puerto_Rico', lang: 'en' as const };
  const origin = {hour: Date.parse('2026-11-28T13:00:00Z'), shiftId: shift.id};
  const nested = renderToStaticMarkup(<StaffingInspection {...props} selection={{employeeId: shift.employeeId, fromHour: origin}} />);
  expect(nested.replaceAll('\u00a0', ' ')).toContain('Back to 9:00 AM');
  expect(renderToStaticMarkup(<StaffingInspection {...props} selection={{employeeId: shift.employeeId}} />)).not.toContain('Back to');
});

// Finding 14 (Jose, Dec 2, 2026): a shift that started with no clock-in offers "Find someone to cover" first, then Call.
const running: TodayShift = {...shift, id: 'shift-running', status: 'not_clocked_in', positionId: 'pos-barista'};
const now = Date.parse('2026-11-28T17:07:00Z'); // 1:07 PM in Puerto Rico; the shift runs 9:00 AM to 5:00 PM.
const details = (value: TodayShift, lang: 'en' | 'es' = 'en', at = now) => renderToStaticMarkup(<StaffingPersonDetails employeeId="fictional" shifts={[value]} open={[]} timeZone="America/Puerto_Rico" lang={lang} now={at}/>);

it.each([['en', 'Find someone to cover', 'Checking contact details'], ['es', 'Buscar a alguien que cubra', 'Verificando datos de contacto']] as const)('puts Find someone to cover first for a shift not clocked in (%s)', (lang, action, contact) => {
  const html = details(running, lang);
  const actions = html.slice(html.indexOf('staff-inspection__actions'));
  expect(actions.indexOf(action)).toBeGreaterThan(-1);
  expect(actions.indexOf(action)).toBeLessThan(actions.indexOf(contact));
  // Without script it is the Find cover page for the rest of the shift, at the same place and position.
  expect(html).toContain('href="/app/schedule/coverage?week=2026-11-23&amp;date=2026-11-28&amp;start=13%3A10&amp;end=17%3A00&amp;locationId=loc-one&amp;positionId=pos-barista&amp;rosterReturn=');
  expect(html).toContain('data-cover-for="shift-running"');
  // The other ways out stay, and nothing is called an absence.
  expect(html).toContain('/app/timecards#timecard-fictional');
  expect(html).not.toMatch(/absen|no-show|ausen/i);
});

it.each(['upcoming', 'starting', 'clocked_in', 'on_break', 'done', 'no_punches'] as const)('offers no cover for a shift that is %s', status => {
  expect(details({...running, status})).not.toContain('Find someone to cover');
});

it('offers no cover once less than 15 minutes of the shift are left', () => {
  expect(details(running, 'en', Date.parse('2026-11-28T20:46:00Z'))).not.toContain('Find someone to cover');
  expect(coverableShifts([running], Date.parse('2026-11-28T20:45:00Z'), 'America/Puerto_Rico').map(item => item.window.startTime)).toEqual(['16:45']);
});

it('names each shift when one person has two that need cover', () => {
  const later = {...running, id: 'shift-two', startAt: '2026-11-28T19:00:00Z', endAt: '2026-11-28T23:00:00Z'};
  const html = renderToStaticMarkup(<StaffingPersonDetails employeeId="fictional" shifts={[running, later]} open={[]} timeZone="America/Puerto_Rico" lang="en" now={now}/>);
  expect(html.replaceAll('\u00a0', ' ')).toMatch(/Find someone to cover · 9:00 AM[\s\S]*Find someone to cover · 3:00 PM/);
});

it.each([['en', 'Back to Ana R.', 'Rest of Ana R.’s shift', 'Ana’s shift stays on the schedule.'], ['es', 'Volver a Ana R.', 'Resto del turno de Ana R.', 'El turno de Ana se queda en el horario.']] as const)('opens who can cover the rest of the shift inside the sheet, with a way back (%s)', (lang, back, title, note) => {
  const [cover] = coverableShifts([running], now, 'America/Puerto_Rico');
  const props = { onSelect: () => {}, onClose: () => {}, shifts: [running], open: [], timeZone: 'America/Puerto_Rico', lang };
  const html = renderToStaticMarkup(<StaffingInspection {...props} selection={{employeeId: running.employeeId, cover}} />);
  expect(html).toContain(back);
  const panel = JSON.parse(/data-cover-panel="([^"]*)"/.exec(html)![1].replaceAll('&quot;', '"').replaceAll('&amp;', '&').replaceAll('&#x27;', "'"));
  expect(panel).toMatchObject({closeButton: false, followScoped: true, title, note,
    seat: {weekStart: '2026-11-23', date: '2026-11-28', locationId: 'loc-one', startTime: '13:10', endTime: '17:00', positionId: 'pos-barista'},
    returnTo: '/app/schedule?week=2026-11-23&location=loc-one&day=2026-11-28'});
  expect(panel.findHref).toContain('/app/schedule/coverage?');
  expect(panel.subtitle.replaceAll('\u00a0', ' ')).toMatch(/1:10.*5:00.* · Condado · Barista$/);
});
