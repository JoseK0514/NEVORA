import { describe, expect, it } from '@rstest/core';
import { parseToday, projectToday, shiftStatus, STATUS_TEXT } from "./project";

const now = Date.parse("2030-10-16T14:00:00Z"); // 10:00 in Puerto Rico
const at = (offsetMinutes: number) => new Date(now + offsetMinutes * 60_000).toISOString();
const shift = (id: string, startOffset: number, endOffset: number, extra: Record<string, unknown> = {}) => ({
  id, employeeId: `E-${id}`, employeeName: `Fictional ${id}`, locationId: "L1", locationName: "Main", positionName: null,
  date: "2030-10-16", startAt: at(startOffset), endAt: at(endOffset), ...extra,
});
const entry = (employeeId: string, inOffset: number, outOffset: number | null, extra: Record<string, unknown> = {}) => ({
  id: `T-${employeeId}-${inOffset}`, employeeId, locationId: "L1", clockInAt: at(inOffset), clockOutAt: outOffset === null ? null : at(outOffset), onBreak: false, ...extra,
});
const source = (shifts: unknown[], entries: unknown[] = []) => ({ observedAt: at(0), expiresAt: at(30), timeZone: "America/Puerto_Rico", today: "2030-10-16", shifts, entries });
const ready = (value: ReturnType<typeof projectToday>) => { if (value.state !== "ready") throw Error("not ready"); return value; };

describe("shiftStatus", () => {
  it('reports elapsed whole late minutes and leaves missing punches unknown',()=>{
    const s={startAt:at(-60),endAt:at(420)};
    expect(shiftStatus(s,[entry('E',-41.5,null)],now)).toMatchObject({late:true,lateMinutes:18});
    expect(shiftStatus(s,[entry('E',-61,null)],now)).toMatchObject({late:false,lateMinutes:0});
    expect(shiftStatus(s,[],now)).toMatchObject({late:false,lateMinutes:null});
  });
  it("names each state factually", () => {
    const s = { startAt: at(0), endAt: at(480) };
    expect(shiftStatus({ startAt: at(30), endAt: at(510) }, [], now).status).toBe("upcoming");
    expect(shiftStatus({ startAt: at(-4), endAt: at(476) }, [], now).status).toBe("starting");
    expect(shiftStatus({ startAt: at(-5), endAt: at(475) }, [], now).status).toBe("not_clocked_in");
    expect(shiftStatus({ startAt: at(-480), endAt: at(-1) }, [], now).status).toBe("no_punches");
    expect(shiftStatus(s, [entry("E", -2, null)], now)).toMatchObject({ status: "clocked_in", late: false });
    expect(shiftStatus(s, [entry("E", -2, null, { onBreak: true })], now).status).toBe("on_break");
    expect(shiftStatus({ startAt: at(-240), endAt: at(-1) }, [entry("E", -239, -2)], now)).toMatchObject({ status: "done", late: true });
    expect(STATUS_TEXT.not_clocked_in).toBe("Started, not clocked in");
    expect(Object.values(STATUS_TEXT).join(" ")).not.toMatch(/no-show|absent/i);
  });
});

