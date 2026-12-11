/** Today on the floor (B4). Each published shift today is compared with the
 * punches actually recorded, so managers see who started without clocking in
 * and which finished shifts have no punches. Wording stays factual: a shift
 * "started, not clocked in", never a "no-show". */
export const START_GRACE_MINUTES = 5;

export type TodayShiftStatus = "upcoming" | "starting" | "not_clocked_in" | "no_punches" | "clocked_in" | "on_break" | "done";
export type TodayShift = {
  id: string; employeeId: string; employeeName: string; locationId: string; locationName: string; positionName: string | null;
  /** The published shift's position (Dec 2, 2026, finding 14: cover asks for the same position). Optional: older reads
   * and previews have none. */
  positionId?: string | null;
  startAt: string; endAt: string; status: TodayShiftStatus; firstClockInAt: string | null; late: boolean;
  /** Elapsed whole minutes after scheduled start; null means no recorded punch. */
  lateMinutes?:number|null;
};
export type TodayCounts = { scheduled: number; clockedIn: number; late: number; notClockedIn: number };
export type SetupProgress={teamSize:number;publishedSchedule:boolean;registeredClocks:number;peopleWithPins:number;paySchedule:boolean};
export type Today =
  | { state: "ready"; observedAt: string; validForMs: number; timeZone: string; today: string; clockerRegistered?:boolean;pendingOpenShiftClaims?:number;setupProgress?:SetupProgress; counts: TodayCounts; shifts: TodayShift[]; missed: TodayShift[] }
  | { state: "unavailable"; reason: "access_denied" | "read_failed" | "schema_missing" };

export type RawShift = { id: string; employeeId: string; employeeName: string; locationId: string; locationName: string; positionName: string | null; positionId?: string | null; date: string; startAt: string; endAt: string };
export type RawEntry = { id: string; employeeId: string; locationId: string; clockInAt: string; clockOutAt: string | null; onBreak: boolean; capturedMatch?: { shiftId: string | null } | null };

const fail = (): Today => ({ state: "unavailable", reason: "read_failed" });
const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 400;
const optionalId = (v: unknown) => v === undefined || v === null || (text(v) && v.length <= 200);
const ms = (v: unknown) => (typeof v === "string" ? Date.parse(v) : NaN);
const MINUTE = 60_000;

/**
 * Derives factual status from already-matched entries at one observation instant.
 * Open entries take precedence; lateness uses the first recorded clock-in, while
 * missing punches use a separate five-minute starting grace period.
 */
export function shiftStatus(shift: { startAt: string; endAt: string }, entries: RawEntry[], now: number): { status: TodayShiftStatus; firstClockInAt: string | null; late: boolean;lateMinutes:number|null } {
  const start = ms(shift.startAt), end = ms(shift.endAt);
  const first = entries.map(e => e.clockInAt).sort((a, b) => ms(a) - ms(b))[0] ?? null;
  const late = first !== null && ms(first) - start >= MINUTE;
  const lateMinutes=first===null?null:Math.max(0,Math.floor((ms(first)-start)/MINUTE));
  const open = entries.find(e => e.clockOutAt === null);
  if (open) return { status: open.onBreak ? "on_break" : "clocked_in", firstClockInAt: first, late, lateMinutes };
  if (entries.length) return { status: "done", firstClockInAt: first, late, lateMinutes };
  if (now < start) return { status: "upcoming", firstClockInAt: null, late: false, lateMinutes:null };
  if (now >= end) return { status: "no_punches", firstClockInAt: null, late: false, lateMinutes:null };
  if (now < start + START_GRACE_MINUTES * MINUTE) return { status: "starting", firstClockInAt: null, late: false, lateMinutes:null };
  return { status: "not_clocked_in", firstClockInAt: null, late: false, lateMinutes:null };
}

/** An entry with no tablet match counts for a shift only when it began at most this long before the start. */
export const EARLY_WINDOW_MINUTES = 90;

/** Whether a recorded entry touches a shift: it began before the shift ends and,
 * once closed, ended after the shift began. An open entry runs up to now. */
function overlaps(shift: RawShift, entry: RawEntry) {
  return ms(entry.clockInAt) < ms(shift.endAt) && (entry.clockOutAt === null || ms(entry.clockOutAt) > ms(shift.startAt));
}

