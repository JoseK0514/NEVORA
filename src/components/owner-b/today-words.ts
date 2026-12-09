import type {Today, TodayShift} from "@/lib/today/project";
import {formatClockTime, wholeTime} from "@/lib/date-utils";

/* Owner Home's Today card in words (web catch-up, gap 2, Dec 9, 2026): the iPhone's OwnerTodayWords
 * (OwnerTodayCard.swift, Owner round, Dec 8), with its English and Spanish strings. Never a row of zeros. */

export type TodayLang = "en" | "es";
type Ready = Extract<Today, {state: "ready"}>;
export type TodayState = "on" | "attention" | "ahead" | "done";

const en = {
  today: "Today", now: "Now", clockedIn: "clocked in",
  nextStartsAt: (time: string) => `Next starts at ${time}`,
  ofClockedIn: (on: number, total: number) => `${on} of ${total} clocked in`,
  onBreakOne: (name: string) => `${name} on break`, onBreakMany: (count: number) => `${count} on break`,
  moreNeedLook: (count: number) => count === 1 ? "1 more needs a look" : `${count} more need a look`,
  noClockIn: (name: string) => `${name} has no clock-in`, minLate: (name: string, minutes: number) => `${name} is ${minutes} min late`,
  cameLate: (name: string) => `${name} came in late`, notInYet: (name: string) => `${name} isn’t in yet`,
  status: {notInYet: "Not in yet", noClockIn: "No clock-in", onBreak: "On break", minLate: (minutes: number) => `${minutes} min late`, late: "Late", working: "Working", starting: "Starting"},
  startsAt: (time: string) => `starts at ${time}`,
  since: (time: string) => `Since ${time}`, shiftStarted: (time: string, place: string) => `Shift started ${time} · ${place}`, nextDay: "+1 day",
  noShifts: "No shifts today", nextShifts: (weekday: string, date: string) => `Next shifts: ${weekday}, ${date}`,
  publishHint: "Shifts you publish show up here, with who’s in and who’s late.",
  unscheduled: (count: number) => count === 1 ? "1 more person is clocked in without a shift today." : `${count} more people are clocked in without a shift today.`,
  onClockNoShifts: (count: number) => count === 1 ? "1 person is clocked in without a shift today." : `${count} people are clocked in without a shift today.`,
  openSchedule: "Open the schedule", seeToday: "See today on Schedule", opensToday: "Opens today on Schedule",
  offline: "You’re offline. Today didn’t load.", failed: "Today didn’t load.",
  offlineLine: "Connect to Wi‑Fi or cellular data, then try again.", failedLine: "Try again in a moment.",
  tryAgain: "Try again", tryingAgain: "Trying again…", loading: "Loading Today",
};
export type TodayCopy = typeof en;
const es: TodayCopy = {
  today: "Hoy", now: "Ahora", clockedIn: "en turno",
  nextStartsAt: time => `El próximo empieza a las ${time}`,
  ofClockedIn: (on, total) => `${on} de ${total} en turno`,
  onBreakOne: name => `${name} en descanso`, onBreakMany: count => `${count} en descanso`,
  moreNeedLook: count => count === 1 ? "1 más necesita atención" : `${count} más necesitan atención`,
  noClockIn: name => `${name} no tiene ponche de entrada`, minLate: (name, minutes) => `${name} lleva ${minutes} min de atraso`,
  cameLate: name => `${name} llegó tarde`, notInYet: name => `${name} no ha llegado`,
  status: {notInYet: "No ha llegado", noClockIn: "Sin ponchar", onBreak: "En descanso", minLate: minutes => `${minutes} min de atraso`, late: "Con atraso", working: "Trabajando", starting: "Empezando"},
  startsAt: time => `empieza a las ${time}`,
  since: time => `Desde las ${time}`, shiftStarted: (time, place) => `El turno empezó a las ${time} · ${place}`, nextDay: "+1 día",
  noShifts: "Hoy no hay turnos", nextShifts: (weekday, date) => `Próximos turnos: ${weekday}, ${date}`,
  publishHint: "Los turnos que publicas aparecen aquí, con quién llegó y quién está atrasado.",
  unscheduled: count => count === 1 ? "1 persona más ponchó entrada hoy sin tener turno." : `${count} personas más poncharon entrada hoy sin tener turno.`,
  onClockNoShifts: count => count === 1 ? "1 persona ponchó entrada hoy sin tener turno." : `${count} personas poncharon entrada hoy sin tener turno.`,
  openSchedule: "Abrir el horario", seeToday: "Ver hoy en Horario", opensToday: "Abre hoy en Horario",
  offline: "No tienes conexión. Hoy no cargó.", failed: "Hoy no cargó.",
  offlineLine: "Conéctate a Wi‑Fi o datos móviles e inténtalo de nuevo.", failedLine: "Inténtalo de nuevo en un momento.",
  tryAgain: "Intentar de nuevo", tryingAgain: "Intentando de nuevo…", loading: "Cargando Hoy",
};
export const TODAY_COPY = {en, es} as const;