describe("projectToday", () => {
  it("counts scheduled, clocked in, late and started-not-clocked-in", () => {
    const today = ready(projectToday(source(
      [shift("A", -60, 420), shift("B", -30, 450), shift("C", -20, 460), shift("D", 120, 600), shift("E", -600, -120)],
      [entry("E-A", -70, null, {capturedMatch: {shiftId: "A"}}), entry("E-B", -12, null, { onBreak: true }), entry("E-X", -15, null)],
    )));
    expect(today.counts).toEqual({ scheduled: 5, clockedIn: 3, late: 1, notClockedIn: 1 });
    expect(Object.fromEntries(today.shifts.map(s => [s.id, s.status]))).toEqual({ E: "no_punches", A: "clocked_in", B: "on_break", C: "not_clocked_in", D: "upcoming" });
    expect(today.missed.map(s => s.id)).toEqual(["E", "C"]);
  });

  it("counts anyone on the clock at the shift's location while the shift runs, including an early punch", () => {
    expect(ready(projectToday(source([shift("A", -10, 470)], [entry("E-A", -95, null)]))).shifts[0]).toMatchObject({ status: "clocked_in", late: false, lateMinutes: 0, firstClockInAt: at(-95) });
    expect(ready(projectToday(source([shift("A", -10, 470)], [entry("E-A", -9, null)]))).shifts[0]).toMatchObject({ status: "clocked_in", late: true, lateMinutes: 1 });
    expect(ready(projectToday(source([shift("A", 60, 540)], [entry("E-A", -40, -35)]))).shifts[0].status).toBe("upcoming");
    // Someone else's punch, or the same person at another location, never counts.
    expect(ready(projectToday(source([shift("A", -10, 470)], [entry("E-B", -12, null)]))).shifts[0].status).toBe("not_clocked_in");
    expect(ready(projectToday(source([shift("A", -10, 470)], [entry("E-A", -12, null, { locationId: "L2" })]))).shifts[0].status).toBe("not_clocked_in");
  });

  it("counts open punches while honoring the recorded shift match", () => {
    const rows = [shift("A", -5, 470), shift("next", 60, 120, {employeeId: "E-A"})];
    const unmatched = ready(projectToday(source(rows, [entry("E-A", -10, null, {capturedMatch: {shiftId: null}})])));
    expect(unmatched.counts).toMatchObject({ clockedIn: 1, notClockedIn: 0 });
    expect(unmatched.shifts.map(x => x.status)).toEqual(["clocked_in", "upcoming"]);
    expect(unmatched.missed).toEqual([]);

    const matched = ready(projectToday(source(rows, [entry("E-A", -10, null, {capturedMatch: {shiftId: "A"}})])));
    expect(matched.shifts.map(x => x.status)).toEqual(["clocked_in", "upcoming"]);
    // A closed punch that overlaps the shift finishes it, matched or not.
    const closedUnmatched = ready(projectToday(source(rows, [entry("E-A", -10, -1, {capturedMatch: {shiftId: null}})])));
    expect(closedUnmatched.shifts.map(x => x.status)).toEqual(["done", "upcoming"]);
  });

  it("shows an early open punch on the running shift as clocked in, not late, and keeps it out of the missed list", () => {
    const today = ready(projectToday(source([shift("A", -240, 120), shift("B", -240, 120)],
      [entry("E-A", -242, null, { capturedMatch: { shiftId: null } }), entry("E-B", -242, null, { onBreak: true })])));
    expect(today.shifts.map(s => [s.id, s.status, s.late, s.firstClockInAt])).toEqual([["A", "clocked_in", false, at(-242)], ["B", "on_break", false, at(-242)]]);
    expect(today.counts).toEqual({ scheduled: 2, clockedIn: 2, late: 0, notClockedIn: 0 });
    expect(today.missed).toEqual([]);
  });

  it("finishes an ended shift from an early closed punch that overlaps it, never 'No punches recorded'", () => {
    const today = ready(projectToday(source([shift("A", -480, -2)], [entry("E-A", -485, -1, { capturedMatch: { shiftId: null } })])));
    expect(today.shifts[0]).toMatchObject({ status: "done", late: false, firstClockInAt: at(-485) });
    expect(today.missed).toEqual([]);
    // A closed punch that ended before the shift began does not count.
    expect(ready(projectToday(source([shift("A", -480, -2)], [entry("E-A", -540, -481)]))).shifts[0].status).toBe("no_punches");
  });

  it("counts an unmatched punch only from 90 minutes before the start; a tablet match counts regardless", () => {
    const status = (inOffset: number, extra: Record<string, unknown> = {}) =>
      ready(projectToday(source([shift("A", -10, 470)], [entry("E-A", inOffset, null, extra)]))).shifts[0].status;
    expect(status(-99)).toBe("clocked_in"); // 89 min before the start
    expect(status(-100)).toBe("clocked_in"); // exactly 90 min
    expect(status(-101)).toBe("not_clocked_in"); // 91 min
    expect(status(-101, { capturedMatch: { shiftId: null } })).toBe("not_clocked_in");
    expect(status(-101, { capturedMatch: { shiftId: "A" } })).toBe("clocked_in");
    // A forgotten open punch from the previous day never marks today's running shift clocked in.
    const forgotten = ready(projectToday(source([shift("A", -10, 470)], [entry("E-A", -24 * 60 - 30, null)])));
    expect(forgotten.shifts[0]).toMatchObject({ status: "not_clocked_in", firstClockInAt: null });
    expect(forgotten.counts).toMatchObject({ clockedIn: 1, notClockedIn: 1 });
    expect(forgotten.missed.map(s => s.id)).toEqual(["A"]);
  });

  it("never takes a punch the tablet matched to another shift", () => {
    const rows = [shift("A", -30, 450), shift("other", -60, 30, { employeeId: "E-A" })];
    const today = ready(projectToday(source(rows, [entry("E-A", -35, null, { capturedMatch: { shiftId: "other" } })])));
    expect(Object.fromEntries(today.shifts.map(s => [s.id, s.status]))).toEqual({ other: "clocked_in", A: "not_clocked_in" });
    expect(today.counts.notClockedIn).toBe(1);
    // A match to a shift that is not shown today attaches to nothing.
    const gone = ready(projectToday(source([shift("A", -30, 450)], [entry("E-A", -35, null, { capturedMatch: { shiftId: "yesterday" } })])));
    expect(gone.shifts[0].status).toBe("not_clocked_in");
    expect(gone.counts).toMatchObject({ clockedIn: 1, notClockedIn: 1 });
  });

  it("carries one punch through back-to-back or split shifts, and leaves a later shift upcoming", () => {
    const employeeId = "E-A";
    // A punch at the morning start, never closed, covers the afternoon too: the afternoon starts 55 minutes after
    // the morning ends. The evening hasn't started, so it stays upcoming. Nobody shows as missed.
    const split = ready(projectToday(source(
      [shift("morning", -300, -60, { employeeId }), shift("afternoon", -5, 235, { employeeId }), shift("evening", 300, 480, { employeeId })],
      [entry(employeeId, -300, null)],
    )));
    expect(split.shifts.map(s => [s.id, s.status])).toEqual([["morning", "clocked_in"], ["afternoon", "clocked_in"], ["evening", "upcoming"]]);
    expect(split.missed).toEqual([]);
    expect(split.counts).toMatchObject({ clockedIn: 1, notClockedIn: 0 });
    // A punch within 90 minutes of both shift starts shows on both.
    const near = ready(projectToday(source(
      [shift("short", -60, -10, { employeeId }), shift("next", -5, 235, { employeeId })],
      [entry(employeeId, -60, null)],
    )));
    expect(near.shifts.map(s => [s.id, s.status])).toEqual([["short", "clocked_in"], ["next", "clocked_in"]]);
    // A closed punch over two shifts with a 20-minute gap finishes both, never "No punches recorded".
    const closed = ready(projectToday(source(
      [shift("first", -300, -120, { employeeId }), shift("second", -100, -10, { employeeId })],
      [entry(employeeId, -305, -20)],
    )));
    expect(closed.shifts.map(s => [s.id, s.status])).toEqual([["first", "done"], ["second", "done"]]);
    // A gap of more than 90 minutes breaks the chain: the forgotten morning punch doesn't count for the afternoon.
    const gap = ready(projectToday(source(
      [shift("morning", -400, -200, { employeeId }), shift("afternoon", -30, 210, { employeeId })],
      [entry(employeeId, -400, null)],
    )));
    expect(gap.shifts.map(s => [s.id, s.status])).toEqual([["morning", "clocked_in"], ["afternoon", "not_clocked_in"]]);
    expect(gap.missed.map(s => s.id)).toEqual(["afternoon"]);
    // A tablet match stays with its own shift and does not carry on.
    const matched = ready(projectToday(source(
      [shift("short", -60, -10, { employeeId }), shift("next", -5, 235, { employeeId })],
      [entry(employeeId, -60, null, { capturedMatch: { shiftId: "short" } })],
    )));
    expect(matched.shifts.map(s => [s.id, s.status])).toEqual([["short", "clocked_in"], ["next", "not_clocked_in"]]);
    // Two people with early punches on the same shift time each keep their own row.
    const pair = ready(projectToday(source([shift("A", -10, 470), shift("B", -10, 470)], [entry("E-A", -12, null), entry("E-B", -13, null)])));
    expect(pair.shifts.map(s => s.status)).toEqual(["clocked_in", "clocked_in"]);
    expect(pair.counts).toMatchObject({ clockedIn: 2, notClockedIn: 0 });
  });

  it("keeps yesterday's overnight shift only while it is still running", () => {
    const running = shift("N", -600, 60, { date: "2030-10-15" }), ended = shift("M", -900, -30, { date: "2030-10-15" });
    const today = ready(projectToday(source([running, ended])));
    expect(today.shifts.map(s => s.id)).toEqual(["N"]);
  });

  it("does not use a closed morning punch for the same person's afternoon shift", () => {
    const employeeId = "E-A";
    const today = ready(projectToday(source(
      [shift("morning", -315, -75, { employeeId }), shift("afternoon", -15, 225, { employeeId })],
      [entry(employeeId, -315, -75)],
    )));
    expect(today.shifts.map(s => [s.id, s.status])).toEqual([
      ["morning", "done"], ["afternoon", "not_clocked_in"],
    ]);
    expect(today.missed.map(s => s.id)).toEqual(["afternoon"]);
    expect(today.counts.notClockedIn).toBe(1);
    expect(today.shifts[1].firstClockInAt).toBeNull();
  });

  it("refuses malformed or expired sources instead of guessing", () => {
    expect(projectToday(null).state).toBe("unavailable");
    expect(projectToday({ ...source([shift("A", 0, 60)]), expiresAt: at(-1) }).state).toBe("unavailable");
    expect(projectToday(source([shift("A", 0, 60), shift("A", 0, 60)])).state).toBe("unavailable");
    expect(projectToday(source([shift("A", 60, 30)])).state).toBe("unavailable");
    expect(projectToday(source([shift("A", 0, 60)], [entry("E-A", 5, null)])).state).toBe("unavailable");
    expect(projectToday(source([{ ...shift("A", 0, 60), employeeName: "" }])).state).toBe("unavailable");
  });
});

