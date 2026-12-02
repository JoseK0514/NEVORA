/** Week by shift (Jose, Nov 29, 2026): each location's shift times as rows and the week's days as columns. A shift sits
 * in the shift time it overlaps most at its location that day; a shift that overlaps none is listed under "Other shifts".
 * Seats are people: a shift time needing 2 with 1 person assigned has 1 open seat.
 *
 * One meaning of open shift (Jose, Dec 2, 2026): an open shift is a place on a shift time that nobody fills, the count
 * this board makes. The server's open-shift rule (open-shift-rule.ts) builds the same board, so Home, Things to do, the
 * reminders and the Schedule read one number. Minutes inside a filled shift time that nobody works are not an open
 * shift: they are a quiet note on the cell ("15 min uncovered at close"), from UNCOVERED_NOTE_MINUTES up.
 * Pure, so the page, the server and tests share it. */
import { addDays, isAllDayRange } from "../date-utils";
import { businessDateStart, shiftPeriod, timeMinutes } from "./periods";
import { groupShiftTimes, type CoverageWindowLike } from "./shift-times";

export type BoardShift = { id: string; date: string; locationId: string; startTime: string; endTime: string; employeeId: string; draft: boolean; changed?: boolean };
export type BoardPerson = { shiftId: string; employeeId: string; name: string; startTime: string; endTime: string; draft: boolean; changed?: boolean };
/** A stretch inside a filled shift time with fewer people working than it needs. `edge` says it touches the day's
 * opening (the first shift time's start) or close (the last shift time's end) at this location. */
export type UncoveredStretch = { startTime: string; endTime: string; minutes: number; edge: "open" | "close" | null };
export type BoardCell = { date: string; people: BoardPerson[]; need: number; open: number; ended?: boolean;
  /** Filled cells only: the uncovered minutes worth a note (UNCOVERED_NOTE_MINUTES or longer each). */ uncovered?: UncoveredStretch[] };
export type BoardRow = { startTime: string; endTime: string; cells: BoardCell[] };
export type BoardLocation = { id: string; name: string; rows: BoardRow[]; other: BoardCell[] };
export type OpenSeat = { locationId: string; date: string; startTime: string; endTime: string; open: number };
export type ShiftBoard = { locations: BoardLocation[]; open: OpenSeat[] };

/** The shortest uncovered stretch inside a filled shift time worth a note (Dec 2, 2026; Jose reviews it). Shorter
 * hand-over overlaps and gaps are normal and stay quiet. */
export const UNCOVERED_NOTE_MINUTES = 15;

export const dayOfWeek = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
// Stored times can carry seconds ("06:00:00"); overlap is measured on hours and minutes.
function span(startTime: string, endTime: string) {
  const start = timeMinutes(startTime.slice(0, 5));
  const end = timeMinutes(endTime.slice(0, 5), true);
  return [start, isAllDayRange(startTime, endTime) ? 1440 : end < start ? end + 1440 : end] as const;
}
function overlap(a: readonly [number, number], b: readonly [number, number]) { return Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])); }
const clockOf = (minutes: number) => {
  const value = minutes === 1440 ? 1440 : ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
};

/** Stretches of a shift time's span with fewer than `need` different people working at the location. Shifts from the
 * day before and after count where they reach into the span (an overnight worker covers the early hours). */
function uncoveredStretches(window: readonly [number, number], need: number, shifts: readonly { employeeId: string; span: readonly [number, number] }[]) {
  const points = new Set<number>([window[0], window[1]]);
  for (const shift of shifts) for (const point of shift.span) if (point > window[0] && point < window[1]) points.add(point);
  const sorted = [...points].sort((a, b) => a - b);
  const stretches: [number, number][] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const [from, to] = [sorted[i], sorted[i + 1]];
    const working = new Set(shifts.filter(shift => shift.span[0] < to && shift.span[1] > from).map(shift => shift.employeeId)).size;
    if (working >= need) continue;
    const last = stretches.at(-1);
    if (last && last[1] === from) last[1] = to; else stretches.push([from, to]);
  }
  return stretches;
}