/** "7:02 AM" (kept whole), "7:02 a. m." in Spanish. */
export const todayClock = (iso: string, zone: string, lang: TodayLang) =>
  lang === "es" ? formatClockTime(iso, zone, "es-PR").replace(/\s+/g, " ") : wholeTime(formatClockTime(iso, zone));

export const working = (shift: TodayShift) => shift.status === "clocked_in" || shift.status === "on_break";

export function todayState(shift: TodayShift): TodayState {
  switch (shift.status) {
    case "clocked_in": return shift.late ? "attention" : "on";
    case "on_break": return "on";
    case "not_clocked_in": case "no_punches": return "attention";
    case "done": return "done";
    default: return "ahead";
  }
}

const rank = (shift: TodayShift) => shift.status === "not_clocked_in" ? 0 : shift.status === "no_punches" ? 1
  : shift.status === "clocked_in" ? shift.late ? 2 : 4 : shift.status === "on_break" ? 3 : shift.status === "starting" ? 5 : 6;

/** Not in yet, then no clock-in, late, on break, working, starting, still to come; each by start time. Done shifts are
 * left out. */
export function orderedToday(shifts: TodayShift[]): TodayShift[] {
  return shifts.filter(shift => shift.status !== "done").sort((a, b) => rank(a) - rank(b) || a.startAt.localeCompare(b.startAt));
}

/** Shifts that need a look, most pressing first; the read's missed list counts too, for a shift it no longer lists with
 * today's. */
/** Who needs a look, in Today's order. `elsewhere` (shift IDs) are already rows in Things to do: Jose's Nov 22 rule, no
 * fact twice, so the card's alert names someone else (the faces still show everyone's state). */
export function needingLook(today: Ready, elsewhere: ReadonlySet<string> = new Set()): TodayShift[] {
  const listed = orderedToday(today.shifts).filter(shift => todayState(shift) === "attention");
  const ids = new Set(listed.map(shift => shift.id));
  return [...listed, ...today.missed.filter(shift => !ids.has(shift.id)).sort((a, b) => a.startAt.localeCompare(b.startAt))]
    .filter(shift => !elsewhere.has(shift.id));
}

/** "Pedro Santiago isn’t in yet", "… has no clock-in", "… is 12 min late". */
export function problemText(shift: TodayShift, lang: TodayLang): string {
  const c = TODAY_COPY[lang];
  if (shift.status === "no_punches") return c.noClockIn(shift.employeeName);
  if (shift.status === "clocked_in") return shift.lateMinutes && shift.lateMinutes > 0 ? c.minLate(shift.employeeName, shift.lateMinutes) : c.cameLate(shift.employeeName);
  return c.notInYet(shift.employeeName);
}

