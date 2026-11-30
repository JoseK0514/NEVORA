import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, rs } from '@rstest/core';
import type { TodayShift } from '@/lib/today/project';
rs.mock('next/link', () => ({default: ({children, ...props}: ComponentProps<'a'>) => createElement('a', props, children)}));
rs.mock('../quiet/quiet-sheet', () => ({QuietSheet: ({children}: {children: import('react').ReactNode}) => children, useSheetClose: () => undefined}));
const { shiftsInHour, StaffingInspection, StaffingPersonDetails, staffingStatus } = await import('./staffing-inspection');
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