/**
 * Dec 2, 2026 (Jose): someone on the clock at the shift's location while their
 * shift is running counts as clocked in for it, even when they punched in
 * before the start, and a closed punch that overlaps a shift finishes it.
 * Which shifts an entry shows on:
 * - a punch the tablet matched to a shift belongs to that shift only, never to
 *   another one (a match to a shift not shown today attaches to nothing);
 * - any other entry by the same person at the same location shows on each
 *   shift it overlaps whose start is at most 90 minutes after the clock-in
 *   (the attendance rules' early window), and carries on to a later shift
 *   that starts at most 90 minutes after an earlier one it shows on ends, so
 *   one punch through a split shift or a short gap covers both. A forgotten
 *   open punch from an earlier shift or day never marks today's shift clocked
 *   in. An open entry never attaches to a shift that has not started, so a
 *   later shift stays upcoming.
 * Recorded and paid time are untouched: this only decides which row shows
 * the punch.
 */
export function assignEntries(shifts: RawShift[], entries: RawEntry[], now: number) {
  const byShift = new Map<string, RawEntry[]>(shifts.map(shift => [shift.id, []]));
  const window = EARLY_WINDOW_MINUTES * MINUTE;
  for (const entry of entries) {
    const own = shifts.filter(shift => shift.employeeId === entry.employeeId && shift.locationId === entry.locationId && overlaps(shift, entry));
    const captured = entry.capturedMatch?.shiftId ?? null;
    if (captured !== null) {
      const target = own.find(shift => shift.id === captured);
      if (target) byShift.get(target.id)!.push(entry);
      continue;
    }
    const clockIn = ms(entry.clockInAt);
    let lastEnd: number | null = null;
    for (const shift of [...own].sort((a, b) => ms(a.startAt) - ms(b.startAt) || a.id.localeCompare(b.id))) {
      const start = ms(shift.startAt);
      if (entry.clockOutAt === null && start > now) continue;
      const early = clockIn >= start - window, chained = lastEnd !== null && start - lastEnd <= window;
      if (!early && !chained) continue;
      byShift.get(shift.id)!.push(entry);
      lastEnd = Math.max(lastEnd ?? -Infinity, ms(shift.endAt));
    }
  }
  return byShift;
}

/**
 * Projects validated shifts/punches into one expiring read, without writing time
 * or declaring an absence. Counts use distinct open-punch employees; shift rows
 * use the assignment above (an open punch by someone with no running shift here
 * counts as clocked in but fills no row), so the two can differ.
 */
export function projectToday(source: unknown): Today {
  if (!object(source) || !Array.isArray(source.shifts) || !Array.isArray(source.entries) || !text(source.timeZone) || !text(source.today)) return fail();
  const now = ms(source.observedAt), expiry = ms(source.expiresAt);
  if (!Number.isFinite(now) || !Number.isFinite(expiry)) return fail();
  const validForMs = Math.min(60_000, expiry - now);
  if (validForMs <= 0) return fail();
  const entries: RawEntry[] = [];
  for (const row of source.entries) {
    if (!object(row) || !text(row.id) || !text(row.employeeId) || !text(row.locationId) || !Number.isFinite(ms(row.clockInAt)) ||
        !(row.clockOutAt === null || Number.isFinite(ms(row.clockOutAt))) || typeof row.onBreak !== "boolean") return fail();
    const match = row.capturedMatch;
    if (ms(row.clockInAt) > now || (match != null && (!object(match) || !(match.shiftId === null || text(match.shiftId))))) return fail();
    entries.push(row as RawEntry);
  }
  const seen = new Set<string>(), kept: RawShift[] = [];
  for (const row of source.shifts) {
    if (!object(row) || !text(row.id) || !text(row.employeeId) || !text(row.employeeName) || !text(row.locationId) || !text(row.locationName) ||
        !(row.positionName === null || text(row.positionName)) || !optionalId(row.positionId) || !text(row.date) || !Number.isFinite(ms(row.startAt)) || !Number.isFinite(ms(row.endAt)) ||
        ms(row.endAt) <= ms(row.startAt) || seen.has(row.id)) return fail();
    seen.add(row.id);
    const raw = row as RawShift;
    // Yesterday's overnight shifts only count while they are still running today.
    if (raw.date !== source.today && ms(raw.endAt) <= now) continue;
    kept.push(raw);
  }
  const assigned = assignEntries(kept, entries, now);
  const shifts: TodayShift[] = kept.map(raw => ({ id: raw.id, employeeId: raw.employeeId, employeeName: raw.employeeName, locationId: raw.locationId,
    locationName: raw.locationName, positionName: raw.positionName, ...(raw.positionId ? { positionId: raw.positionId } : {}), startAt: raw.startAt, endAt: raw.endAt, ...shiftStatus(raw, assigned.get(raw.id)!, now) }));
  shifts.sort((a, b) => ms(a.startAt) - ms(b.startAt) || a.employeeName.localeCompare(b.employeeName) || a.id.localeCompare(b.id));
  const missed = shifts.filter(s => s.status === "not_clocked_in" || s.status === "no_punches");
  const counts: TodayCounts = {
    scheduled: shifts.length,
    clockedIn: new Set(entries.filter(e => e.clockOutAt === null).map(e => e.employeeId)).size,
    late: shifts.filter(s => s.late).length,
    notClockedIn: shifts.filter(s => s.status === "not_clocked_in").length,
  };
  const setup=source.setupProgress;
  if(setup!==undefined&&(!object(setup)||!count(setup.teamSize)||!count(setup.registeredClocks)||!count(setup.peopleWithPins)||typeof setup.publishedSchedule!=='boolean'||typeof setup.paySchedule!=='boolean'))return fail();
  if(source.clockerRegistered!==undefined&&typeof source.clockerRegistered!=='boolean')return fail();
  if(source.pendingOpenShiftClaims!==undefined&&!count(source.pendingOpenShiftClaims))return fail();
  return { ...(source.pendingOpenShiftClaims===undefined?{}:{pendingOpenShiftClaims:source.pendingOpenShiftClaims as number}),...(setup?{setupProgress:setup as SetupProgress}:{}),...(source.clockerRegistered===undefined?{}:{clockerRegistered:source.clockerRegistered as boolean}),state: "ready", observedAt: new Date(now).toISOString(), validForMs, timeZone: source.timeZone, today: source.today, counts, shifts, missed };
}

