/** Shift times (Jose, Nov 29, 2026): the per-day coverage windows of a location, read back as the shift times an Owner
 * thinks in ("6:00 AM – 2:30 PM, 2 people, Mon–Sun"). Pure, so the page and its tests share it. */

import { WEEK_ORDER } from "@/lib/scheduling/shift-times";
export { WEEK_ORDER, groupShiftTimes, type CoverageWindowLike, type ShiftTime } from "@/lib/scheduling/shift-times";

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
