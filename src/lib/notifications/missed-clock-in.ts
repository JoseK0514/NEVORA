import {randomUUID} from 'node:crypto';
import {assignEntries,shiftStatus,type RawEntry,type RawShift} from '../today/project';
import {recipientAlertOn} from './alert-choices';
import {isReviewRole} from './destinations';
import type {NotificationIntent,PushEnvironment,RecipientAccess} from './types';

/** Finding 50 (Jose, Dec 2, 2026): Owners and Managers hear that someone hasn't clocked in this many minutes after
 * the shift began. No existing setting fits: the Today list's "started" grace is 5 minutes and the company policy's
 * missed clock-in rule is off by default, so the alert uses its own constant. */
export const MISSED_CLOCK_IN_ALERT_MINUTES = 10;
export const MISSED_CLOCK_IN_TYPE = 'MISSED_CLOCK_IN';
/** Generic on purpose: the inbox names the person after sign-in, never the stored row or the lock screen. */
export const MISSED_CLOCK_IN_COPY = {title:'Someone hasn’t clocked in',body:'Open NEVORA to see who.'} as const;
/** The Things to do card that lists who hasn't clocked in (Home links to the same card). */
export const MISSED_CLOCK_IN_DESTINATION = '/app/inbox';

/** A published shift as the alert reads it. `excused` is approved time off or a recorded absence over the shift;
 * an approved can't-work never reaches here (the read leaves those shifts out). */
export type MissedClockInShift = RawShift & {startTime:string;excused:boolean};
/** One person's published shifts at one location around the shift's day, and their punches there. */
export type MissedClockInObservation = {shifts:readonly MissedClockInShift[];entries:readonly RawEntry[]};
export type MissedClockInKey = {employeeId:string;locationId:string;date:string;startTime:string};

const MINUTE = 60_000;
const SEPARATOR = '|';
const part = (value:string) => value.length > 0 && value.length <= 128 && !value.includes(SEPARATOR);
/** One alert per person per shift: the person, the place, the day and the start. A republish of the same shift keeps
 * the key, so it never alerts twice; a moved start is a different shift. */
export function missedClockInKey(shift:MissedClockInKey):string {
  return [shift.employeeId,shift.locationId,shift.date,shift.startTime].join(SEPARATOR);
}
export function parseMissedClockInKey(value:string):MissedClockInKey|null {
  const parts = value.split(SEPARATOR);
  if (parts.length !== 4 || !parts.every(part)) return null;
  const [employeeId,locationId,date,startTime] = parts;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) return null;
  return {employeeId,locationId,date,startTime};
}

/** True while the shift has run at least `minutes` and not ended, the person isn't excused and, by the Wave 1 rule
 * (src/lib/today/project.ts assignEntries), no punch of theirs at this location counts for it: a punch up to the early
 * window before the start, or one still open from an earlier shift that chains into this one, counts as clocked in. */
export function isMissedClockIn(observation:MissedClockInObservation,key:MissedClockInKey,now:number,minutes=MISSED_CLOCK_IN_ALERT_MINUTES):boolean {
  const target = observation.shifts.find(shift => missedClockInKey(shift) === missedClockInKey(key));
  if (!target || target.excused) return false;
  const start = Date.parse(target.startAt), end = Date.parse(target.endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || now < start + minutes * MINUTE || now >= end) return false;
  const own = observation.shifts.filter(shift => shift.employeeId === target.employeeId && shift.locationId === target.locationId);
  const entries = observation.entries.filter(entry => entry.employeeId === target.employeeId && entry.locationId === target.locationId && Date.parse(entry.clockInAt) <= now);
  const assigned = assignEntries(own,entries,now).get(target.id) ?? [];
  return shiftStatus(target,assigned,now).status === 'not_clocked_in';
}

/** Owners and Company-wide Managers see every location; a Manager scoped to some locations hears only about those.
 * Today the operational outbox admits only Owners and Company-wide Managers (notificationCompanySql), the same as
 * "A shift needs cover", so a location-scoped Manager gets no operational alert at all. */
export function recipientCoversLocation(recipient:RecipientAccess,locationId:string,managedLocationIds?:readonly string[]|null):boolean {
  if (!recipient.active || !isReviewRole(recipient) || recipient.operationalCompany !== true) return false;
  if (recipient.role === 'OWNER') return true;
  return managedLocationIds === undefined || managedLocationIds === null || managedLocationIds.includes(locationId);
}

export function missedClockInEventKey(environment:PushEnvironment,recipientId:string,key:string):string {
  return [environment,MISSED_CLOCK_IN_TYPE,recipientId,key].map(encodeURIComponent).join(':');
}

/** Pure planner: one urgent intent per recipient per missed shift. Urgent like "A shift needs cover": due now, never
 * held for quiet hours, and it expires when the shift ends. Nothing before the shift starts, nothing after it ends,
 * nothing for someone clocked in early or on time, nothing for excused shifts, nothing for a topic turned off. */
export function planMissedClockInIntents(input:{
  observations:readonly {key:MissedClockInKey;observation:MissedClockInObservation}[];
  recipients:readonly RecipientAccess[];
  /** Optional per-recipient location scope; absent means every location the recipient may operate. */
  scopes?:Readonly<Record<string,readonly string[]|null>>;
  now:Date;environment:PushEnvironment;minutes?:number;
}):NotificationIntent[] {
  const now = input.now.getTime(), intents:NotificationIntent[] = [], seen = new Set<string>();
  for (const {key,observation} of input.observations) {
    if (!isMissedClockIn(observation,key,now,input.minutes)) continue;
    const shift = observation.shifts.find(candidate => missedClockInKey(candidate) === missedClockInKey(key))!;
    const sourceId = missedClockInKey(key);
    for (const recipient of input.recipients) {
      if (!recipientCoversLocation(recipient,shift.locationId,input.scopes?.[recipient.employeeId]) || !recipientAlertOn(recipient,'MISSED_CLOCK_IN',MISSED_CLOCK_IN_TYPE)) continue;
      // Nobody is told about their own shift.
      if (recipient.employeeId === shift.employeeId) continue;
      const eventKey = missedClockInEventKey(input.environment,recipient.employeeId,sourceId);
      if (seen.has(eventKey)) continue;
      seen.add(eventKey);
      intents.push({
        id:randomUUID(),employeeId:recipient.employeeId,type:MISSED_CLOCK_IN_TYPE,...MISSED_CLOCK_IN_COPY,actionHref:MISSED_CLOCK_IN_DESTINATION,eventKey,
        environment:input.environment,source:{kind:'MISSED_CLOCK_IN',id:sourceId,version:'v1'},effectiveVersion:'v1',
        purpose:'EVENT',urgency:'high',dueAt:new Date(now).toISOString(),expiresAt:new Date(Date.parse(shift.endAt)).toISOString(),
      });
    }
  }
  return intents;
}
