import { describe, expect, it } from "@rstest/core";
import { calculateOpenShifts } from "./open-shift-rule";
import { buildShiftBoard, UNCOVERED_NOTE_MINUTES } from "./shift-board";
import type { HealthCoverageWindow, HealthShift } from "./schedule-health";

// Fictional week: Monday Nov 30 – Sunday Dec 6, 2026.
const week = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
const [mon, tue] = week;
const everyDay = (startTime: string, endTime: string, minimumStaff?: number, locationId = "a"): HealthCoverageWindow[] =>
  [0, 1, 2, 3, 4, 5, 6].map(dayOfWeek => ({ locationId, dayOfWeek, startTime, endTime, minimumStaff, positionRequirements: [] }));
const person = (id: string, role = "EMPLOYEE") => ({ id, name: id, role, active: true, eligibleLocationIds: ["a", "b"], positionIds: [] as string[] });
const team = ["ana", "luis", "james", "rosa"].map(id => person(id));
const location = { id: "a", name: "Calle Loíza", minimumStaffPerShift: 1, requiresDesignatedLead: false };
let next = 0;
const shift = (employeeId: string, date: string, startTime: string, endTime: string, extra: Partial<HealthShift> = {}): HealthShift =>
  ({ id: `s${++next}`, employeeId, employeeName: employeeId, locationId: "a", date, startTime, endTime, ...extra });
const open = (blocks: ReturnType<typeof calculateOpenShifts>) => blocks.filter(block => !block.covered);
const board = (windows: HealthCoverageWindow[], shifts: HealthShift[], defaults = new Map([["a", 1]])) => buildShiftBoard({
  dates: week, locations: [{ id: "a", name: "Calle Loíza" }], windows, defaults, names: new Map(),
  shifts: shifts.map(item => ({ ...item, draft: false })),
});

