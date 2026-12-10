import {durationText} from '@/lib/duration-text';
import { Temporal } from '@js-temporal/polyfill';

export type Period = { startDate: string; endDate: string };
export type TimecardBreak = {
  id: string; startAt: string; endAt: string | null; rawStartAt: string; rawEndAt: string | null;
  name: string; adjustmentId: string | null;
};
export type TimecardEntry = {
  id: string; locationId: string; locationName: string; positionId: string | null; positionName: string | null;
  sourceKind: 'RECORDED' | 'ADJUSTMENT'; adjustmentId: string | null; recordedVersion: number | null;
  startAt: string; endAt: string | null; rawStartAt: string | null; rawEndAt: string | null;
  breaks: TimecardBreak[];
  recordedOffline?: true;
};
export type TimecardCorrection = {
  id: string; kind: string; status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reason: string; startAt: string; endAt: string; revision: number;
};
export type TimecardShiftOutcome = {
  assignmentId: string; locationId: string; date: string;
  status: 'UNRESOLVED' | 'APPROVED_CALLOUT' | 'DID_NOT_WORK' | 'APPROVED_LEAVE';
  scheduled?: { startAt: string; endAt: string; timeZone: string };
  attendance?: {
    operationId: string; startAt: string; endAt: string; noNotice: boolean;
    conflict: 'WORKED' | 'LEAVE_CHANGED' | null; leaveType: 'SICK' | 'VACATION' | null;
  };
};
export type TimecardDayBoundary = { date: string; at: string; timeZone: string; transition?: {fromTimeZone:string;effectiveAt:string} };
export type TimecardSource = Period & {
  periodEndTimeZone?: string; periodBoundaries?: TimecardDayBoundary[];
  employeeId: string; employeeName: string; timeZone: string;
  pendingCorrections: number; entries: TimecardEntry[]; corrections: TimecardCorrection[];
  shiftOutcomes?: TimecardShiftOutcome[];
  resolvedShiftOutcomes?: TimecardShiftOutcome[];
};
export type TimecardIssue = 'period_open' | 'open_entry' | 'open_break' | 'pending_correction' | 'overlapping_time' | 'missing_shift_disposition';
export type Timecard = TimecardSource & {
  observedAt: string; startAt: string; endAt: string; recordedNanoseconds: string; breakNanoseconds: string;
  issues: TimecardIssue[];
};
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max = 300): v is string => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
const nullableText = (v: unknown): v is string | null => v === null || text(v);
const instant = (v: unknown): string => { if (!text(v, 100)) throw new Error('Invalid instant'); return Temporal.Instant.from(v).toString(); };
const nullableInstant = (v: unknown): string | null => v === null ? null : instant(v);
const ns = (v: string) => Temporal.Instant.from(v).epochNanoseconds;

/** Elapsed time within two half-open instant intervals. Sum the overlaps before converting to display units. */
export function overlapNanoseconds(start: bigint, end: bigint, periodStart: bigint, periodEnd: bigint) {
  const left = start > periodStart ? start : periodStart;
  const right = end < periodEnd ? end : periodEnd;
  return right > left ? right - left : BigInt(0);
}

/** The part of an effective entry displayed on a period card. Its detail retains the complete entry and raw evidence. */
export function entryInTimecardPeriod(card: Timecard, entry: TimecardEntry) {
  const start = ns(entry.startAt), end = ns(entry.endAt ?? card.observedAt);
  const first = ns(card.startAt), after = ns(card.endAt);
  const startAt = start < first ? card.startAt : entry.startAt;
  const endAt = end >= after ? card.endAt : entry.endAt;
  return {startAt, endAt, seconds: Number(overlapNanoseconds(start, end, first, after) / BigInt(1_000_000_000))};
}

/** Genuine clock-in starts among this card's contributing entries; carry-in time is not a new punch. */
export function recordedClockInCount(card: Timecard): number {
  const first = ns(card.startAt), after = ns(card.endAt);
  return card.entries.filter(entry => {
    if (entry.sourceKind !== 'RECORDED' || entry.rawStartAt === null) return false;
    const started = ns(entry.rawStartAt);
    return started >= first && started < after;
  }).length;
}

/** Validate an inclusive business-date range of at most 31 days without date normalization. */
export function parsePeriod(startDate: string, endDate: string): Period {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) throw new Error('Choose a valid period');
  const start = Temporal.PlainDate.from(startDate, { overflow: 'reject' });
  const end = Temporal.PlainDate.from(endDate, { overflow: 'reject' });
  const days = start.until(end).days;
  if (days < 0 || days > 30) throw new Error('Choose a period of 1 to 31 days');
  return { startDate, endDate };
}

