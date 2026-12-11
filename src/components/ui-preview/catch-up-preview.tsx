"use client";
/* Web catch-up evidence (Dec 9, 2026): fictional Employee and Owner Homes, the drawings' empty, offline and paused
 * screens, and the time off sheet's offline sending, inside the signed-in shell's own attributes so Direction B's style
 * sheets apply as in /app. Fictional names and times only; nothing here reads or sends data. */
import { PortalLangProvider, type PortalLang } from "@/lib/i18n/portal-lang";
import { HOME_SOURCES } from "@/lib/employee-home/project";
import type { HomeSnapshot, PublishedAssignment } from "@/lib/employee-home/types";
import type { HomeWeek } from "../employee-home-quiet";
import { EmployeeHomeB } from "../employee-b/home-b";
import { type HomeShortcut } from "../owner-b/home-b";
import { OwnerHomeCorp } from "../owner-home-corp";
import { CorpPage } from "../corp/corp";
import { BState } from "../owner-b/b-kit";
import { Moment } from "../illustrations";
import { allCaughtUp } from "../illustrations/art/all-caught-up";
import { emptyWeek } from "../illustrations/art/empty-week";
import { offline } from "../illustrations/art/offline";
import { paused } from "../illustrations/art/paused";
import { needsYou } from "@/lib/action-center/needs-you";
import type { Today, TodayShift } from "@/lib/today/project";
import type { ClockMonitor } from "@/lib/time-clock";
import { TimeOffSheet } from "@/app/app/requests/time-off-signature";
import type { ShiftCoworkersRead } from "@/lib/data/employee-shift-coworkers.server";

const zone = "America/Puerto_Rico";
/** Times relative to one instant from the server, so the server's markup and the first paint agree. */
function clock(at: string) {
  const now = new Date(at);
  const shifted = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
  return { now, iso: (hours: number) => shifted(hours).toISOString(), day: (hours: number) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(shifted(hours)) };
}

// Fictional coworkers, made once so the card's streamed read settles once.
const coworkers = { "s-next": Promise.resolve<ShiftCoworkersRead>({ state: "ready", more: false, coworkers: [
  { name: "Luis O.", positionName: "Kitchen", startTime: "09:00", endTime: "17:00" }, { name: "Marta C.", positionName: null, startTime: "12:00", endTime: "20:00" }] }) };

function employeeProps(lang: PortalLang, at: string) {
  const { now, iso, day } = clock(at);
  const next: PublishedAssignment = { shiftId: "s-next", assignmentEpisodeId: "ep", termsRevision: 1, weekStart: day(0), date: day(5), startAt: iso(5), endAt: iso(13),
    locationId: "main", locationLabel: "Condado", positionLabel: "Front desk", designatedLead: false, publicationRevisionId: "pub-1" };
  const snapshot: HomeSnapshot = { observedAt: now.toISOString(), authority: "a".repeat(64), validForMs: 45000, timeZone: zone, publicationState: "complete",
    sources: Object.fromEntries(HOME_SOURCES.map(key => [key, { state: "complete", observedAt: now.toISOString(), version: "v", reason: null }])) as HomeSnapshot["sources"],
    nextShift: next, currentShift: null, attention: [] };
  const dates = Array.from({ length: 7 }, (_, n) => day(n * 24));
  const week: HomeWeek = { weekStart: dates[0], today: dates[0], dates, shifts: dates.slice(1, 4).map(date => ({ id: `s-${date}`, date, startTime: "09:00", endTime: "17:00", where: "Front desk · Condado", lead: false })) };
  return { snapshot, partial: false, todos: [], week, name: "Ana", date: lang === "es" ? "Hoy" : "Today", place: "Condado", waiting: null, loading: false, paused: false,
    denied: false, refreshing: false, onRetry: () => {}, coworkers, weekTodo: () => ({ title: lang === "es" ? "Confirma tu horario" : "Confirm this week’s schedule", detail: "" }), payday: day(24 * 9) };
}

