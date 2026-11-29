import { describe, expect, it } from "@rstest/core";
import { buildShiftBoard, dayOfWeek } from "./shift-board-model";

const dates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
const everyDay = (locationId: string, startTime: string, endTime: string, minimumStaff: number) =>
  [0, 1, 2, 3, 4, 5, 6].map(dayOfWeek => ({ locationId, dayOfWeek, startTime, endTime, minimumStaff }));

describe("week by shift", () => {
  it("places each shift in the shift time it overlaps most and counts open seats per day", () => {
    const board = buildShiftBoard({
      asOf: { date: "2026-11-29", time: "12:00" }, dates, locations: [{ id: "a", name: "Calle Loíza" }],
      windows: [...everyDay("a", "06:00", "14:30", 2), ...everyDay("a", "14:30", "20:00", 2)],
      defaults: new Map(),
      shifts: [
        // Stored shift times can carry seconds.
        { id: "s1", date: dates[1], locationId: "a", startTime: "06:00:00", endTime: "14:30:00", employeeId: "luis", draft: false },
        { id: "s2", date: dates[1], locationId: "a", startTime: "07:00", endTime: "15:00", employeeId: "ana", draft: true },
        { id: "s3", date: dates[1], locationId: "a", startTime: "13:00", endTime: "20:00", employeeId: "james", draft: false },
        { id: "s4", date: dates[1], locationId: "a", startTime: "21:00", endTime: "23:00", employeeId: "night", draft: false },
      ],
      names: new Map([["luis", "Luis Torres"], ["ana", "Ana Colón"], ["james", "James Ortiz"], ["night", "Night Crew"]]),
    });
    const [morning, afternoon] = board.locations[0].rows;
    expect(morning.cells[1].people.map(p => p.name)).toEqual(["Ana Colón", "Luis Torres"]);
    expect(morning.cells[1].open).toBe(0);
    expect(afternoon.cells[1].people.map(p => p.name)).toEqual(["James Ortiz"]);
    expect(afternoon.cells[1].open).toBe(1);
    expect(board.locations[0].other[1].people.map(p => p.name)).toEqual(["Night Crew"]);
    // Every other day needs two people in each shift time and has none.
    expect(board.open.filter(seat => seat.date === dates[0])).toEqual([
      { locationId: "a", date: dates[0], startTime: "06:00", endTime: "14:30", open: 2 },
      { locationId: "a", date: dates[0], startTime: "14:30", endTime: "20:00", open: 2 },
    ]);
    expect(board.open).toHaveLength(13);
  });

  it("puts a shift in the shift time it fits best when an all-day window also covers it", () => {
    const board = buildShiftBoard({
      asOf: { date: "2026-11-29", time: "12:00" }, dates, locations: [{ id: "a", name: "Main" }],
      windows: [...everyDay("a", "00:00", "24:00", 1), ...everyDay("a", "06:00", "14:30", 2)], defaults: new Map(),
      shifts: [{ id: "s1", date: dates[1], locationId: "a", startTime: "06:00", endTime: "14:30", employeeId: "luis", draft: false }],
      names: new Map([["luis", "Luis Torres"]]),
    });
    const [allDay, morning] = board.locations[0].rows;
    expect(allDay.startTime).toBe("00:00");
    expect(morning.cells[1].people.map(p => p.name)).toEqual(["Luis Torres"]);
    expect(allDay.cells[1].people).toEqual([]);
  });

  it("needs nobody on a day the shift time doesn't run and uses the location default for blank people", () => {
    const board = buildShiftBoard({
      asOf: { date: "2026-11-29", time: "12:00" }, dates, locations: [{ id: "b", name: "Condado" }],
      windows: [{ locationId: "b", dayOfWeek: 1, startTime: "07:00", endTime: "15:00", minimumStaff: null }],
      defaults: new Map([["b", 3]]), shifts: [], names: new Map(),
    });
    expect(board.locations[0].rows[0].cells.map(cell => cell.need)).toEqual([3, 0, 0, 0, 0, 0, 0]);
    expect(board.open).toEqual([{ locationId: "b", date: dates[0], startTime: "07:00", endTime: "15:00", open: 3 }]);
    expect(dayOfWeek("2026-11-30")).toBe(1);
  });
});

it('records an unfilled past shift without asking someone to cover a period that ended', () => {
  const board = buildShiftBoard({
    asOf: { date: dates[1], time: '14:30' }, dates, locations: [{ id: 'a', name: 'Main' }],
    windows: everyDay('a', '08:00', '14:30', 1), defaults: new Map(), shifts: [], names: new Map(),
  });
  expect(board.locations[0].rows[0].cells[1]).toMatchObject({ open: 1, ended: true });
  expect(board.open.map(seat => seat.date)).toEqual(dates.slice(2));
});

it('keeps an overnight worker in their shift time and closes its open seat at the next morning cutoff', () => {
  const base = {
    asOf: { date: dates[1], time: '04:00' }, dates, locations: [{ id: 'a', name: 'Main' }],
    windows: everyDay('a', '22:00', '06:00', 2), defaults: new Map(),
    shifts: [{ id: 'night', date: dates[0], locationId: 'a', startTime: '22:00', endTime: '06:00', employeeId: 'n', draft: false }],
    names: new Map([['n', 'Night Crew']]),
  };
  const cell = buildShiftBoard(base).locations[0].rows[0].cells[0];
  expect(cell.people.map(person => person.name)).toEqual(['Night Crew']);
  expect(cell).toMatchObject({open: 1, ended: false});
  expect(buildShiftBoard({...base, asOf: {date: dates[1], time: '06:00'}}).open.some(seat => seat.date === dates[0])).toBe(false);
});

it('accepts stored clock seconds and represents an all-day vacancy as one positive range', () => {
  const board = buildShiftBoard({
    asOf: {date: dates[0], time: '02:00'}, dates, locations: [{id:'a', name:'Main'}],
    windows: everyDay('a', '00:00:00', '00:00:00', 1), defaults:new Map(), shifts:[], names:new Map(),
  });
  expect(board.open[0]).toMatchObject({date:dates[0], startTime:'00:00', endTime:'24:00', open:1});
});