export function buildShiftBoard(input: {
  /** The business date and time now; without it nothing has ended (the server's rule leaves "ended" to its readers). */
  asOf?: { date: string; time: string };
  dates: readonly string[]; locations: readonly { id: string; name: string }[]; windows: readonly CoverageWindowLike[];
  defaults: ReadonlyMap<string, number>; shifts: readonly BoardShift[]; names: ReadonlyMap<string, string>;
}): ShiftBoard {
  const now = input.asOf ? businessDateStart(input.asOf.date) + timeMinutes(input.asOf.time) : null;
  const windows = input.windows.map(window => ({
    ...window, startTime: window.startTime.slice(0, 5),
    endTime: isAllDayRange(window.startTime, window.endTime) ? "24:00" : window.endTime.slice(0, 5),
  }));
  const groups = groupShiftTimes(windows, input.defaults);
  const needFor = new Map<string, number>();
  for (const window of windows)
    needFor.set(`${window.locationId}|${window.dayOfWeek}|${window.startTime}|${window.endTime}`, window.minimumStaff ?? input.defaults.get(window.locationId) ?? 1);
  const open: OpenSeat[] = [];
  const locations = input.locations.map(location => {
    const times = groups.get(location.id) ?? [];
    const rows: BoardRow[] = times.map(time => ({ startTime: time.startTime, endTime: time.endTime, cells: input.dates.map(date => ({ date, people: [], need: needFor.get(`${location.id}|${dayOfWeek(date)}|${time.startTime}|${time.endTime}`) ?? 0, open: 0 })) }));
    const other: BoardCell[] = input.dates.map(date => ({ date, people: [], need: 0, open: 0 }));
    const here = input.shifts.filter(item => item.locationId === location.id);
    for (const shift of here) {
      const index = input.dates.indexOf(shift.date);
      if (index < 0) continue;
      const person: BoardPerson = { shiftId: shift.id, employeeId: shift.employeeId, name: input.names.get(shift.employeeId) ?? "",
        startTime: shift.startTime, endTime: shift.endTime, draft: shift.draft, changed: shift.changed };
      const own = span(shift.startTime, shift.endTime);
      // The best fit, not the biggest overlap: overlap over the two spans together, so a 6:00 AM – 2:30 PM shift sits in a
      // 6:00 AM – 2:30 PM shift time rather than in an all-day window that also covers it.
      let best = -1, bestFit = 0;
      rows.forEach((row, i) => {
        if (!row.cells[index].need) return;
        const window = span(row.startTime, row.endTime), amount = overlap(own, window);
        const fit = amount / (Math.max(own[1], window[1]) - Math.min(own[0], window[0]));
        if (amount > 0 && fit > bestFit) { best = i; bestFit = fit; }
      });
      (best >= 0 ? rows[best].cells[index] : other[index]).people.push(person);
    }
    input.dates.forEach((date, index) => {
      const staffed = rows.filter(row => row.cells[index].need);
      if (!staffed.length) return;
      const opening = Math.min(...staffed.map(row => span(row.startTime, row.endTime)[0]));
      const close = Math.max(...staffed.map(row => span(row.startTime, row.endTime)[1]));
      // Every shift at this location that can reach into the day, on one minute line that starts at this day's midnight.
      const nearby = here.flatMap(shift => {
        const offset = shift.date === date ? 0 : shift.date === addDays(date, -1) ? -1440 : shift.date === addDays(date, 1) ? 1440 : null;
        if (offset === null) return [];
        const own = span(shift.startTime, shift.endTime);
        return [{ employeeId: shift.employeeId, span: [own[0] + offset, own[1] + offset] as const }];
      });
      for (const row of staffed) {
        const cell = row.cells[index];
        if (cell.people.length < cell.need) continue;
        const window = span(row.startTime, row.endTime);
        const stretches = uncoveredStretches(window, cell.need, nearby)
          .filter(([from, to]) => to - from >= UNCOVERED_NOTE_MINUTES)
          .map(([from, to]) => ({ startTime: clockOf(from), endTime: clockOf(to), minutes: to - from,
            edge: to === close ? "close" as const : from === opening ? "open" as const : null }));
        if (stretches.length) cell.uncovered = stretches;
      }
    });
    for (const row of rows) for (const cell of row.cells) {
      cell.people.sort((a, b) => a.name.localeCompare(b.name));
      cell.open = Math.max(0, cell.need - cell.people.length);
      if (cell.open && now !== null) cell.ended = shiftPeriod({ date: cell.date, startTime: row.startTime, endTime: row.endTime }).end <= now;
      if (cell.open && !cell.ended) open.push({ locationId: location.id, date: cell.date, startTime: row.startTime, endTime: row.endTime, open: cell.open });
    }
    for (const cell of other) cell.people.sort((a, b) => a.name.localeCompare(b.name));
    return { id: location.id, name: location.name, rows, other };
  });
  open.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.locationId.localeCompare(b.locationId));
  return { locations, open };
}