function ownerProps(lang: PortalLang, at: string) {
  const { now, iso, day } = clock(at);
  const shift = (id: string, name: string, status: TodayShift["status"], start: number, end: number, extra: Partial<TodayShift> = {}): TodayShift => ({
    id, employeeId: id, employeeName: name, locationId: "main", locationName: "Condado", positionName: null, startAt: iso(start), endAt: iso(end), status, firstClockInAt: null, late: false, ...extra });
  const shifts = [shift("a", "Ana Rivera", "clocked_in", -2, 4), shift("b", "Elena Santos", "clocked_in", -2, 4, { late: true, firstClockInAt: iso(-1.8) }),
    shift("c", "Luis Ortiz", "not_clocked_in", -1, 5), shift("d", "Marta Cruz", "upcoming", 2, 8)];
  const today: Today = { state: "ready", observedAt: now.toISOString(), validForMs: 60_000, timeZone: zone, today: day(0),
    counts: { scheduled: 4, clockedIn: 2, late: 1, notClockedIn: 1 }, shifts, missed: [] };
  const monitor: ClockMonitor = { state: "ready", observedAt: now.toISOString(), timeZone: zone, validForMs: 60_000,
    employees: ["a", "b"].map(id => ({ timeEntryId: `t-${id}`, employeeId: id, employeeName: id === "a" ? "Ana Rivera" : "Elena Santos", locationId: "main", locationName: "Condado", deviceId: "d1",
      clockInAt: iso(-1.9), state: "ON_FLOOR", elapsedMinutes: 110, breakElapsedMinutes: null, positionName: null, scheduleMatch: "MATCHED" })) } as ClockMonitor;
  return { today, monitor, monitorPending: false, offline: false, value: needsYou([], day(0), shifts.filter(shift => shift.status === "not_clocked_in")), connection: "ready" as const, timecards: [], timecardsReady: true,
    businessDay: day(0), dateLabel: lang === "es" ? "Hoy" : "Today", summary: "", greeting: lang === "es" ? "Hola, Alex" : "Welcome back, Alex", todayRefreshing: false,
    week: { role: "OWNER" as const, firstName: "Alex", days: [], people: 4, scheduledHours: 24, shortcuts: ["shift", "employee", "update", "timeOff"] as HomeShortcut[] } };
}

const employeeShell = { className: "app-shell employee-shell nevora-portal", "data-sidebar-desktop": "full", "data-sidebar-tablet": "full", id: "employee-mobile", "data-employee-mobile": "true", "data-employee-mobile-active": "true",
  "data-employee-mobile-chrome": "root", "data-employee-mobile-page": "home", "data-nv-quiet": "", "data-mobile-workforce": "true", "data-nv-b": "", "data-nv-corp": "", "data-corp-root": "" };
const ownerShell = { className: "app-shell nevora-portal", "data-sidebar-desktop": "full", "data-sidebar-tablet": "full", "data-nv-clean": "", "data-nv-quiet": "", "data-mobile-workforce": "true", "data-nv-b": "", "data-nv-corp": "", "data-corp-root": "", "data-nav-root": "" };

export function CatchUpPreview({ view, lang, at }: { view: "employee" | "owner" | "states" | "timeoff"; lang: PortalLang; at: string }) {
  const es = lang === "es";
  const body = view === "employee" ? <CorpPage className="c-ehome c-page--narrow"><EmployeeHomeB {...employeeProps(lang, at)} /></CorpPage>
    : view === "owner" ? <OwnerHomeCorp {...ownerProps(lang, at)} />
    : view === "timeoff" ? <CorpPage><TimeOffSheet open closeHref="/ui-preview/catch-up?view=timeoff" requestId="00000000-0000-4000-8000-000000000001" draftOwner="preview" /></CorpPage>
    : <div className="b-stack" style={{ display: "grid", gap: 16, padding: 16 }}>
      <BState kind="empty" heading art={allCaughtUp} title={es ? "Estás al día" : "You’re all caught up"} line={es ? "No hay nada esperando por ti." : "Nothing is waiting for you."} />
      <BState kind="offline" art={offline} title={es ? "No tienes conexión" : "You’re offline"} line={es ? "Lo verás cuando vuelvas a tener conexión." : "You’ll see this when you’re back online."} />
      <BState kind="paused" art={paused} title={es ? "Pausado" : "Paused"} line={es ? "Tu dueño puede reactivarlo." : "Your Owner can turn it back on."} />
      <Moment art={emptyWeek} className="c-sched-empty" title={es ? "No hay nada planificado esta semana" : "Nothing planned this week"}
        action={<button className="c-btn" type="button">{es ? "Llenar la semana" : "Fill the week"}</button>}>
        {es ? "Llena la semana para empezar un borrador. Nadie lo ve hasta que publiques." : "Fill the week to start a draft. Nobody sees it until you publish."}</Moment>
    </div>;
  return <PortalLangProvider lang={lang}>
    <div {...(view === "employee" ? employeeShell : ownerShell)}>
      {/* The shell's own columns: an empty sidebar (the preview has no navigation), then the main column. */}
      <aside className="sidebar" data-collapsed={false} />
      <div className="app-main"><main className="page-frame" id="main-content" tabIndex={-1}>{body}</main></div>
    </div>
  </PortalLangProvider>;
}