/** Convert inclusive local dates to a half-open instant interval; DST changes its elapsed length. */
export function periodInstants(period: Period, timeZone: string, periodEndTimeZone = timeZone) {
  parsePeriod(period.startDate, period.endDate);
  return {
    startAt: Temporal.PlainDate.from(period.startDate).toZonedDateTime(timeZone).toInstant().toString(),
    endAt: Temporal.PlainDate.from(period.endDate).add({ days: 1 }).toZonedDateTime(periodEndTimeZone).toInstant().toString(),
  };
}

/** Every civil midnight, including the exclusive end. PostgreSQL chooses the later
 * instant at an ambiguous midnight. Accept its explicit choice and validate its
 * date/zone, retaining the original Temporal behavior for older single-zone cards. */
export function timecardDayBoundaries(period: Period, timeZone: string, supplied?: unknown): TimecardDayBoundary[] {
  parsePeriod(period.startDate, period.endDate);
  const first = Temporal.PlainDate.from(period.startDate);
  const count = first.until(Temporal.PlainDate.from(period.endDate)).days + 2;
  if (supplied !== undefined && (!Array.isArray(supplied) || supplied.length !== count)) throw new Error('Invalid timecard boundaries');
  let previous: bigint | undefined;
  return Array.from({ length: count }, (_, index) => {
    const day = first.add({ days: index }), date = day.toString();
    if (!Array.isArray(supplied)) return { date, timeZone, at: day.toZonedDateTime(timeZone).toInstant().toString() };
    const point: unknown = supplied[index];
    if (!record(point) || point.date !== date || !text(point.timeZone, 100) || !text(point.at, 100) ||
        (index === 0 && point.timeZone !== timeZone)) throw new Error('Invalid timecard boundary');
    const expected = Temporal.ZonedDateTime.from({ timeZone: point.timeZone, year: day.year, month: day.month, day: day.day }, { disambiguation: 'later' }).toInstant();
    const at = Temporal.Instant.from(point.at);
    let transition:TimecardDayBoundary['transition'];
    if(point.transition!==undefined){
      const change=point.transition;
      if(!record(change)||!text(change.fromTimeZone,100)||!text(change.effectiveAt,100)||!at.equals(Temporal.Instant.from(change.effectiveAt)))throw new Error('Invalid timecard transition');
      const before=at.subtract({nanoseconds:1}).toZonedDateTimeISO(change.fromTimeZone).toPlainDate();
      const after=at.toZonedDateTimeISO(point.timeZone).toPlainDate();
      if(at.equals(expected)||Temporal.PlainDate.compare(before,day)>=0||Temporal.PlainDate.compare(after,day)<0)throw new Error('Invalid timecard transition date');
      transition={fromTimeZone:change.fromTimeZone,effectiveAt:at.toString()};
    }else if(!at.equals(expected))throw new Error('Invalid timecard boundary instant');
    if(previous !== undefined && at.epochNanoseconds < previous)throw new Error('Invalid timecard boundary instant');
    previous = at.epochNanoseconds;
    return { date, timeZone: point.timeZone, at: at.toString(),...(transition?{transition}:{}) };
  });
}

