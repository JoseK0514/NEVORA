import { addDays, isValidWeekStart, weekDates } from '../date-utils';
import { shiftPeriod } from './periods';

export const PLAN_DAYS = [1, 2, 3, 4, 5, 6, 0] as const;
export const MAX_PLAN_ROWS = 40;

export type ShiftPlanRow = {
  days: number[];
  startTime: string;
  endTime: string;
  people: number;
  positionId: string | null;
};
export type ShiftPlanLocation = { locationId: string; expectedRevision: number; rows: ShiftPlanRow[] };
export type WeeklyShiftPlan = { weekStart: string; locations: ShiftPlanLocation[] };
export type PlanAssignment = Pick<ShiftPlanRow, 'startTime' | 'endTime' | 'positionId'> & { date: string; employeeId: string };
export type PlanWindow = Omit<ShiftPlanRow, 'days' | 'positionId'> & { dayOfWeek: number; positionId?: string | null };

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const id = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 200 && value === value.trim() && !/[\p{Cc}\p{Cf}]/u.test(value);
const slotKey = (start: string, end: string, position: string | null) => JSON.stringify([start, end, position]);

export function parseShiftPlanRows(value: unknown): ShiftPlanRow[] | null {
  if (!Array.isArray(value) || value.length > MAX_PLAN_ROWS) return null;
  const used = new Set<string>();
  const rows: ShiftPlanRow[] = [];
  for (const row of value) {
    if (!object(row)) return null;
    const { startTime, endTime, people, positionId, days } = row;
    if (typeof startTime !== 'string' || typeof endTime !== 'string' || !Number.isInteger(people) ||
      Number(people) < 1 || Number(people) > 100 || !(positionId === null || id(positionId)) ||
      !Array.isArray(days) || !days.length || days.length > 7 ||
      new Set(days).size !== days.length || days.some(day => !PLAN_DAYS.some(valid => valid === day))) return null;
    try {
      shiftPeriod({ date: '2000-01-01', startTime, endTime });
    } catch {
      return null;
    }

    const orderedDays = PLAN_DAYS.filter(day => days.includes(day));
    for (const day of orderedDays) {
      const key = day + slotKey(startTime, endTime, positionId);
      if (used.has(key)) return null;
      used.add(key);
    }
    rows.push({ startTime, endTime, people: Number(people), positionId, days: orderedDays });
  }
  return rows;
}

export function parseWeeklyShiftPlan(value: unknown): WeeklyShiftPlan | null {
  if (!object(value) || typeof value.weekStart !== 'string' || !isValidWeekStart(value.weekStart) ||
    !Array.isArray(value.locations) || !value.locations.length || value.locations.length > 100) return null;
  const ids = new Set<string>();
  const locations: ShiftPlanLocation[] = [];
  for (const location of value.locations) {
    if (!object(location) || !id(location.locationId) || ids.has(location.locationId) ||
      !Number.isInteger(location.expectedRevision) || Number(location.expectedRevision) < 0 ||
      Number(location.expectedRevision) >= 2147483647) return null;
    const rows = parseShiftPlanRows(location.rows);
    if (!rows) return null;
    ids.add(location.locationId);
    locations.push({ locationId: location.locationId, expectedRevision: Number(location.expectedRevision), rows });
  }
  return { weekStart: value.weekStart, locations };
}

export function savedShiftRows(windows: readonly PlanWindow[]): ShiftPlanRow[] {
  const groups = new Map<string, ShiftPlanRow>();
  for (const { dayOfWeek, startTime, endTime, people, positionId = null } of windows) {
    const key = JSON.stringify([startTime, endTime, people, positionId]);
    const group = groups.get(key);
    if (group) group.days.push(dayOfWeek);
    else groups.set(key, { days: [dayOfWeek], startTime, endTime, people, positionId });
  }
  return [...groups.values()];
}

/** Match each scheduled person to one seat per exact time, giving qualified seats priority.
 * Shorter or differently timed assignments remain visible as other scheduled shifts. */
export function previewWeeklyShiftPlan(weekStart: string, rows: readonly ShiftPlanRow[], assignments: readonly PlanAssignment[]) {
  const days = weekDates(weekStart).map((date, index) => {
    const remaining = new Set(assignments.filter(shift => shift.date === date));
    const occupied = new Map<string, Set<string>>();
    const slots = rows.filter(row => row.days.includes(PLAN_DAYS[index])).sort((a, b) =>
      a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime) || Number(a.positionId === null) - Number(b.positionId === null)
    ).map(row => {
      const key = slotKey(row.startTime, row.endTime, null);
      const used = occupied.get(key) ?? new Set<string>();
      occupied.set(key, used);
      let assigned = 0;
      for (const shift of remaining) {
        if (row.startTime !== shift.startTime || row.endTime !== shift.endTime || (row.positionId && row.positionId !== shift.positionId)) continue;
        if (used.has(shift.employeeId)) {
          remaining.delete(shift);
          continue;
        }
        if (assigned === row.people) continue;
        used.add(shift.employeeId);
        assigned++;
        remaining.delete(shift);
      }
      return { ...row, assigned, open: row.people - assigned, overnight: row.endTime < row.startTime, endDate: row.endTime < row.startTime ? addDays(date, 1) : date };
    });
    return { date, slots, otherShifts: remaining.size };
  });
  return {
    days,
    open: days.reduce((total, day) => total + day.slots.reduce((sum, slot) => sum + slot.open, 0), 0),
    assigned: days.reduce((total, day) => total + day.slots.reduce((sum, slot) => sum + slot.assigned, 0), 0),
    otherShifts: days.reduce((total, day) => total + day.otherShifts, 0),
  };
}

export function weeklyShiftPlanHref(weekStart: string, locationId?: string) {
  const query = new URLSearchParams({ week: weekStart });
  if (locationId && locationId !== 'all') query.set('locationId', locationId);
  return `/app/schedule/week-plan?${query}`;
}
