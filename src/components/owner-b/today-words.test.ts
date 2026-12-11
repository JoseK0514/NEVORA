// Web catch-up, gap 2 (Dec 9, 2026): Owner Home's Today in words, against the iPhone's OwnerTodayWords.
import {describe, expect, it} from "@rstest/core";
import type {Today, TodayShift} from "@/lib/today/project";
import {TODAY_COPY, facesNote, initials, needingLook, nextShiftsText, orderedToday, problemText, spokenToday, todayState, unscheduledCount, whenText} from "./today-words";

const NOW = "2026-10-30T19:00:00Z", zone = "America/Puerto_Rico";
const shift = (id: string, status: TodayShift["status"], extra: Partial<TodayShift> = {}): TodayShift => ({id, employeeId: id, employeeName: `Person ${id}`,
  locationId: "main", locationName: "Condado", positionName: null, startAt: "2026-10-30T17:00:00Z", endAt: "2026-10-30T23:00:00Z", status, firstClockInAt: null, late: false, ...extra});
const ready = (shifts: TodayShift[], extra: Partial<Extract<Today, {state: "ready"}>> = {}): Extract<Today, {state: "ready"}> => ({state: "ready", observedAt: NOW, validForMs: 60_000,
  timeZone: zone, today: "2026-10-30", counts: {scheduled: shifts.length, clockedIn: 0, late: 0, notClockedIn: 0}, shifts, missed: [], ...extra});

describe("Today's order and states", () => {
  const day = [shift("up", "upcoming", {startAt: "2026-10-30T21:00:00Z"}), shift("w", "clocked_in"), shift("br", "on_break", {employeeName: "Sofía Marrero"}),
    shift("late", "clocked_in", {late: true, lateMinutes: 12}), shift("none", "no_punches"), shift("out", "not_clocked_in"), shift("st", "starting"), shift("done", "done")];
  it("puts not in yet, no clock-in, late, on break, working, starting and still to come in that order, without done shifts", () => {
    expect(orderedToday(day).map(item => item.id)).toEqual(["out", "none", "late", "br", "w", "st", "up"]);
    expect(day.map(todayState)).toEqual(["ahead", "on", "on", "attention", "attention", "attention", "ahead", "done"]);
  });
  it("counts the read's missed list among who needs a look, after today's", () => {
    const missed = shift("gone", "no_punches", {startAt: "2026-10-30T11:00:00Z"});
    expect(needingLook(ready(day, {missed: [missed, shift("out", "not_clocked_in")]})).map(item => item.id)).toEqual(["out", "none", "late", "gone"]);
  });
  it("says each problem in the iPhone's words, in English and Spanish", () => {
    expect(problemText(shift("a", "not_clocked_in"), "en")).toBe("Person a isn’t in yet");
    expect(problemText(shift("a", "no_punches"), "es")).toBe("Person a no tiene ponche de entrada");
    expect(problemText(shift("a", "clocked_in", {late: true, lateMinutes: 12}), "es")).toBe("Person a lleva 12 min de atraso");
    expect(problemText(shift("a", "clocked_in", {late: true, lateMinutes: null}), "en")).toBe("Person a came in late");
  });
  it("says when: since the clock-in while working, the start when not in, otherwise the hours with +1 day past midnight", () => {
    expect(whenText(shift("a", "clocked_in", {firstClockInAt: "2026-10-30T17:02:00Z"}), zone, "en")).toBe("Since 1:02 PM · Condado");
    expect(whenText(shift("a", "not_clocked_in"), zone, "es")).toBe("El turno empezó a las 1:00 p. m. · Condado");
    expect(whenText(shift("a", "upcoming", {startAt: "2026-10-31T02:00:00Z", endAt: "2026-10-31T06:00:00Z"}), zone, "en")).toBe("10:00 PM – 2:00 AM +1 day · Condado");
  });
  it("speaks the whole card as one sentence and names who's on break under the faces", () => {
    expect(spokenToday(ready([shift("w", "clocked_in"), shift("out", "not_clocked_in"), shift("up", "upcoming", {startAt: "2026-10-30T21:00:00Z"})]), "en"))
      .toBe("1 of 3 clocked in. Next starts at 5:00 PM. Person out, Not in yet. Person w, Working. Person up, starts at 5:00 PM.");
    expect(facesNote(ready(day), "es")).toBe("Sofía en descanso");
    expect(facesNote(ready([shift("a", "on_break"), shift("b", "on_break")]), "en")).toBe("2 on break");
    expect(facesNote(ready([shift("a", "clocked_in")]), "en")).toBeNull();
  });
  it("says people on the clock without a shift in words, and the next day with shifts", () => {
    expect(unscheduledCount(ready([shift("w", "clocked_in")], {counts: {scheduled: 1, clockedIn: 3, late: 0, notClockedIn: 0}}))).toBe(2);
    expect(unscheduledCount(ready([shift("w", "clocked_in")]), 1)).toBe(0);
    expect(TODAY_COPY.es.unscheduled(2)).toBe("2 personas más poncharon entrada hoy sin tener turno.");
    expect(nextShiftsText("2026-12-09", "en")).toBe("Next shifts: Wednesday, December 9");
    expect(nextShiftsText("2026-12-09", "es")).toBe("Próximos turnos: miércoles, 9 de diciembre");
    expect(initials("Ana María Cruz")).toBe("AC");expect(initials("Luis")).toBe("L");
  });
  it("has the same words in both languages, with no exclamation marks or em dashes", () => {
    expect(Object.keys(TODAY_COPY.es).sort()).toEqual(Object.keys(TODAY_COPY.en).sort());
    expect(JSON.stringify(TODAY_COPY.es) + JSON.stringify(TODAY_COPY.en)).not.toMatch(/[!¡—]/);
  });
});