function parseBreak(v: unknown): TimecardBreak {
  if (!record(v) || !text(v.id) || !text(v.name) || !nullableText(v.adjustmentId)) throw new Error('Invalid break');
  const startAt = instant(v.startAt), endAt = nullableInstant(v.endAt);
  const rawStartAt = instant(v.rawStartAt), rawEndAt = nullableInstant(v.rawEndAt);
  if ((endAt && ns(endAt) <= ns(startAt)) || (rawEndAt && ns(rawEndAt) <= ns(rawStartAt))) throw new Error('Invalid break interval');
  return { id: v.id, name: v.name, adjustmentId: v.adjustmentId, startAt, endAt, rawStartAt, rawEndAt };
}
function parseEntry(v: unknown): TimecardEntry {
  if (!record(v) || !text(v.id) || !text(v.locationId) || !text(v.locationName) ||
      !nullableText(v.positionId) || !nullableText(v.positionName) || !nullableText(v.adjustmentId) ||
      !['RECORDED','ADJUSTMENT'].includes(String(v.sourceKind)) || !Array.isArray(v.breaks) || v.breaks.length > 1000 ||
      !(v.recordedVersion === null || (Number.isSafeInteger(v.recordedVersion) && Number(v.recordedVersion) >= 0))) throw new Error('Invalid entry');
  const startAt = instant(v.startAt), endAt = nullableInstant(v.endAt);
  const rawStartAt = nullableInstant(v.rawStartAt), rawEndAt = nullableInstant(v.rawEndAt);
  if (endAt && ns(endAt) <= ns(startAt)) throw new Error('Invalid entry interval');
  if (v.recordedOffline !== undefined && (v.recordedOffline !== true || v.sourceKind !== 'RECORDED')) throw new Error('Invalid offline provenance');
  if (v.sourceKind === 'RECORDED' && (rawStartAt === null || v.recordedVersion === null)) throw new Error('Missing raw provenance');
  if (v.sourceKind === 'ADJUSTMENT' && (!v.adjustmentId || rawStartAt !== null || rawEndAt !== null || v.breaks.length)) throw new Error('Invalid adjustment provenance');
  const breaks = v.breaks.map(parseBreak).sort((a,b) => Temporal.Instant.compare(a.startAt,b.startAt));
  if (new Set(breaks.map(b => b.id)).size !== breaks.length) throw new Error('Duplicate breaks');
  for (let i = 0; i < breaks.length; i++) {
    const b = breaks[i];
    if (ns(b.startAt) < ns(startAt) || (endAt && (!b.endAt || ns(b.endAt) > ns(endAt))) ||
        (i && (breaks[i-1].endAt === null || ns(b.startAt) < ns(breaks[i-1].endAt!)))) throw new Error('Inconsistent breaks');
  }
  return { id: v.id, locationId: v.locationId, locationName: v.locationName, positionId: v.positionId, positionName: v.positionName,
    sourceKind: v.sourceKind as TimecardEntry['sourceKind'], adjustmentId: v.adjustmentId,
    recordedVersion: v.recordedVersion as number | null, startAt, endAt, rawStartAt, rawEndAt, breaks, ...(v.recordedOffline === true ? { recordedOffline: true as const } : {}) };
}

/**
 * Validate the complete source and total elapsed nanoseconds clipped to the period.
 * Break totals remain separate from recorded time; this projection does not apply
 * payroll deductions. Open intervals stop at observedAt and remain approval issues.
 * Raw punches and adjustment provenance are retained alongside effective boundaries.
 */
