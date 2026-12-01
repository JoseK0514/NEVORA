/** Week by shift (Jose, Nov 29, 2026): each location's shift times as rows and the week's days as columns. A shift sits
 * in the shift time it overlaps most at its location that day; a shift that overlaps none is listed under "Other shifts".
 * Seats are people: a shift time needing 2 with 1 person assigned has 1 open seat. Pure, so the page and tests share it. */
import { isAllDayRange } from "@/lib/date-utils";
import { businessDateStart, shiftPeriod, timeMinutes } from "@/lib/scheduling/periods";
import { groupShiftTimes, type CoverageWindowLike } from "./shift-times/shift-times-model";

export type BoardShift = { id: string; date: string; locationId: string; startTime: string; endTime: string; employeeId: string; draft: boolean; changed?: boolean };
export type BoardPerson = { shiftId: string; employeeId: string; name: string; startTime: string; endTime: string; draft: boolean; changed?: boolean };
export type BoardCell = { date: string; people: BoardPerson[]; need: number; open: number; ended?: boolean };
export type BoardRow = { startTime: string; endTime: string; cells: BoardCell[] };
export type BoardLocation = { id: string; name: string; rows: BoardRow[]; other: BoardCell[] };
export type OpenSeat = { locationId: string; date: string; startTime: string; endTime: string; open: number };
export type ShiftBoard = { locations: BoardLocation[]; open: OpenSeat[] };

export const dayOfWeek = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
// Stored times can carry seconds ("06:00:00"); overlap is measured on hours and minutes.
function span(startTime: string, endTime: string) {
  const start = timeMinutes(startTime.slice(0, 5));
  const end = timeMinutes(endTime.slice(0, 5), true);
  return [start, isAllDayRange(startTime, endTime) ? 1440 : end < start ? end + 1440 : end] as const;
}
function overlap(a: readonly [number, number], b: readonly [number, number]) { return Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])); }

export function buildShiftBoard(input: {
  asOf: { date: string; time: string };
  dates: readonly string[]; locations: readonly { id: string; name: string }[]; windows: readonly CoverageWindowLike[];
  defaults: ReadonlyMap<string, number>; shifts: readonly BoardShift[]; names: ReadonlyMap<string, string>;
}): ShiftBoard {
  const now = businessDateStart(input.asOf.date) + timeMinutes(input.asOf.time);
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
    for (const shift of input.shifts.filter(item => item.locationId === location.id)) {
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
    for (const row of rows) for (const cell of row.cells) {
      cell.people.sort((a, b) => a.name.localeCompare(b.name));
      cell.open = Math.max(0, cell.need - cell.people.length);
      if (cell.open) cell.ended = shiftPeriod({ date: cell.date, startTime: row.startTime, endTime: row.endTime }).end <= now;
      if (cell.open && !cell.ended) open.push({ locationId: location.id, date: cell.date, startTime: row.startTime, endTime: row.endTime, open: cell.open });
    }
    for (const cell of other) cell.people.sort((a, b) => a.name.localeCompare(b.name));
    return { id: location.id, name: location.name, rows, other };
  });
  open.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.locationId.localeCompare(b.locationId));
  return { locations, open };
}
