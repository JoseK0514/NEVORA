/**
 * Native Employee API v1 projections. Each one copies named fields out of an existing service result, so internal
 * authorities, operation intents, session hashes and raw rows never reach the phone, and later service additions don't
 * change the app contract by accident. Pure functions; covered by projections.test.ts.
 */
import type { EmployeeHomeRead, PublishedAssignment } from '@/lib/employee-home/types';
import type { EmployeeWeeklyReview } from '@/lib/data/employee-weekly-review.server';
import type { EmployeeViewSnapshot } from '@/lib/employee-view';

export type NativeShift = {
  id: string; date: string; startTime: string; endTime: string;
  locationId: string; locationName: string; locationAddress: string | null;
  positionName: string | null; designatedLead: boolean;
};

export type NativeAssignment = NativeShift & { startAt: string; endAt: string; weekStart: string };

/** Wall-clock HH:mm in the company's time zone, whatever offset the instant was written with. */
export function wallTime(at: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(isoInstant(at)));
  return `${parts.find(p => p.type === 'hour')?.value ?? '00'}:${parts.find(p => p.type === 'minute')?.value ?? '00'}`;
}

export function projectAssignment(a: PublishedAssignment | null, timeZone: string): NativeAssignment | null {
  if (!a) return null;
  return {
    id: a.shiftId, date: a.date, weekStart: a.weekStart, startAt: isoInstant(a.startAt), endAt: isoInstant(a.endAt),
    startTime: wallTime(a.startAt, timeZone), endTime: wallTime(a.endAt, timeZone),
    locationId: a.locationId, locationName: a.locationLabel, locationAddress: a.locationAddress ?? null,
    positionName: a.positionLabel, designatedLead: a.designatedLead,
  };
}

/**
 * Every instant in the contract is ISO 8601 with an explicit offset. Service rows can carry Postgres text
 * ("2026-12-05 02:03:24.199+00") or Date objects; both are normalized here so the app never sees a raw database format.
 */
export function isoInstant(value: string | Date): string;
export function isoInstant(value: string | Date | null | undefined): string | null;
export function isoInstant(value: string | Date | null | undefined): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  const pg = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)([+-]\d{2})(?::?(\d{2}))?$/.exec(value.trim());
  const date = new Date(pg ? `${pg[1]}T${pg[2]}${pg[3]}:${pg[4] ?? '00'}` : value);
  if (Number.isNaN(date.getTime())) throw new Error('native_api_unreadable_instant');
  return date.toISOString();
}

const ATTENTION_KINDS = { SCHEDULE: 'schedule', EXCHANGE: 'shift_change', TIME_OFF: 'time_off', TIME_CORRECTION: 'time_correction' } as const;

export type NativeHome =
  | { state: 'ready' | 'partial'; observedAt: string; timeZone: string; publicationState: 'complete' | 'partial' | 'unavailable';
      unpublishedLocations: string[]; currentShift: NativeAssignment | null; nextShift: NativeAssignment | null; allSet: boolean;
      attention: { kind: (typeof ATTENTION_KINDS)[keyof typeof ATTENTION_KINDS]; id: string; label: string; required: boolean; actionable: boolean; deadlineAt: string | null; changedAt: string; locations?: string[] }[] }
  | { state: 'unavailable' };

/** Company Updates are deferred in the first iPhone release, so communication items are not projected. */
export function projectHome(read: EmployeeHomeRead): NativeHome {
  if (read.state !== 'ready' && read.state !== 'partial') return { state: 'unavailable' };
  const s = read.snapshot;
  return {
    state: read.state, observedAt: isoInstant(s.observedAt), timeZone: s.timeZone, publicationState: s.publicationState,
    unpublishedLocations: s.unpublishedLocations ?? [],
    currentShift: projectAssignment(s.currentShift, s.timeZone), nextShift: projectAssignment(s.nextShift, s.timeZone), allSet: read.allSet,
    attention: s.attention.flatMap(item => {
      const kind = ATTENTION_KINDS[item.ref.kind as keyof typeof ATTENTION_KINDS];
      return kind ? [{ kind, id: item.ref.id, label: item.label, required: item.required, actionable: item.actionable, deadlineAt: isoInstant(item.deadlineAt), changedAt: isoInstant(item.changedAt),
        ...(kind === 'schedule' && item.locations?.length ? { locations: item.locations } : {}) }] : [];
    }),
  };
}

export type NativeSchedule = {
  state: 'published' | 'unpublished' | 'unavailable'; weekStart: string; currentWeekStart: string; timeZone: string;
  shifts: (NativeShift & { calloutApproved: boolean })[]; unpublishedLocations: string[];
  acknowledgement: { acknowledged: boolean; needed: boolean }; changedShiftCount: number;
  /** The published revision shown, named back by POST confirm. A version label, not an authority. */
  revision: string | null;
};

/** An approved can't-work shift stays listed (calloutApproved) but the app leaves it out of week totals (audit F-04). */
export function projectSchedule(review: EmployeeWeeklyReview, weekStart: string, currentWeekStart: string, timeZone: string): NativeSchedule {
  const names = new Map(review.locations.map(l => [l.id, l.shortName]));
  return {
    state: review.state, weekStart, currentWeekStart, timeZone,
    shifts: review.shifts
      .map(s => ({
        id: s.id, date: s.date, startTime: s.startTime.slice(0, 5), endTime: s.endTime.slice(0, 5),
        locationId: s.locationId, locationName: names.get(s.locationId) ?? '', locationAddress: s.locationAddress ?? null,
        positionName: s.positionName ?? null, designatedLead: Boolean(s.isDesignatedLead), calloutApproved: Boolean(s.isCalloutApproved),
      }))
      .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)),
    unpublishedLocations: (review.unpublishedLocationIds ?? []).map(id => names.get(id) ?? id),
    acknowledgement: { acknowledged: review.acknowledgement.acknowledged, needed: review.acknowledgement.needsAcknowledgement },
    changedShiftCount: review.publicationChanges.length,
    revision: review.displayedRevisionId,
  };
}

export type NativeProfile = { name: string; role: 'Employee' | 'Lead'; workspace: string; timeZone: string; locations: string[]; email: string | null; phone: string | null };

export function projectProfile(view: EmployeeViewSnapshot): NativeProfile | null {
  if (view.state !== 'ready' || view.kind !== 'profile') return null;
  const p = view.profile;
  return { name: p.name, role: p.role, workspace: p.workspace, timeZone: p.timeZone, locations: p.locations, email: p.email ?? null, phone: p.phone ?? null };
}