export function projectTimecard(source: unknown, observedAt: string): Timecard {
  if (!record(source) || !text(source.employeeId) || !text(source.employeeName) || !text(source.timeZone,100) ||
      !text(source.startDate) || !text(source.endDate) || !Number.isSafeInteger(source.pendingCorrections) || Number(source.pendingCorrections) < 0 ||
      !Array.isArray(source.entries) || source.entries.length > 10000 || !Array.isArray(source.corrections) || source.corrections.length > 10000) throw new Error('Invalid timecard source');
  const period = parsePeriod(source.startDate,source.endDate);
  const days = source.periodBoundaries === undefined ? undefined : timecardDayBoundaries(period, source.timeZone, source.periodBoundaries);
  const closingZone = source.periodEndTimeZone ?? source.timeZone;
  if (!text(closingZone, 100) || (days && days[days.length-1].timeZone !== closingZone) ||
      (!days && closingZone !== source.timeZone)) throw new Error('Invalid timecard closing zone');
  const boundaries = days ? { startAt: days[0].at, endAt: days[days.length-1].at } : periodInstants(period,source.timeZone);
  const observed = ns(instant(observedAt)), start = ns(boundaries.startAt), end = ns(boundaries.endAt);
  const entries = source.entries.map(parseEntry).sort((a,b) => Temporal.Instant.compare(a.startAt,b.startAt) || a.id.localeCompare(b.id));
  if (new Set(entries.map(e => e.id)).size !== entries.length) throw new Error('Duplicate entries');
  const corrections = source.corrections.map((v): TimecardCorrection => {
    if (!record(v) || !text(v.id) || !['ENTRY_BOUNDARY','BREAK_BOUNDARY','MISSING_ENTRY'].includes(String(v.kind)) ||
        !['PENDING','APPROVED','REJECTED'].includes(String(v.status)) || !text(v.reason,500) || !Number.isSafeInteger(v.revision) || Number(v.revision) < 1) throw new Error('Invalid correction');
    const startAt = instant(v.startAt), endAt = instant(v.endAt);
    if (ns(endAt) <= ns(startAt)) throw new Error('Invalid correction interval');
    return { id:v.id,kind:String(v.kind),status:v.status as TimecardCorrection['status'],reason:v.reason,revision:Number(v.revision),startAt,endAt };
  });
  const outcomes = source.shiftOutcomes === undefined ? [] : source.shiftOutcomes;
  const resolved = source.resolvedShiftOutcomes === undefined ? [] : source.resolvedShiftOutcomes;
  if (!Array.isArray(outcomes) || !Array.isArray(resolved) || outcomes.length + resolved.length > 10000) {
    throw new Error('Invalid shift outcomes');
  }
  const shiftOutcomes = [...outcomes, ...resolved].map((v, index): TimecardShiftOutcome => {
    if (!record(v) || !text(v.assignmentId) || !text(v.locationId) || !text(v.date,10)) throw new Error('Invalid shift outcome');
    const ordinary = v.status === 'UNRESOLVED' || v.status === 'APPROVED_CALLOUT';
    const disposition = v.status === 'DID_NOT_WORK' || v.status === 'APPROVED_LEAVE';
    if (!(index < outcomes.length ? ordinary : disposition)) throw new Error('Invalid shift outcome');
    const date = parsePeriod(v.date,v.date).startDate;
    const base:TimecardShiftOutcome={assignmentId:v.assignmentId,locationId:v.locationId,date,status:v.status as TimecardShiftOutcome['status']};
    if (v.scheduled!==undefined) {
      const s=v.scheduled;
      if (!record(s)||!text(s.timeZone,100)) throw new Error('Invalid scheduled shift');
      const startAt=instant(s.startAt),endAt=instant(s.endAt);
      if (ns(endAt)<=ns(startAt)) throw new Error('Invalid scheduled shift interval');
      Temporal.Instant.from(startAt).toZonedDateTimeISO(s.timeZone);
      base.scheduled={startAt,endAt,timeZone:s.timeZone};
    }
    if (v.attendance===undefined && (v.status==='UNRESOLVED'||v.status==='APPROVED_CALLOUT')) return base;
    const a=v.attendance;
    if (!record(a)||v.status==='APPROVED_CALLOUT'||!text(a.operationId,36)||typeof a.noNotice!=='boolean'
        ||(a.conflict!==null&&a.conflict!=='WORKED'&&a.conflict!=='LEAVE_CHANGED')
        ||(a.leaveType!==null&&a.leaveType!=='SICK'&&a.leaveType!=='VACATION')
        ||(a.conflict!==null)!==(v.status==='UNRESOLVED')
        ||(v.status==='APPROVED_LEAVE'&&a.leaveType===null)) throw new Error('Invalid attendance outcome');
    const startAt=instant(a.startAt),endAt=instant(a.endAt);
    if (ns(endAt)<=ns(startAt)) throw new Error('Invalid attendance interval');
    return {...base,attendance:{operationId:a.operationId,startAt,endAt,noNotice:a.noNotice,conflict:a.conflict,leaveType:a.leaveType}};
  });
  if (new Set(shiftOutcomes.map(outcome=>outcome.assignmentId)).size!==shiftOutcomes.length) throw new Error('Duplicate shift outcome');
  const issues = new Set<TimecardIssue>();
  if (observed < end) issues.add('period_open');
  if (source.pendingCorrections) issues.add('pending_correction');
  if (shiftOutcomes.some(outcome=>outcome.status==='UNRESOLVED')) issues.add('missing_shift_disposition');
  let recorded = BigInt(0), breakTime = BigInt(0), previousEnd: bigint | null = null;
  const elapsed = (a: string, b: string | null) => overlapNanoseconds(ns(a), b === null ? observed : ns(b), start, end);
  for (const entry of entries) {
    if (entry.endAt === null) issues.add('open_entry');
    const entryEnd = entry.endAt === null ? observed : ns(entry.endAt);
    if (previousEnd !== null && ns(entry.startAt) < previousEnd) issues.add('overlapping_time');
    if (previousEnd === null || entryEnd > previousEnd) previousEnd = entryEnd;
    recorded += elapsed(entry.startAt,entry.endAt);
    for (const b of entry.breaks) {
      if (b.endAt === null) issues.add('open_break');
      breakTime += elapsed(b.startAt,b.endAt);
    }
  }
  return { ...period,...boundaries,employeeId:source.employeeId,employeeName:source.employeeName,timeZone:source.timeZone,
    ...(days ? {periodBoundaries:days} : {}), ...(closingZone !== source.timeZone ? {periodEndTimeZone:closingZone} : {}),
    pendingCorrections:Number(source.pendingCorrections),entries,corrections,...(shiftOutcomes.length?{shiftOutcomes}:{}),observedAt:instant(observedAt),
    recordedNanoseconds:recorded.toString(),breakNanoseconds:breakTime.toString(),issues:[...issues] };
}

export function formatRecordedHours(nanoseconds: string): string {
  if (!/^\d+$/.test(nanoseconds)) throw new Error('Invalid duration');
  const minutes = BigInt(nanoseconds) / BigInt(60_000_000_000);
  return durationText(Number(minutes));
}
