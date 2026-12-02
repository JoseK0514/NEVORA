'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TodayShift } from '@/lib/today/project';
import type { ClockMonitorEmployee } from '@/lib/time-clock';
import { formatClockTime, weekStartFor } from '@/lib/date-utils';
import { QuietSheet, useSheetClose } from '../quiet/quiet-sheet';
import { BButton, BButtonLink, BList, BRow } from './b-kit';
import { phoneDisplay } from '../team/phone';
import './staffing-inspection.css';

export const STAFFING_COPY = {
  en: {backToHour: (hour: string) => `Back to ${hour}`, close: 'Close', scheduled: 'Scheduled', clockedIn: 'Clocked in', punch: 'Clock-in', breakStart: 'Break started', onBreak: 'On break', notClockedIn: 'Not clocked in', missed: 'No punches for this shift', done: 'Shift ended', upcoming: 'Upcoming', profile: 'View profile', schedule: 'View schedule', timecard: 'Review timecard', call: 'Call', noPhone: 'No phone number saved', contactUnavailable: 'Contact details unavailable', checking: 'Checking contact details…', empty: 'No one is scheduled in this hour', hour: 'Scheduled in this hour', emptyHours: 'No one is scheduled in these hours', hours: 'Scheduled in these hours'},
  es: {backToHour: (hour: string) => `Volver a las ${hour}`, close: 'Cerrar', scheduled: 'Programado', clockedIn: 'En turno', punch: 'Ponche de entrada', breakStart: 'Inicio del descanso', onBreak: 'En descanso', notClockedIn: 'Sin ponchar entrada', missed: 'Sin ponches en este turno', done: 'Turno terminado', upcoming: 'Próximo turno', profile: 'Ver perfil', schedule: 'Ver horario', timecard: 'Revisar tarjeta de tiempo', call: 'Llamar', noPhone: 'Sin número de teléfono guardado', contactUnavailable: 'Datos de contacto no disponibles', checking: 'Verificando datos de contacto…', empty: 'No hay personas programadas en esta hora', hour: 'Programados en esta hora', emptyHours: 'No hay personas programadas en estas horas', hours: 'Programados en estas horas'},
};
/** A stretch of Today's chart: `hour` is its start and `hours` its length (Home's bars are two hours, Dec 2, 2026). */
export type StaffSelection = {employeeId: string; fromHour?: {hour: number; hours?: number; shiftId: string}} | {hour: number; hours?: number; returnShiftId?: string};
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
export function StaffingPersonDetails({employeeId, shifts, open, timeZone, lang}: {employeeId: string; shifts: TodayShift[]; open: ClockMonitorEmployee[]; timeZone: string; lang: 'en' | 'es'}) {
  const t = STAFFING_COPY[lang], assigned = shifts.filter(shift => shift.employeeId === employeeId), clock = open.find(person => person.employeeId === employeeId);
  const time = (iso: string) => formatClockTime(iso, timeZone, lang === 'es' ? 'es-PR' : 'en-US');
  const stamp = (iso: string) => `${new Intl.DateTimeFormat(lang === 'es' ? 'es-PR' : 'en-US', {timeZone, month: 'short', day: 'numeric'}).format(new Date(iso))} · ${time(iso)}`;
  const name = assigned[0]?.employeeName ?? clock?.employeeName;
  if (!name) return null;
  return <div className="staff-inspection__person">
    <h2>{name}</h2>
    {clock ? <><p>{t.punch} · {stamp(clock.clockInAt)} · {clock.locationName}</p>{clock.state === 'ON_BREAK' && clock.breakStartAt ? <p>{t.breakStart} · {stamp(clock.breakStartAt)}</p> : null}</> : null}
    <BList label={t.scheduled}>{assigned.map(shift => <BRow key={shift.id} title={`${stamp(shift.startAt)} – ${time(shift.endAt)}`} extra={!clock && shift.firstClockInAt ? `${t.punch} · ${stamp(shift.firstClockInAt)}` : undefined} sub={[shift.locationName, shift.positionName, staffingStatus(shift, lang)].filter(Boolean).join(' · ')} />)}</BList>
    <div className="staff-inspection__actions">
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
    const heading = body.current?.querySelector('h2');
    if (heading) { heading.tabIndex = -1; heading.focus({preventScroll: true}); }
  }, [selection, shifts]);
  const time = (at: number | string) => formatClockTime(at, timeZone, lang === 'es' ? 'es-PR' : 'en-US');
  const selected = 'hour' in selection ? shiftsInHour(shifts, selection.hour, selection.hours) : [];
  const several = 'hour' in selection && (selection.hours ?? 1) > 1;
  const fromHour = 'employeeId' in selection ? selection.fromHour : undefined;
  return <div ref={body} className="staff-inspection" lang={lang}>
    <div className="staff-inspection__close">
      {fromHour ? <BButton big kind="ghost" onClick={() => onSelect({hour: fromHour.hour, hours: fromHour.hours, returnShiftId: fromHour.shiftId})}>{t.backToHour(time(fromHour.hour))}</BButton> : null}
      <BButton big kind="ghost" onClick={() => close?.()}>{t.close}</BButton>
    </div>
    {'employeeId' in selection ? <StaffingPersonDetails employeeId={selection.employeeId} shifts={shifts} open={open} timeZone={timeZone} lang={lang}/> : <>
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
