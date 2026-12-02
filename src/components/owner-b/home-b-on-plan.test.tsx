// Dec 2 UX review, Wave 2: Home "on plan" (findings 2, 3 and 7; Jose's Dec 2 decisions).
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, rs } from "@rstest/core";
import type { Today, TodayShift } from "@/lib/today/project";
import type { ClockMonitor } from "@/lib/time-clock";
import type { ActionItem } from "@/lib/action-center/project";
import { needsYou } from "@/lib/action-center/needs-you";
import { projectFirstWeek } from "@/lib/activation/first-week";

rs.mock("next/link", () => ({ default: ({ href, children, prefetch: _prefetch, ...props }: ComponentProps<"a"> & { prefetch?: boolean }) => createElement("a", { href, ...props }, children) }));
rs.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/app" }));
const { HomeB, dayHours, onShiftNow } = await import("./home-b");
const { shiftsInHour } = await import("./staffing-inspection");
const { FirstWeekSetupCard } = await import("../first-week-setup");

const NOW = "2026-10-30T19:00:00Z"; // 3:00 PM in Puerto Rico
const shift = (id: string, status: TodayShift["status"], startAt = "2026-10-30T17:00:00Z", endAt = "2026-10-30T23:00:00Z", extra: Partial<TodayShift> = {}): TodayShift => ({
  id, employeeId: id, employeeName: `Person ${id}`, locationId: "main", locationName: "Condado", positionName: null, startAt, endAt, status, firstClockInAt: null, late: false, ...extra });
const today = (shifts: TodayShift[], extra: Partial<Extract<Today, { state: "ready" }>> = {}): Today => ({ state: "ready", observedAt: NOW, validForMs: 60_000, timeZone: "America/Puerto_Rico",
  today: "2026-10-30", counts: { scheduled: shifts.length, clockedIn: 0, late: 0, notClockedIn: 0 }, shifts, missed: [], ...extra });
const monitor = (ids: string[]): ClockMonitor => ({ state: "ready", observedAt: NOW, timeZone: "America/Puerto_Rico", validForMs: 60_000,
  employees: ids.map(id => ({ timeEntryId: `t-${id}`, employeeId: id, employeeName: `Person ${id}`, locationId: "main", locationName: "Condado", deviceId: "d1", clockInAt: "2026-10-30T17:02:00Z", state: "ON_FLOOR", elapsedMinutes: 0, breakElapsedMinutes: null, positionName: null, scheduleMatch: "MATCHED" })) });
const request = (id: string) => ({ id, type: "TIME_OFF", priority: "REVIEW", category: "requests", title: "Time off", detail: `Person ${id}`, href: "/app/requests" }) as ActionItem;
// The morning shift (7–11 AM) went home; three people are on the 1–7 PM shift, two of them on the clock.
const day = [shift("m", "done", "2026-10-30T11:00:00Z", "2026-10-30T15:00:00Z", { firstClockInAt: "2026-10-30T11:00:00Z" }),
  shift("a", "clocked_in"), shift("b", "clocked_in", undefined, undefined, { late: true, firstClockInAt: "2026-10-30T17:14:00Z", employeeName: "Elena Santos" }), shift("c", "not_clocked_in"),
  shift("n", "upcoming", "2026-10-30T21:00:00Z", "2026-10-31T03:00:00Z")];
const props = (extra: Partial<ComponentProps<typeof HomeB>> = {}): ComponentProps<typeof HomeB> => ({
  today: today(day), monitor: monitor(["a", "b"]), monitorPending: false, offline: false, value: needsYou([], "2026-10-30"), connection: "ready",
  timecards: [], timecardsReady: true, businessDay: "2026-10-30", dateLabel: "Friday", summary: "", greeting: "Welcome back, Alex",
  week: { role: "MANAGER", firstName: "Alex", days: [], people: 0, scheduledHours: 0, shortcuts: ["shift", "employee", "update", "timeOff"] }, ...extra });
const html = (extra: Partial<ComponentProps<typeof HomeB>> = {}) => renderToStaticMarkup(<HomeB {...props(extra)} />).replace(/ /g, " ");

