import { groupShiftTimes, WEEK_ORDER, type CoverageWindowLike, type ShiftTime } from '@/lib/scheduling/shift-times';

/**
 * Shift times for the Owner's iPhone (Dec 10, 2026): each active location's shift times (start, end, people, days) as
 * the web's Shift times page groups them, and one save that mirrors the web's saveShiftTimeAction. The phone adds a
 * version check the web doesn't have: each location carries a fingerprint of its rows, and a save names the one it saw.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const VERSION = /^[0-9a-f]{32}$/;
const record = (v: unknown): Record<string, unknown> | null => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const exact = (v: Record<string, unknown>, keys: readonly string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const minutes = (t: string) => t === '24:00' ? 1440 : Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** A start is a quarter hour from 00:00 to 23:45; an end may also be midnight ("24:00"). */
const quarter = (t: unknown, end: boolean): t is string => typeof t === 'string' && (HHMM.test(t) || (end && t === '24:00')) && minutes(t) % 15 === 0;

export type ShiftTimeSave = {
  operationId: string; expectedVersion: string;
  previous: { startTime: string; endTime: string } | null;
  startTime: string; endTime: string; people: number; days: number[];
};

/** POST /owner/shift-times/{locationId}: {operationId, expectedVersion, previous, startTime, endTime, people, days}.
 * Adding has no `previous`; editing names the hours it had; removing is `previous` with no days. Days are 0 (Sunday)
 * to 6, no overnight shifts, people 1 to 100, as on the web. */
export function parseShiftTimeSave(input: unknown): ShiftTimeSave | null {
  const v = record(input);
  if (!v || !exact(v, ['operationId', 'expectedVersion', 'previous', 'startTime', 'endTime', 'people', 'days'])) return null;
  if (typeof v.operationId !== 'string' || !UUID.test(v.operationId)) return null;
  if (typeof v.expectedVersion !== 'string' || !VERSION.test(v.expectedVersion)) return null;
  if (!quarter(v.startTime, false) || !quarter(v.endTime, true) || minutes(v.startTime) >= minutes(v.endTime)) return null;
  if (typeof v.people !== 'number' || !Number.isInteger(v.people) || v.people < 1 || v.people > 100) return null;
  if (!Array.isArray(v.days) || v.days.length > 7 || v.days.some(d => typeof d !== 'number' || !Number.isInteger(d) || d < 0 || d > 6)) return null;
  const days = [...new Set(v.days as number[])];
  if (days.length !== v.days.length) return null;
  let previous: ShiftTimeSave['previous'] = null;
  if (v.previous !== null) {
    const p = record(v.previous);
    if (!p || !exact(p, ['startTime', 'endTime']) || !quarter(p.startTime, false) || !quarter(p.endTime, true) || minutes(p.startTime) >= minutes(p.endTime)) return null;
    previous = { startTime: p.startTime, endTime: p.endTime };
  }
  if (!days.length && !previous) return null;
  return { operationId: v.operationId.toLowerCase(), expectedVersion: v.expectedVersion, previous, startTime: v.startTime, endTime: v.endTime,
    people: v.people, days: WEEK_ORDER.filter(d => days.includes(d)) };
}

/** After a refused version: the location already shows what this save asked for (an earlier try landed and its reply
 * was lost), so the phone hears done rather than a conflict. */
type Saved = Pick<ShiftTime, 'startTime' | 'endTime' | 'people' | 'mixedPeople' | 'days'>;
export function alreadySaved(shifts: readonly Saved[], save: ShiftTimeSave): boolean {
  const same = (s: Saved, start: string, end: string) => s.startTime === start && s.endTime === end;
  if (!save.days.length) return save.previous !== null && !shifts.some(s => same(s, save.previous!.startTime, save.previous!.endTime));
  const target = shifts.find(s => same(s, save.startTime, save.endTime));
  if (!target || target.mixedPeople || target.people !== save.people) return false;
  if (target.days.length !== save.days.length || !save.days.every(d => target.days.includes(d))) return false;
  const moved = save.previous && (save.previous.startTime !== save.startTime || save.previous.endTime !== save.endTime);
  return !moved || !shifts.some(s => same(s, save.previous!.startTime, save.previous!.endTime));
}

type LocationLike = { id: string; name: string; active?: boolean };
type StaffingLike = { locationId: string; minimumStaffPerShift: number | null };

/** Active locations in the web's order, each with its shift times (earliest first), the location's default people per
 * shift (used where a day has no number of its own), and the version a save must name. */
export function projectShiftTimes(locations: readonly LocationLike[], windows: readonly CoverageWindowLike[], staffing: readonly StaffingLike[], versions: ReadonlyMap<string, string>) {
  const defaults = new Map(staffing.flatMap(s => s.minimumStaffPerShift ? [[s.locationId, s.minimumStaffPerShift] as const] : []));
  const groups = groupShiftTimes(windows, defaults);
  return locations.filter(l => l.active !== false).map(l => ({
    id: l.id, name: l.name, defaultPeople: defaults.get(l.id) ?? null, version: versions.get(l.id) ?? EMPTY_VERSION,
    shiftTimes: (groups.get(l.id) ?? []).map(s => ({ startTime: s.startTime, endTime: s.endTime, people: s.people, mixedPeople: s.mixedPeople, days: s.days })),
  }));
}

/** md5('') — the version of a location with no shift times, as the database computes it. */
export const EMPTY_VERSION = 'd41d8cd98f00b204e9800998ecf8427e';
