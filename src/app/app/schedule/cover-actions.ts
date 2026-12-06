"use server";
import { requireSessionMutationProof } from "@/lib/auth/session";
import { MANAGER_ROLES } from "@/lib/auth/permissions";
import { withOperationalCompany } from "@/lib/company-access/operational-scope.server";
import { listEmployees, listLocations } from "@/lib/data/employees";
import { listHourFairness } from "@/lib/data/hour-fairness";
import { getShiftValidationContext } from "@/lib/data/schedules";
import { rankCoverageCandidates } from "@/lib/scheduling/coverage-ranking";
import { isDateInWeek, isValidWeekStart } from "@/lib/date-utils";

/** `positionId` (Dec 2, 2026, finding 14): cover for the rest of a shift asks for that shift's position; an open seat
 * leaves it out, as before. */
export type CoverSeat = { weekStart: string; date: string; locationId: string; startTime: string; endTime: string; positionId?: string };
export type CoverPerson = { employeeId: string; name: string; weekHours: number; afterHours: number; limit: number; phone: string | null; home: string | null };
export type CoverRead = { state: "ready"; people: CoverPerson[] } | { state: "unavailable"; reason: "scoped" | "invalid" | "failed" };

/** Who can cover (Jose, Nov 29, 2026): the same eligible, ranked people as Find cover (available, no overlapping shift,
 * no approved time off, allowed at the location), for one open seat, read for the sheet over the week. Company-wide
 * authority only; a location-limited Manager keeps the Find cover page. Nothing is written here. */
export async function readCoverPeopleAction(seat: CoverSeat): Promise<CoverRead> {
  const proof = await requireSessionMutationProof();
  if (!MANAGER_ROLES.includes(proof.employee.role)) return { state: "unavailable", reason: "scoped" };
  const { weekStart, date, locationId, startTime, endTime } = seat;
  const positionId = seat.positionId || undefined;
  if (!isValidWeekStart(weekStart) || !isDateInWeek(date, weekStart) || !locationId || !/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)
    || (positionId !== undefined && (typeof positionId !== "string" || positionId.length > 200)))
    return { state: "unavailable", reason: "invalid" };
  try {
    const source = await withOperationalCompany(proof, async () => {
      const [employees, fairness, locations] = await Promise.all([listEmployees(), listHourFairness(weekStart), listLocations()]);
      const fairnessMap = new Map(fairness.map(item => [item.employeeId, item.priorUnderTargetWeeks]));
      const inputs = await Promise.all(employees.filter(employee => employee.active).map(async employee => {
        const context = await getShiftValidationContext({ employeeId: employee.id, locationId, date, weekStart, positionId });
        if (!context) return null;
        return { employeeName: `${employee.firstName} ${employee.lastName}`, role: employee.role, primaryLocationId: employee.primaryLocationId,
          priorUnderTargetWeeks: fairnessMap.get(employee.id) ?? 0,
          rules: { candidate: { employeeId: employee.id, locationId, date, startTime, endTime, isDesignatedLead: false, positionId }, ...context } };
      }));
      const phones = new Map(employees.map(employee => [employee.id, employee.phone || null]));
      return rankCoverageCandidates(inputs.filter(input => input !== null)).map(candidate => {
        const week = candidate.evaluation.projectedHours[0];
        return { employeeId: candidate.employeeId, name: candidate.employeeName, weekHours: candidate.scheduledHours,
          afterHours: week?.projectedHours ?? candidate.scheduledHours, limit: candidate.rules.employee.maximumWeeklyHours ?? 40,
          phone: phones.get(candidate.employeeId) ?? null, home: locations.find(location => location.id === candidate.primaryLocationId)?.shortName ?? null };
      });
    });
    if (source.state !== "ready") return { state: "unavailable", reason: "scoped" };
    return { state: "ready", people: source.data };
  } catch { return { state: "unavailable", reason: "failed" }; }
}