describe("the band's Clocked in figure (finding 2)", () => {
  it("counts the people whose shift is running now, and how many of them are on the clock", () => {
    expect(onShiftNow(day, NOW)).toEqual({ onShift: 3, clockedIn: 2 });
    const matched = day.map(shift => shift.employeeId === "c" ? { ...shift, status: "on_break" as const } : shift);
    expect(onShiftNow(matched, NOW)).toEqual({ onShift: 3, clockedIn: 3 });
    expect(onShiftNow(day, "2026-10-31T05:00:00Z")).toEqual({ onShift: 0, clockedIn: 0 });
  });
  it("reads “2 of 3 on shift now”, never out of everyone scheduled today", () => {
    const out = html();
    expect(out).toContain('<span class="b-live__v">2<small> <span class="b-home-of">of 3 on shift now</span></small></span>');
    expect(out).not.toContain("<small>/5</small>");
    expect(html({ lang: "es" })).toContain('<span class="b-home-of">de 3 con turno ahora</span>');
  });
  it.each([
    { locationId: "west", clockInAt: "2026-10-30T17:02:00Z" },
    { locationId: "main", clockInAt: "2026-10-29T17:02:00Z" },
  ])("does not count a monitor punch on the shift when Today has not matched it (%p)", (punch) => {
    const raw = monitor(["a", "b", "c"]) as Extract<ClockMonitor, { state: "ready" }>;
    const open = { ...raw, employees: raw.employees.map(person => person.employeeId === "c" ? { ...person, ...punch } : person) };
    expect(html({ monitor: open })).toContain('<span class="b-live__v">2<small> <span class="b-home-of">of 3 on shift now</span></small></span>');
  });
  it("says only who is on the clock when nobody's shift is running", () => {
    const out = html({ today: today([shift("a", "clocked_in", "2026-10-30T11:00:00Z", "2026-10-30T15:00:00Z")]), monitor: monitor(["a"]) });
    expect(out).toContain('<span class="b-live__v">1</span>');
    expect(out).not.toContain("b-home-of");
  });
});

describe("the Today card (finding 2)", () => {
  const card = (out: string) => out.slice(out.indexOf('id="b-home-on"'), out.indexOf("</section>", out.indexOf('id="b-home-on"')));
  it("leads with the people, late and not clocked in first, then the plan without Peak", () => {
    const today = card(html({ value: null, connection: "unavailable" }));
    expect(today.indexOf('aria-label="On now"')).toBeGreaterThan(-1);
    expect(today.indexOf('aria-label="On now"')).toBeLessThan(today.indexOf('class="b-tdy"'));
    const names = [...today.matchAll(/<span class="b-row__tt">([^<]+)<\/span>/g)].map(match => match[1]);
    expect(names).toEqual(["Elena Santos", "Person c", "Person a"]);
    expect(today).not.toMatch(/Peak|Máximo/);
    expect(today).toContain("People scheduled, two hours per bar");
  });
  it("draws two-hour bars, each named by its two hours", () => {
    const today = card(html());
    const bars = today.match(/<button type="button" class="staff-hour"[^>]*>/g) ?? [];
    // 7 AM to 11 PM is sixteen hours, eight bars.
    expect(bars).toHaveLength(8);
    expect(today).toContain('aria-label="3:00 PM – 5:00 PM · Now · 3 People"');
    expect(today).toContain('aria-label="7:00 AM – 9:00 AM · 1 Person"');
  });
  it("groups the day in stretches of two hours from the first start", () => {
    const blocks = dayHours(day, NOW, 2)!;
    expect(blocks.hours.map(block => block.people)).toEqual([1, 1, 0, 3, 3, 4, 1, 1]);
    expect(blocks.hours.map(block => block.state)).toEqual(["past", "past", "past", "past", "now", "next", "next", "next"]);
    // One hour per bar is still what dayHours draws by default.
    expect(dayHours(day, NOW)!.hours).toHaveLength(16);
  });
  it("ends the final bar at the last scheduled minute and marks it past once it ends", () => {
    const shifts = [shift("a", "done", "2026-10-30T13:00:00Z", "2026-10-30T17:30:00Z")];
    const closing = Date.parse("2026-10-30T17:30:00Z");
    const observedAt = "2026-10-30T17:45:00Z";
    const blocks = dayHours(shifts, observedAt, 2)!;
    expect(blocks.hours).toHaveLength(3);
    expect(blocks.hours.at(-1)).toMatchObject({ end: closing, people: 1, state: "past" });
    expect(dayHours(shifts, "2026-10-30T17:29:00Z", 2)!.hours.at(-1)?.state).toBe("now");
  });
  it("lists the people of a two-hour bar", () => {
    expect(shiftsInHour(day, Date.parse("2026-10-30T19:00:00Z"), 2).map(item => item.id)).toEqual(["a", "b", "c"]);
    expect(shiftsInHour(day, Date.parse("2026-10-30T11:00:00Z"), 2).map(item => item.id)).toEqual(["m"]);
    expect(shiftsInHour(day, Date.parse("2026-10-30T13:00:00Z")).map(item => item.id)).toEqual(["m"]);
  });
});

