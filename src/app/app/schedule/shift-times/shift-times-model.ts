/** Shift times (Jose, Nov 29, 2026): the per-day coverage windows of a location, read back as the shift times an Owner
 * thinks in ("6:00 AM – 2:30 PM, 2 people, Mon–Sun"). Pure, so the page and its tests share it. */

export type CoverageWindowLike = { locationId: string; dayOfWeek: number; startTime: string; endTime: string; minimumStaff?: number | null };
export type ShiftTime = { locationId: string; startTime: string; endTime: string; people: number; days: number[]; mixedPeople: boolean };

/** Monday first, the order every row and the day picker use. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function groupShiftTimes(windows: readonly CoverageWindowLike[], defaults: ReadonlyMap<string, number>): Map<string, ShiftTime[]> {
  const groups = new Map<string, { locationId: string; startTime: string; endTime: string; staff: Map<number, number>; days: Set<number> }>();
  for (const window of windows) {
    const key = `${window.locationId}|${window.startTime}|${window.endTime}`;
    const group = groups.get(key) ?? { locationId: window.locationId, startTime: window.startTime, endTime: window.endTime, staff: new Map(), days: new Set() };
    const people = window.minimumStaff ?? defaults.get(window.locationId) ?? 1;
    group.staff.set(people, (group.staff.get(people) ?? 0) + 1);
    group.days.add(window.dayOfWeek);
    groups.set(key, group);
  }
  const byLocation = new Map<string, ShiftTime[]>();
  for (const group of groups.values()) {
    // The number most of its days use; a shift time whose days differ says so rather than hiding it.
    const people = [...group.staff.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
    const list = byLocation.get(group.locationId) ?? [];
    list.push({ locationId: group.locationId, startTime: group.startTime, endTime: group.endTime, people, mixedPeople: group.staff.size > 1,
      days: WEEK_ORDER.filter(day => group.days.has(day)) });
    byLocation.set(group.locationId, list);
  }
  for (const list of byLocation.values()) list.sort((a, b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime));
  return byLocation;
}

/** "Mon–Sun", "Mon–Fri", "Mon–Wed, Fri, Sun": runs of three or more days are ranges, in Monday-first order. */
export function daysText(days: readonly number[], names: Readonly<Record<number, string>>) {
  const ordered = WEEK_ORDER.filter(day => days.includes(day));
  const parts: string[] = [];
  for (let i = 0; i < ordered.length;) {
    let j = i;
    while (j + 1 < ordered.length && WEEK_ORDER.indexOf(ordered[j + 1]) === WEEK_ORDER.indexOf(ordered[j]) + 1) j++;
    if (j - i >= 2) parts.push(`${names[ordered[i]]}–${names[ordered[j]]}`);
    else for (let k = i; k <= j; k++) parts.push(names[ordered[k]]);
    i = j + 1;
  }
  return parts.join(", ");
}

/** Morning before noon, afternoon before 5 PM, evening after: the shift time's name when it has none of its own. */
export function partOfShift(startTime: string): "morning" | "afternoon" | "evening" {
  const hour = Number(startTime.slice(0, 2));
  return hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
}

/** Quarter-hour choices for the start and end pickers; the end can be midnight ("24:00"). */
export function timeChoices(end = false) {
  const list: string[] = [];
  for (let minutes = end ? 15 : 0; minutes <= (end ? 24 * 60 : 24 * 60 - 15); minutes += 15)
    list.push(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
  return list;
}