describe("parseToday", () => {
  it("accepts a projected snapshot and refuses tampered ones", () => {
    const today = projectToday(source([shift("A", -30, 450)]));
    expect(parseToday(JSON.parse(JSON.stringify(today)))).toEqual(today);
    expect(parseToday({ ...today, counts: { ...(today as { counts: object }).counts, late: -1 } }).state).toBe("unavailable");
    expect(parseToday({ ...today, shifts: [{ ...(today as { shifts: object[] }).shifts[0], status: "no_show" }] }).state).toBe("unavailable");
    expect(parseToday({ state: "unavailable", reason: "access_denied" })).toEqual({ state: "unavailable", reason: "access_denied" });
    expect(parseToday("x").state).toBe("unavailable");
  });
});

// Finding 14 (Dec 2, 2026): the published position travels with each shift, so cover asks for the same position; a read
// without it (older servers, previews) still parses.
it('carries an optional position id through the projection and the browser check', () => {
  const observedAt = "2026-12-02T20:00:00.000Z";
  const source = { observedAt, expiresAt: "2026-12-02T20:01:00.000Z", timeZone: "America/Puerto_Rico", today: "2026-12-02", entries: [], shifts: [
    { id: "a", employeeId: "E-a", employeeName: "Fictional A", locationId: "L1", locationName: "Main", positionName: "Barista", positionId: "pos-1", date: "2026-12-02", startAt: "2026-12-02T18:00:00.000Z", endAt: "2026-12-02T23:00:00.000Z" },
    { id: "b", employeeId: "E-b", employeeName: "Fictional B", locationId: "L1", locationName: "Main", positionName: null, positionId: null, date: "2026-12-02", startAt: "2026-12-02T18:00:00.000Z", endAt: "2026-12-02T23:00:00.000Z" },
  ] };
  const today = projectToday(source);
  if (today.state !== "ready") throw new Error("unavailable");
  expect(today.shifts.map(shift => shift.positionId)).toEqual(["pos-1", undefined]);
  expect(parseToday(JSON.parse(JSON.stringify(today))).state).toBe("ready");
  expect(projectToday({ ...source, shifts: [{ ...source.shifts[0], positionId: 7 }] }).state).toBe("unavailable");
  const { positionId: _drop, ...older } = today.shifts[0];
  expect(parseToday(JSON.parse(JSON.stringify({ ...today, shifts: [older], missed: [] }))).state).toBe("ready");
});

it('preserves validated pending open-shift counts and rejects malformed counts', () => {
  for (const count of [0,1,12]) {
    const result = ready(projectToday({...source([]),pendingOpenShiftClaims:count}));
    expect(result.pendingOpenShiftClaims).toBe(count);
    expect(parseToday(result).state).toBe('ready');
  }
  for (const count of [-1,1.5,'2',null]) {
    expect(projectToday({...source([]),pendingOpenShiftClaims:count}).state).toBe('unavailable');
    expect(parseToday({...ready(projectToday(source([]))),pendingOpenShiftClaims:count}).state).toBe('unavailable');
  }
});
