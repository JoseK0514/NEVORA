import type { Position, Workspace } from "../domain";
import { employeeCanWorkLocation, employeeCanWorkPosition } from "./capabilities";
import { isLeadCapable } from "./periods";
import { buildShiftBoard, dayOfWeek } from "./shift-board";
import type { CoverageBlock, HealthCoverageWindow, HealthEmployee, HealthLocation, HealthShift } from "./schedule-health";

/**
 * One meaning of open shift (Jose, Dec 2, 2026): "Open shift means a place on a shift time that nobody fills."
 *
 * One block per shift time per day at each location, from the same board the Schedule draws (shift-board.ts): the
 * people placed in that shift time fill its places, and `gap` is the places nobody fills. Leftover minutes inside a
 * filled shift time are not an open shift here; the Schedule shows them as a note on the day. Home, Things to do, the
 * nav count, the Schedule's open-shift rows, Find cover and the "A shift needs cover" reminder all read these blocks.
 *
 * A designated Lead and required positions are checked on the people in the shift time, so a block can be filled and
 * still need a Lead or a position (as before). A location without a staffing rule yields setup blocks (`gap` null).
 * The minute-by-minute coverage in schedule-health.ts stays for publish checks, coverage minutes and generation.
 */
export function calculateOpenShifts({ shifts, positions = [], workspace, locations, employees, coverageWindows = [], weekDates }: {
  workspace?: Pick<Workspace, "id" | "active">;
  positions?: Position[];
  shifts: HealthShift[];
  locations: HealthLocation[];
  employees: HealthEmployee[];
  coverageWindows?: HealthCoverageWindow[];
  weekDates: string[];
}): CoverageBlock[] {
  const positionMap = new Map(positions.map(position => [position.id, position]));
  const employeeMap = new Map(employees.map(employee => [employee.id, employee]));
  const seen = new Set<string>();
  // The same people health counts: no approved can't-work, each shift once, and only people who can work the location.
  const counted = shifts.filter(shift => {
    if (shift.isCalloutApproved || seen.has(shift.id)) return false;
    seen.add(shift.id);
    const employee = employeeMap.get(shift.employeeId);
    return !!employee && employeeCanWorkLocation(employee, shift.locationId);
  });
  const byId = new Map(counted.map(shift => [shift.id, shift]));
  const defaults = new Map(locations.flatMap(location => location.minimumStaffPerShift != null ? [[location.id, location.minimumStaffPerShift] as const] : []));
  const board = buildShiftBoard({
    dates: weekDates, locations: locations.map(location => ({ id: location.id, name: location.name })),
    windows: coverageWindows.filter(window => locations.some(location => location.id === window.locationId)),
    defaults, names: new Map(),
    shifts: counted.map(shift => ({ id: shift.id, date: shift.date, locationId: shift.locationId, startTime: shift.startTime, endTime: shift.endTime, employeeId: shift.employeeId, draft: false })),
  });
  const blocks: CoverageBlock[] = [];
  for (const boardLocation of board.locations) {
    const location = locations.find(item => item.id === boardLocation.id)!;
    const configured = location.minimumStaffPerShift != null && typeof location.requiresDesignatedLead === "boolean";
    for (const row of boardLocation.rows) for (const cell of row.cells) {
      if (!cell.need) continue;
      const window = coverageWindows.find(item => item.locationId === location.id && item.dayOfWeek === dayOfWeek(cell.date) &&
        item.startTime.slice(0, 5) === row.startTime && (row.endTime === "24:00" ? ["24:00", "00:00"].includes(item.endTime.slice(0, 5)) : item.endTime.slice(0, 5) === row.endTime));
      const people = cell.people.map(person => byId.get(person.shiftId)!);
      const leadNames = [...new Set(people.filter(shift => shift.isDesignatedLead && isLeadCapable(employeeMap.get(shift.employeeId)?.role))
        .map(shift => shift.employeeName ?? shift.employeeId))];
      const requiresLead = configured ? location.requiresDesignatedLead! : null;
      const leadCovered = requiresLead !== null && (!requiresLead || leadNames.length > 0);
      const positionCoverage = (window?.positionRequirements ?? []).map(requirement => {
        const position = positionMap.get(requirement.positionId);
        const assigned = new Set(people.filter(shift => shift.positionId === requirement.positionId && position && (!workspace || position.workspaceId === workspace.id) &&
          employeeCanWorkPosition({ employeePositionIds: employeeMap.get(shift.employeeId)!.positionIds, position })).map(shift => shift.employeeId)).size;
        return { positionId: requirement.positionId, positionName: position?.name ?? requirement.positionId, assigned, required: requirement.quantity, missing: Math.max(0, requirement.quantity - assigned) };
      });
      const positionsCovered = positionCoverage.every(position => position.missing === 0);
      const requiredStaff = configured ? cell.need : null;
      const gap = configured ? cell.open : null;
      const staffCovered = gap === 0;
      blocks.push({
        key: [location.id, cell.date, row.startTime, row.endTime].join("|"),
        locationId: location.id, locationName: location.name, date: cell.date, startTime: row.startTime, endTime: row.endTime,
        assignedStaff: cell.people.length, requiredStaff, gap, staffCovered, requiresLead, leadCovered, leadNames,
        positionCoverage, positionsCovered, covered: staffCovered && leadCovered && positionsCovered,
      });
    }
  }
  return blocks.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.locationName.localeCompare(b.locationName));
}