describe("one meaning of open shift (Jose, Dec 2, 2026)", () => {
  it("counts places on a shift time: needs 2 with 1 person is 1 open shift; needs 1 with 4 people is none", () => {
    const blocks = calculateOpenShifts({
      locations: [location], employees: team, weekDates: week, coverageWindows: everyDay("06:00", "14:30", 2),
      shifts: [
        shift("ana", mon, "06:00", "14:30"),
        ...["ana", "luis", "james", "rosa"].map(id => shift(id, tue, "06:00", "14:30")),
      ],
    });
    expect(blocks).toHaveLength(7);
    expect(blocks.find(block => block.date === mon)).toMatchObject({ key: `a|${mon}|06:00|14:30`, requiredStaff: 2, assignedStaff: 1, gap: 1, covered: false });
    expect(blocks.find(block => block.date === tue)).toMatchObject({ assignedStaff: 4, gap: 0, covered: true });
    // The other five days need 2 and have nobody.
    expect(open(blocks).reduce((total, block) => total + block.gap!, 0)).toBe(1 + 5 * 2);
  });

  it("a person working only part of a filled shift time leaves a note, not an open shift", () => {
    const windows = everyDay("06:00", "14:30", 1);
    const shifts = [shift("ana", mon, "06:00", "14:15")];
    const blocks = calculateOpenShifts({ locations: [location], employees: team, weekDates: week, coverageWindows: windows, shifts });
    expect(blocks.find(block => block.date === mon)).toMatchObject({ gap: 0, covered: true });
    expect(open(blocks).map(block => block.date)).not.toContain(mon);
    const cell = board(windows, shifts).locations[0].rows[0].cells[0];
    expect(cell.open).toBe(0);
    expect(cell.uncovered).toEqual([{ startTime: "14:15", endTime: "14:30", minutes: 15, edge: "close" }]);
  });

  it("keeps stretches shorter than the threshold quiet and names a stretch in the middle by its times", () => {
    expect(UNCOVERED_NOTE_MINUTES).toBe(15);
    const windows = everyDay("06:00", "14:30", 1);
    const short = board(windows, [shift("ana", mon, "06:10", "14:30")]).locations[0].rows[0].cells[0];
    expect(short.uncovered).toBeUndefined();
    const split = board(windows, [shift("ana", mon, "06:00", "10:00"), shift("luis", mon, "10:30", "14:30")]).locations[0].rows[0].cells[0];
    expect(split.open).toBe(0);
    expect(split.uncovered).toEqual([{ startTime: "10:00", endTime: "10:30", minutes: 30, edge: null }]);
  });

  it("checks each shift time of a day on its own", () => {
    const windows = [...everyDay("06:00", "14:30", 1), ...everyDay("14:30", "22:00", 2)];
    const blocks = calculateOpenShifts({
      locations: [location], employees: team, weekDates: [mon], coverageWindows: windows,
      shifts: [shift("ana", mon, "06:00", "14:30"), shift("luis", mon, "14:30", "22:00"), shift("james", mon, "15:00", "22:00")],
    });
    expect(blocks.map(block => [block.startTime, block.endTime, block.gap])).toEqual([["06:00", "14:30", 0], ["14:30", "22:00", 0]]);
    const cells = board(windows, [shift("ana", mon, "06:00", "14:30"), shift("luis", mon, "14:30", "22:00"), shift("james", mon, "15:00", "22:00")]).locations[0].rows.map(row => row.cells[0]);
    // The second shift time needs 2 and has 2 people; from 2:30 PM to 3:00 PM only one of them is on.
    expect(cells[1].uncovered).toEqual([{ startTime: "14:30", endTime: "15:00", minutes: 30, edge: null }]);
    expect(cells[0].uncovered).toBeUndefined();
  });

  it("covers an overnight shift time with an overnight worker, and counts last night's worker in a 24-hour day", () => {
    const night = calculateOpenShifts({
      locations: [location], employees: team, weekDates: [mon, tue], coverageWindows: everyDay("22:00", "06:00", 1),
      shifts: [shift("rosa", mon, "22:00", "06:00")],
    });
    expect(night.map(block => [block.date, block.gap])).toEqual([[mon, 0], [tue, 1]]);
    // A shift time that runs all day: Monday's overnight worker covers Tuesday until 6:00 AM, so only 11:45 PM on is a note.
    const allDay = board(everyDay("00:00", "24:00", 1), [shift("rosa", mon, "22:00", "06:00"), shift("ana", tue, "06:00", "14:00"), shift("luis", tue, "14:00", "23:45")]);
    expect(allDay.locations[0].rows[0].cells[1]).toMatchObject({ open: 0, uncovered: [{ startTime: "23:45", endTime: "24:00", minutes: 15, edge: "close" }] });
  });

  it("asks for a Lead on a filled shift time when the rule requires one, and for setup without a staffing rule", () => {
    const people = [person("ana"), person("lead", "LEAD")];
    const lead = calculateOpenShifts({
      locations: [{ ...location, requiresDesignatedLead: true }], employees: people, weekDates: [mon, tue], coverageWindows: everyDay("06:00", "14:30", 1),
      shifts: [shift("ana", mon, "06:00", "14:30"), shift("lead", tue, "06:00", "14:30", { isDesignatedLead: true })],
    });
    expect(lead.map(block => [block.gap, block.leadCovered, block.covered])).toEqual([[0, false, false], [0, true, true]]);
    const setup = calculateOpenShifts({
      locations: [{ ...location, minimumStaffPerShift: null, requiresDesignatedLead: null }], employees: people, weekDates: [mon], coverageWindows: everyDay("06:00", "14:30"), shifts: [],
    });
    expect(setup).toEqual([expect.objectContaining({ gap: null, requiredStaff: null, requiresLead: null, covered: false })]);
  });

  it("counts nobody who can't work the location or whose can't-work was approved", () => {
    const blocks = calculateOpenShifts({
      locations: [location], employees: [person("ana"), { ...person("away"), eligibleLocationIds: ["b"] }], weekDates: [mon], coverageWindows: everyDay("06:00", "14:30", 2),
      shifts: [shift("ana", mon, "06:00", "14:30", { isCalloutApproved: true }), shift("away", mon, "06:00", "14:30")],
    });
    expect(blocks[0]).toMatchObject({ assignedStaff: 0, gap: 2 });
  });
});