export const STATUS_TEXT: Record<TodayShiftStatus, string> = {
  upcoming: "Starts later", starting: "Starting now", not_clocked_in: "Started, not clocked in", no_punches: "No punches recorded",
  clocked_in: "Clocked in", on_break: "On break", done: "Finished",
};

const STATUSES: TodayShiftStatus[] = ["upcoming", "starting", "not_clocked_in", "no_punches", "clocked_in", "on_break", "done"];
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
function shiftOk(v: unknown): v is TodayShift {
  return object(v) && text(v.id) && text(v.employeeId) && text(v.employeeName) && text(v.locationId) && text(v.locationName) &&
    (v.positionName === null || text(v.positionName)) && optionalId(v.positionId) && Number.isFinite(ms(v.startAt)) && Number.isFinite(ms(v.endAt)) &&
    STATUSES.includes(v.status as TodayShiftStatus) && (v.firstClockInAt === null || Number.isFinite(ms(v.firstClockInAt))) && typeof v.late === "boolean" && (v.lateMinutes===undefined ||
      v.lateMinutes===(v.firstClockInAt===null?null:Math.max(0,Math.floor((ms(v.firstClockInAt)-ms(v.startAt))/MINUTE)))) ;
}

/** Browser-side check of the API response; anything unexpected is unavailable. */
export function parseToday(value: unknown): Today {
  if (!object(value)) return fail();
  if (value.state === "unavailable") return { state: "unavailable", reason: value.reason === "access_denied" ? "access_denied" : "read_failed" };
  const c = value.counts;
  if (value.state !== "ready" || !Number.isFinite(ms(value.observedAt)) || !count(value.validForMs) || !text(value.timeZone) || !text(value.today) ||
      !object(c) || !count(c.scheduled) || !count(c.clockedIn) || !count(c.late) || !count(c.notClockedIn) ||
      !Array.isArray(value.shifts) || !value.shifts.every(shiftOk) || !Array.isArray(value.missed) || !value.missed.every(shiftOk)) return fail();
  const setup=value.setupProgress;
  if(setup!==undefined&&(!object(setup)||!count(setup.teamSize)||!count(setup.registeredClocks)||!count(setup.peopleWithPins)||typeof setup.publishedSchedule!=='boolean'||typeof setup.paySchedule!=='boolean'))return fail();
  if(value.clockerRegistered!==undefined&&typeof value.clockerRegistered!=='boolean')return fail();
  if(value.pendingOpenShiftClaims!==undefined&&!count(value.pendingOpenShiftClaims))return fail();
  return value as Today;
}