describe("Things to do and the phone order (finding 3)", () => {
  const needs = (out: string) => out.slice(out.indexOf('id="b-home-needs"'), out.indexOf("</section>", out.indexOf('id="b-home-needs"')));
  it("ends a cut list with “See N more” for the width that cuts it", () => {
    const five = needs(html({ value: needsYou(["1", "2", "3", "4", "5"].map(request), "2026-10-30") }));
    expect(five).toContain('<a href="/app/inbox" class="b-on-more b-needs-more" data-width="narrow" aria-label="See 2 more things to do">See 2 more</a>');
    expect(five).not.toContain('data-width="wide"');
    const eight = needs(html({ value: needsYou(["1", "2", "3", "4", "5", "6", "7", "8"].map(request), "2026-10-30") }));
    expect(eight.match(/<li class="b-li">/g)).toHaveLength(6);
    expect(eight).toContain(">See 5 more</a>");
    expect(eight).toContain('data-width="wide" aria-label="See 2 more things to do">See 2 more</a>');
    expect(needs(html({ value: needsYou(["1", "2", "3"].map(request), "2026-10-30") }))).not.toContain("b-needs-more");
    expect(needs(html({ lang: "es", value: needsYou(["1", "2", "3", "4"].map(request), "2026-10-30") }))).toContain('aria-label="Ver 1 más en Pendientes">Ver 1 más</a>');
  });
  it("puts Today straight under Things to do, then the shortcuts", () => {
    const out = html();
    expect(out.indexOf('id="b-home-needs"')).toBeLessThan(out.indexOf('id="b-home-on"'));
    expect(out.indexOf('id="b-home-on"')).toBeLessThan(out.indexOf("b-qa--stack"));
  });
  it("keeps setup first until the first schedule is published, then after Today and the shortcuts", () => {
    const owner = { role: "OWNER" as const, firstName: "Alex", days: [], people: 0, scheduledHours: 0, shortcuts: ["shift" as const] };
    const setupProgress = (publishedSchedule: boolean) => ({ teamSize: 3, publishedSchedule, registeredClocks: 0, peopleWithPins: 0, paySchedule: false });
    const work = needsYou(["1"].map(request), "2026-10-30");
    const before = html({ week: owner, value: work, setupCard: true, setup: <section>Setup card</section>, today: today(day, { setupProgress: setupProgress(false) }) });
    expect(before.indexOf("Setup card")).toBeLessThan(before.indexOf('id="b-home-needs"'));
    const after = html({ week: owner, value: work, setupCard: true, setup: <section>Setup card</section>, today: today(day, { setupProgress: setupProgress(true) }) });
    // The daily Owner's Today is the right column on desktop; on a phone the third wrapper follows it.
    expect(after).toMatch(/id="b-home-needs"[\s\S]*class="b-home-col b-home-col--b"><section class="b-card" id="b-home-on"[\s\S]*<div class="b-home-col b-home-col--c"><nav class="b-qa b-qa--stack"[\s\S]*Setup card/);
    // A Manager's Home has no third wrapper.
    expect(html()).not.toContain("b-home-col--c");
  });
});

describe("the shortcuts (finding 7)", () => {
  it("say what they do, starting with a verb, in English and Spanish", () => {
    const labels = (out: string) => [...out.matchAll(/<span class="b-qa__l">([^<]+)<\/span>/g)].map(match => match[1]).slice(0, 4);
    expect(labels(html())).toEqual(["Add shift", "Add employee", "Send update", "Review time off"]);
    expect(labels(html({ lang: "es" }))).toEqual(["Añadir turno", "Añadir empleado", "Enviar aviso", "Revisar días libres"]);
    expect(html({ lang: "es" })).not.toContain("aria-description");
  });
});

describe("First-week setup on a phone (finding 3)", () => {
  const facts = (done: string[]) => projectFirstWeek({ hasActiveLocation: true, ...Object.fromEntries(["ROSTER", "LOCATION_AND_RULES", "FIRST_SCHEDULE_PUBLISHED", "TABLET_SETUP", "FIRST_TIMECARD_REVIEW"].map(id => [id, done.includes(id)])) });
  it("folds to one row once the first schedule is published: the count and the next step, opening to the steps", () => {
    const out = renderToStaticMarkup(<FirstWeekSetupCard fold initial={{ state: "ready", progress: facts(["ROSTER", "FIRST_SCHEDULE_PUBLISHED"]) }} />);
    expect(out).toMatch(/^<section class="b-card" id="fw-setup" aria-label="First-week setup"><details class="fw-fold"><summary class="fw-fold__s">/);
    expect(out).toContain('<span class="fw-fold__t">First-week setup</span>');
    expect(out).toContain("2 of 5 complete · Next: Set up locations and staffing rules");
    expect(out.indexOf("</summary>")).toBeLessThan(out.indexOf('class="fw-track"'));
    expect(renderToStaticMarkup(<FirstWeekSetupCard lang="es" fold initial={{ state: "ready", progress: facts(["ROSTER", "FIRST_SCHEDULE_PUBLISHED"]) }} />))
      .toContain("2 de 5 pasos completados · Próximo: Configura localidades y reglas de personal");
  });
  it("keeps the whole card before anything is done, until the first schedule is published, and on tablets and desktop", () => {
    expect(renderToStaticMarkup(<FirstWeekSetupCard fold initial={{ state: "ready", progress: facts([]) }} />)).not.toContain("fw-fold");
    // Jose (Dec 2): setup leads Home, open, until the first schedule is out.
    expect(renderToStaticMarkup(<FirstWeekSetupCard fold initial={{ state: "ready", progress: facts(["ROSTER", "LOCATION_AND_RULES"]) }} />)).not.toContain("fw-fold");
    expect(renderToStaticMarkup(<FirstWeekSetupCard initial={{ state: "ready", progress: facts(["ROSTER"]) }} />)).not.toContain("fw-fold");
  });
});
