import { isValidWeekStart } from "../date-utils";
import { minutesInWorkweek, shiftPeriod } from "./periods";

export function teamHoursHref(week: string, employee?: string) {
  const query = new URLSearchParams({ week, view: "team" });
  if (employee) query.set("employee", employee);
  return `/app?${query}`;
}

/** Only the canonical internal review URL may be carried through a shift form. */
export function hoursReturnHref(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/app?") || value.length > 1200) return undefined;
  const query = new URLSearchParams(value.slice(5));
  const week = query.get("week"), person = query.get("employee");
  if (!week || !isValidWeekStart(week) || !person || person.length > 200) return undefined;
  const canonical = teamHoursHref(week, person);
  return canonical === value ? canonical : undefined;
}

type Assignment = { id: string; employeeId: string; locationId: string; date: string; startTime: string; endTime: string; isCalloutApproved?: boolean };
type Person = { employeeId: string; employeeName: string; targetWeeklyHours?: number };

export function teamHourRows(week: string, employees: Person[], assignments: Assignment[]) {
  const byPerson = new Map<string, { shifts: Assignment[]; minutes: number }>();
  for (const shift of assignments) {
    if (shift.isCalloutApproved) continue;
    const minutes = minutesInWorkweek(shiftPeriod(shift), week);
    if (!minutes) continue;
    const item = byPerson.get(shift.employeeId) ?? { shifts: [], minutes: 0 };
    item.shifts.push(shift);
    item.minutes += minutes;
    byPerson.set(shift.employeeId, item);
  }
  return employees.map(({ employeeId, employeeName, targetWeeklyHours: targetHours }) => {
    const item = byPerson.get(employeeId);
    const scheduledHours = Math.round((item?.minutes ?? 0) / 60 * 100) / 100;
    const status = targetHours === undefined ? "TARGET_MISSING" : scheduledHours === targetHours ? "ON_TARGET" : scheduledHours < targetHours ? "UNDER" : "OVER";
    return { employeeId, employeeName, scheduledHours, targetHours, status, shifts: item?.shifts ?? [] } as const;
  });
}