function statusText(shift: TodayShift, lang: TodayLang): string | null {
  const s = TODAY_COPY[lang].status;
  switch (shift.status) {
    case "not_clocked_in": return s.notInYet;
    case "no_punches": return s.noClockIn;
    case "on_break": return s.onBreak;
    case "clocked_in": return shift.late ? shift.lateMinutes && shift.lateMinutes > 0 ? s.minLate(shift.lateMinutes) : s.late : s.working;
    case "starting": return s.starting;
    default: return null;
  }
}

/** "Next starts at 2:00 PM", while a shift is still to start. */
export function nextStart(today: Ready, lang: TodayLang): string | null {
  const now = Date.parse(today.observedAt);
  const next = today.shifts.map(shift => shift.startAt).filter(at => Date.parse(at) > now).sort()[0];
  return next ? TODAY_COPY[lang].nextStartsAt(todayClock(next, today.timeZone, lang)) : null;
}

/** What a screen reader hears for the figure and the faces: "2 of 4 clocked in. Next starts at 2:00 PM. Luis Ortiz,
 * Working. Pedro Santiago, Not in yet." */
export function spokenToday(today: Ready, lang: TodayLang): string {
  const c = TODAY_COPY[lang];
  const parts = [c.ofClockedIn(today.shifts.filter(working).length, today.shifts.length)];
  const next = nextStart(today, lang);
  if (next) parts.push(next);
  for (const shift of orderedToday(today.shifts)) parts.push(`${shift.employeeName}, ${statusText(shift, lang) ?? c.startsAt(todayClock(shift.startAt, today.timeZone, lang))}`);
  return `${parts.join(". ")}.`;
}

/** The short line under the faces: who's on break. */
export function facesNote(today: Ready, lang: TodayLang): string | null {
  const breaks = today.shifts.filter(shift => shift.status === "on_break");
  if (!breaks.length) return null;
  return breaks.length === 1 ? TODAY_COPY[lang].onBreakOne(breaks[0].employeeName.split(" ")[0] || breaks[0].employeeName) : TODAY_COPY[lang].onBreakMany(breaks.length);
}

/** "Since 9:02 AM · Calle Loíza" while working; "Shift started 9:00 AM · Plaza" when not in yet; otherwise the hours. */
export function whenText(shift: TodayShift, zone: string, lang: TodayLang): string {
  const c = TODAY_COPY[lang], at = (iso: string) => todayClock(iso, zone, lang);
  if (working(shift) && shift.firstClockInAt) return `${c.since(at(shift.firstClockInAt))} · ${shift.locationName}`;
  if (shift.status === "not_clocked_in" || shift.status === "no_punches") return c.shiftStarted(at(shift.startAt), shift.locationName);
  const day = (iso: string) => new Intl.DateTimeFormat("en-CA", {timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date(iso));
  const overnight = day(shift.startAt) !== day(shift.endAt);
  return `${at(shift.startAt)} – ${at(shift.endAt)}${overnight ? ` ${c.nextDay}` : ""} · ${shift.locationName}`;
}

/** People clocked in without a shift today: the figure counts shifts, so they're said in words. */
export const unscheduledCount = (today: Ready, onClock = today.counts.clockedIn) => Math.max(0, onClock - today.shifts.filter(working).length);

/** "Wednesday, December 9" / "miércoles, 9 de diciembre", for a day with no shifts today. */
export function nextShiftsText(date: string, lang: TodayLang): string {
  const at = new Date(`${date}T12:00:00Z`), locale = lang === "es" ? "es-PR" : "en-US";
  const weekday = new Intl.DateTimeFormat(locale, {timeZone: "UTC", weekday: "long"}).format(at);
  const day = new Intl.DateTimeFormat(locale, {timeZone: "UTC", month: "long", day: "numeric"}).format(at);
  return TODAY_COPY[lang].nextShifts(weekday, day);
}

/** Initials for a face: the first and last name's first letters. */
export const initials = (name: string) => { const parts = name.trim().split(/\s+/); return `${parts[0]?.[0] ?? ""}${parts.length > 1 ? parts.at(-1)?.[0] ?? "" : ""}`.toLocaleUpperCase(); };
