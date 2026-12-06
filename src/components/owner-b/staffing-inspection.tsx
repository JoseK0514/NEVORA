'use client';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import Link from 'next/link';
import type { TodayShift } from '@/lib/today/project';
import type { ClockMonitorEmployee } from '@/lib/time-clock';
import { formatClockTime, weekStartFor } from '@/lib/date-utils';
import { QuietSheet, useSheetClose } from '../quiet/quiet-sheet';
import { BButton, BButtonLink, BList, BRow } from './b-kit';
import { phoneDisplay } from '../team/phone';
import { CoverPanel } from '../cover-sheet';
import { coverFindHref, coverReturnHref, coverWindow, type CoverWindow } from '@/lib/today/cover-window';
import './staffing-inspection.css';

export const STAFFING_COPY = {
  en: {backToHour: (hour: string) => `Back to ${hour}`, close: 'Close', scheduled: 'Scheduled', clockedIn: 'Clocked in', punch: 'Clock-in', breakStart: 'Break started', onBreak: 'On break', notClockedIn: 'Not clocked in', missed: 'No punches for this shift', done: 'Shift ended', upcoming: 'Upcoming', profile: 'View profile', schedule: 'View schedule', timecard: 'Review timecard', call: 'Call', noPhone: 'No phone number saved', contactUnavailable: 'Contact details unavailable', checking: 'Checking contact details…', empty: 'No one is scheduled in this hour', hour: 'Scheduled in this hour', emptyHours: 'No one is scheduled in these hours', hours: 'Scheduled in these hours',
    findCover: 'Find someone to cover', backToPerson: (name: string) => `Back to ${name}`, restOfShift: (name: string) => `Rest of ${name}’s shift`,
    shiftStays: (name: string) => `${name}’s shift stays on the schedule.`},
  es: {backToHour: (hour: string) => `Volver a las ${hour}`, close: 'Cerrar', scheduled: 'Programado', clockedIn: 'En turno', punch: 'Ponche de entrada', breakStart: 'Inicio del descanso', onBreak: 'En descanso', notClockedIn: 'Sin ponchar entrada', missed: 'Sin ponches en este turno', done: 'Turno terminado', upcoming: 'Próximo turno', profile: 'Ver perfil', schedule: 'Ver horario', timecard: 'Revisar tarjeta de tiempo', call: 'Llamar', noPhone: 'Sin número de teléfono guardado', contactUnavailable: 'Datos de contacto no disponibles', checking: 'Verificando datos de contacto…', empty: 'No hay personas programadas en esta hora', hour: 'Programados en esta hora', emptyHours: 'No hay personas programadas en estas horas', hours: 'Programados en estas horas',
    findCover: 'Buscar a alguien que cubra', backToPerson: (name: string) => `Volver a ${name}`, restOfShift: (name: string) => `Resto del turno de ${name}`,
    shiftStays: (name: string) => `El turno de ${name} se queda en el horario.`},
};
/** A stretch of Today's chart: `hour` is its start and `hours` its length (Home's bars are two hours, Dec 2, 2026).
 * A person's sheet can go on to who can cover the rest of one of their shifts (`cover`, finding 14) and come back to the
 * person (`returnCover`, the shift whose Find someone to cover takes focus). */
export type PersonCover = {shift: TodayShift; window: CoverWindow};
export type StaffSelection = {employeeId: string; fromHour?: {hour: number; hours?: number; shiftId: string}; cover?: PersonCover; returnCover?: string} | {hour: number; hours?: number; returnShiftId?: string};
/** Missed clock-in (Jose, Dec 2, 2026, finding 14): the shifts of a person's sheet that offer "Find someone to cover", in
 * the sheet's order: a shift that started with no clock-in and has at least the minimum cover left. Starting now, later,
 * on the clock, ended and missed shifts offer none. */
export function coverableShifts(shifts: TodayShift[], now: number, timeZone: string): PersonCover[] {
  return shifts.flatMap(shift => {
    if (shift.status !== 'not_clocked_in') return [];
    const window = coverWindow(shift, now, timeZone);
    return window ? [{shift, window}] : [];
  });
}
export function shiftsInHour(shifts: TodayShift[], hour: number, hours = 1) {
  return shifts.filter(shift => Date.parse(shift.startAt) < hour + hours * 3_600_000 && Date.parse(shift.endAt) > hour);
}
export function staffingStatus(shift: TodayShift, lang: 'en' | 'es') {
  const t = STAFFING_COPY[lang];
  return shift.status === 'on_break' ? t.onBreak : shift.status === 'clocked_in' ? t.clockedIn : shift.status === 'no_punches' ? t.missed : shift.status === 'not_clocked_in' || shift.status === 'starting' ? t.notClockedIn : shift.status === 'done' ? t.done : t.upcoming;
}
function Contact({employeeId, lang}: {employeeId: string; lang: 'en' | 'es'}) {
  const t = STAFFING_COPY[lang];
  const [contact, setContact] = useState<{state: 'ready'; phone: string | null} | {state: 'loading' | 'unavailable'}>({state: 'loading'});
  useEffect(() => {
    let controller: AbortController | undefined;
    let active = true;
    const read = async () => {
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal;
      setContact({state: 'loading'});
      if (document.visibilityState === 'hidden') return;
      try {
        const response = await fetch(`/api/manager/staff-contact/${encodeURIComponent(employeeId)}`, {headers: {'X-Nevora-Staff-Contact': '1'}, cache: 'no-store', signal});
        const data: unknown = await response.json();
        if (!active || signal.aborted) return;
        if (response.ok && typeof data === 'object' && data !== null && 'state' in data && data.state === 'ready' && 'phone' in data && (data.phone === null || typeof data.phone === 'string')) setContact({state: 'ready', phone: data.phone});
        else setContact({state: 'unavailable'});
      } catch { if (active && !signal.aborted) setContact({state: 'unavailable'}); }
    };
    void read();
    document.addEventListener('visibilitychange', read);
    const timer = window.setInterval(read, 30_000);
    return () => {active = false; controller?.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', read);};
  }, [employeeId]);
  if (contact.state !== 'ready') return <p role="status">{contact.state === 'loading' ? t.checking : t.contactUnavailable}</p>;
  const phone = contact.phone, dial = phone?.replace(/(?!^\+)[^\d]/g, '');
  return phone && dial ? <BButtonLink big kind="ghost" href={`tel:${dial}`}>{t.call} {phoneDisplay(phone)}</BButtonLink> : <p>{t.noPhone}</p>;
}
/** `onCover` opens who can cover inside this sheet; without it (or with a modified click) Find someone to cover is the link
 * to the Find cover page for the same hours. `now` is for tests; the sheet reads the clock when it opens. */
export function StaffingPersonDetails({employeeId, shifts, open, timeZone, lang, onCover, now}: {employeeId: string; shifts: TodayShift[]; open: ClockMonitorEmployee[]; timeZone: string; lang: 'en' | 'es'; onCover?: (cover: PersonCover) => void; now?: number}) {
  const t = STAFFING_COPY[lang], assigned = shifts.filter(shift => shift.employeeId === employeeId), clock = open.find(person => person.employeeId === employeeId);
  const [openedAt] = useState(() => now ?? Date.now());
  const covers = coverableShifts(assigned, now ?? openedAt, timeZone);
  const time = (iso: string) => formatClockTime(iso, timeZone, lang === 'es' ? 'es-PR' : 'en-US');
  const stamp = (iso: string) => `${new Intl.DateTimeFormat(lang === 'es' ? 'es-PR' : 'en-US', {timeZone, month: 'short', day: 'numeric'}).format(new Date(iso))} · ${time(iso)}`;
  const name = assigned[0]?.employeeName ?? clock?.employeeName;
  if (!name) return null;
  return <div className="staff-inspection__person">
    <h2>{name}</h2>
    {clock ? <><p>{t.punch} · {stamp(clock.clockInAt)} · {clock.locationName}</p>{clock.state === 'ON_BREAK' && clock.breakStartAt ? <p>{t.breakStart} · {stamp(clock.breakStartAt)}</p> : null}</> : null}
    <BList label={t.scheduled}>{assigned.map(shift => <BRow key={shift.id} title={`${stamp(shift.startAt)} – ${time(shift.endAt)}`} extra={!clock && shift.firstClockInAt ? `${t.punch} · ${stamp(shift.firstClockInAt)}` : undefined} sub={[shift.locationName, shift.positionName, staffingStatus(shift, lang)].filter(Boolean).join(' · ')} />)}</BList>
    <div className="staff-inspection__actions">
      {/* Finding 14 (Jose, Dec 2, 2026): covering the rest of the shift comes first, then Call. Nothing is recorded about
        * the person's own shift; the owner decides on the timecard. */}
      {covers.map(({shift, window}) => {
        const choose = (event: MouseEvent<HTMLAnchorElement>) => {
          if (!onCover || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          // The cover starts from the moment it is tapped, not from when the sheet opened.
          onCover({shift, window: coverWindow(shift, Date.now(), timeZone) ?? window});
        };
        return <Link key={`cover:${shift.id}`} prefetch={false} className="b-btn b-btn--teal b-btn--big" data-cover-for={shift.id} href={coverFindHref(window, shift.locationId, shift.positionId)} onClick={choose}>
          {t.findCover}{covers.length > 1 ? ` · ${time(shift.startAt)}` : ''}</Link>;
      })}
      <Contact key={employeeId} employeeId={employeeId} lang={lang}/>
      {assigned.map(shift => <BButtonLink key={shift.id} big kind="ghost" href={`/app/schedule?week=${weekStartFor(new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(shift.startAt)))}&location=${encodeURIComponent(shift.locationId)}&day=${new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(shift.startAt))}`}>{t.schedule}{assigned.length > 1 ? ` · ${time(shift.startAt)}` : ''}</BButtonLink>)}
      <BButtonLink big kind="ghost" href={`/app/timecards#timecard-${encodeURIComponent(employeeId)}`}>{t.timecard}</BButtonLink>
      <BButtonLink big kind="ghost" href={`/app/employees/${encodeURIComponent(employeeId)}`}>{t.profile}</BButtonLink>
    </div>
  </div>;
}
function InspectionBody({selection, shifts, open, timeZone, lang, onSelect}: {selection: StaffSelection; shifts: TodayShift[]; open: ClockMonitorEmployee[]; timeZone: string; lang: 'en' | 'es'; onSelect: (value: StaffSelection) => void}) {
  const close = useSheetClose(), t = STAFFING_COPY[lang];
  const body = useRef<HTMLDivElement>(null);
  const focusedSelection = useRef<StaffSelection | null>(null);
  useEffect(() => {
    if (focusedSelection.current === selection) return;
    focusedSelection.current = selection;
    if ('hour' in selection && selection.returnShiftId) {
      const index = shiftsInHour(shifts, selection.hour, selection.hours).findIndex(shift => shift.id === selection.returnShiftId);
      const row = body.current?.querySelectorAll<HTMLButtonElement>('.b-list li button')[index];
      if (row) { row.focus({preventScroll: true}); return; }
    }
    if ('employeeId' in selection && selection.returnCover) {
      const action = body.current?.querySelector<HTMLElement>(`[data-cover-for="${CSS.escape(selection.returnCover)}"]`);
      if (action) { action.focus({preventScroll: true}); return; }
    }
    const heading = body.current?.querySelector('h2');
    if (heading) { heading.tabIndex = -1; heading.focus({preventScroll: true}); }
  }, [selection, shifts]);
  const time = (at: number | string) => formatClockTime(at, timeZone, lang === 'es' ? 'es-PR' : 'en-US');
  const selected = 'hour' in selection ? shiftsInHour(shifts, selection.hour, selection.hours) : [];
  const several = 'hour' in selection && (selection.hours ?? 1) > 1;
  const fromHour = 'employeeId' in selection ? selection.fromHour : undefined;
  const cover = 'employeeId' in selection ? selection.cover : undefined;
  if ('employeeId' in selection && cover) {
    const {shift, window} = cover, first = shift.employeeName.split(/\s+/)[0] || shift.employeeName;
    return <div ref={body} className="staff-inspection staff-inspection--cover" lang={lang}>
      <div className="staff-inspection__close">
        <BButton big kind="ghost" onClick={() => onSelect({employeeId: selection.employeeId, fromHour, returnCover: shift.id})}>{t.backToPerson(shift.employeeName)}</BButton>
        <BButton big kind="ghost" onClick={() => close?.()}>{t.close}</BButton>
      </div>
      <CoverPanel key={`${shift.id}:${window.startTime}`} closeButton={false} followScoped
        seat={{weekStart: window.weekStart, date: window.date, locationId: shift.locationId, startTime: window.startTime, endTime: window.endTime, ...(shift.positionId ? {positionId: shift.positionId} : {})}}
        title={t.restOfShift(shift.employeeName)} subtitle={[`${time(window.startAt)} – ${time(window.endAt)}`, shift.locationName, shift.positionName].filter(Boolean).join(' · ')}
        note={t.shiftStays(first)} returnTo={coverReturnHref(window, shift.locationId)} findHref={coverFindHref(window, shift.locationId, shift.positionId)} />
    </div>;
  }
  return <div ref={body} className="staff-inspection" lang={lang}>
    <div className="staff-inspection__close">
      {fromHour ? <BButton big kind="ghost" onClick={() => onSelect({hour: fromHour.hour, hours: fromHour.hours, returnShiftId: fromHour.shiftId})}>{t.backToHour(time(fromHour.hour))}</BButton> : null}
      <BButton big kind="ghost" onClick={() => close?.()}>{t.close}</BButton>
    </div>
    {'employeeId' in selection ? <StaffingPersonDetails employeeId={selection.employeeId} shifts={shifts} open={open} timeZone={timeZone} lang={lang}
      onCover={value => onSelect({employeeId: selection.employeeId, fromHour, cover: value})}/> : <>
      <h2>{time(selection.hour)} – {time(selection.hour + (selection.hours ?? 1) * 3_600_000)}</h2>
      <BList label={several ? t.hours : t.hour}>{selected.map(shift => <BRow key={shift.id} title={shift.employeeName} sub={`${time(shift.startAt)} – ${time(shift.endAt)} · ${shift.locationName}`} end={staffingStatus(shift, lang)} onClick={() => onSelect({employeeId: shift.employeeId, fromHour: {hour: selection.hour, hours: selection.hours, shiftId: shift.id}})}/>)}</BList>
      {!selected.length ? <p>{several ? t.emptyHours : t.empty}</p> : null}
    </>}
  </div>;
}
export function StaffingInspection({selection, onSelect, onClose, ...props}: {selection: StaffSelection | null; onSelect: (value: StaffSelection) => void; onClose: () => void; shifts: TodayShift[]; open: ClockMonitorEmployee[]; timeZone: string; lang: 'en' | 'es'}) {
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (selection !== null && !wasOpen.current) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    wasOpen.current = selection !== null;
  }, [selection]);
  const close = () => {
    onClose();
    if (opener.current?.isConnected) opener.current.focus({preventScroll: true});
  };
  return <QuietSheet open={selection !== null} onClose={close} label={STAFFING_COPY[props.lang].scheduled}>
    {selection ? <InspectionBody selection={selection} onSelect={onSelect} {...props}/> : null}
  </QuietSheet>;
}
