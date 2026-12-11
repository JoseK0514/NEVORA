import { createHash } from 'node:crypto';
import { durationMinutes, isDateInWeek, isValidWeekStart, weekStartFor } from '@/lib/date-utils';
import { stableExportJson } from '@/lib/payroll-export/json';
import type { OperationalScheduleData, OperationalShiftEditorData } from '@/lib/company-access/model';
import type { SchedulePendingChangesData } from '@/lib/scheduling/pending-changes';
import type { PublishedShiftSnapshot } from '@/lib/assistance/publication-diff';

/**
 * The Owner's Schedule on the iPhone, over the web's own schedule services. Shifts are created, edited, deleted,
 * copied and published by the same writers the web uses (insertShiftAtLocation, updateShift, deleteShift,
 * executeScheduleCopy, publishScheduleChanges), which keep every permission, validation, version and publication rule.
 * These functions only check the shape the app sends and choose the fields the app shows. Nothing here adds a rule.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VERSION = /^[a-f0-9]{64}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[A-Za-z0-9_.:-]{1,200}$/;

const record = (v: unknown): Record<string, unknown> | null => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const only = (v: Record<string, unknown>, keys: readonly string[]) => Object.keys(v).every(k => keys.includes(k));

export const isWeekStart = (v: unknown): v is string => typeof v === 'string' && isValidWeekStart(v);
export const isShiftId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);

/** The values the shift editor saves; the same fields as the web's shift form. */
export type ShiftDraft = {
  employeeId: string; locationId: string; date: string; startTime: string; endTime: string;
  positionId: string | null; notes: string | null; isLead: boolean;
};

/** {employeeId, locationId, date, startTime, endTime, positionId|null, notes|null, isLead}. Ids as the web form reads them. */
export function parseShiftDraft(value: unknown): ShiftDraft | null {
  const v = record(value);
  if (!v || !only(v, ['employeeId', 'locationId', 'date', 'startTime', 'endTime', 'positionId', 'notes', 'isLead'])) return null;
  const { employeeId, locationId, date, startTime, endTime, positionId, notes, isLead } = v;
  if (typeof employeeId !== 'string' || !ID.test(employeeId.trim())) return null;
  if (typeof locationId !== 'string' || !ID.test(locationId)) return null;
  if (typeof date !== 'string' || !DATE.test(date) || typeof startTime !== 'string' || !TIME.test(startTime) || typeof endTime !== 'string' || !TIME.test(endTime)) return null;
  if (positionId !== null && positionId !== undefined && (typeof positionId !== 'string' || !ID.test(positionId))) return null;
  if (notes !== null && notes !== undefined && (typeof notes !== 'string' || notes.length > 1000)) return null;
  if (typeof isLead !== 'boolean') return null;
  return {
    employeeId: employeeId.trim().toUpperCase(), locationId, date, startTime, endTime,
    positionId: positionId || null, notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null, isLead,
  };
}

/** POST /weeks/{week}/shifts: {operationId, shift}. The operationId becomes the new shift's id, so a retry finds it. */
export function parseCreate(value: unknown, weekStart: string): { operationId: string; shift: ShiftDraft } | null {
  const v = record(value);
  if (!v || !only(v, ['operationId', 'shift']) || typeof v.operationId !== 'string' || !UUID.test(v.operationId)) return null;
  const shift = parseShiftDraft(v.shift);
  return shift && isDateInWeek(shift.date, weekStart) ? { operationId: v.operationId.toLowerCase(), shift } : null;
}

/** POST /weeks/{week}/shifts/check: {shift, shiftId?}. shiftId names the shift being edited. */
export function parseCheck(value: unknown, weekStart: string): { shift: ShiftDraft; shiftId: string | null } | null {
  const v = record(value);
  if (!v || !only(v, ['shift', 'shiftId'])) return null;
  if (v.shiftId !== undefined && v.shiftId !== null && !isShiftId(v.shiftId)) return null;
  const shift = parseShiftDraft(v.shift);
  return shift && isDateInWeek(shift.date, weekStart) ? { shift, shiftId: (v.shiftId as string | null | undefined) ?? null } : null;
}

/** POST /shifts/{id}: {expectedVersion, shift}. */
export function parseEdit(value: unknown): { expectedVersion: string; shift: ShiftDraft } | null {
  const v = record(value);
  if (!v || !only(v, ['expectedVersion', 'shift']) || typeof v.expectedVersion !== 'string' || !VERSION.test(v.expectedVersion)) return null;
  const shift = parseShiftDraft(v.shift);
  return shift ? { expectedVersion: v.expectedVersion, shift } : null;
}

/** POST /shifts/{id}/delete: {expectedVersion}. */
export function parseDelete(value: unknown): { expectedVersion: string } | null {
  const v = record(value);
  return v && only(v, ['expectedVersion']) && typeof v.expectedVersion === 'string' && VERSION.test(v.expectedVersion) ? { expectedVersion: v.expectedVersion } : null;
}

/** POST /weeks/{week}/copy: {operationId}. The web's copy command takes a version 4 UUID. */
export function parseCopy(value: unknown): { operationId: string } | null {
  const v = record(value);
  return v && only(v, ['operationId']) && typeof v.operationId === 'string' && UUID4.test(v.operationId) ? { operationId: v.operationId.toLowerCase() } : null;
}

/** POST /weeks/{week}/publish: {operationId, expectedVersion}. expectedVersion is the review's version. */
export function parsePublish(value: unknown): { operationId: string; expectedVersion: string } | null {
  const v = record(value);
  if (!v || !only(v, ['operationId', 'expectedVersion'])) return null;
  if (typeof v.operationId !== 'string' || !UUID.test(v.operationId) || typeof v.expectedVersion !== 'string' || !VERSION.test(v.expectedVersion)) return null;
  return { operationId: v.operationId.toLowerCase(), expectedVersion: v.expectedVersion };
}

/** Same shift values, so a retried edit whose first reply was lost reads as saved. */
export function sameShift(current: { employeeId: string; locationId: string; date: string; startTime: string; endTime: string; positionId?: string | null; notes?: string | null; isDesignatedLead: boolean }, draft: ShiftDraft): boolean {
  return current.employeeId === draft.employeeId && current.locationId === draft.locationId && current.date === draft.date
    && current.startTime.slice(0, 5) === draft.startTime && current.endTime.slice(0, 5) === draft.endTime
    && (current.positionId || null) === draft.positionId && (current.notes || null) === draft.notes && current.isDesignatedLead === draft.isLead;
}

/** The web validator's issues as codes the app words: blocking ones stop the save, the rest are for the Owner to see. */
export function projectIssues(issues: readonly { code: string; severity: string }[]) {
  const seen = new Set<string>();
  return issues.filter(i => !seen.has(i.code) && seen.add(i.code)).map(i => ({ code: i.code, blocking: i.severity === 'error' }))
    .sort((a, b) => Number(b.blocking) - Number(a.blocking));
}

export type ShiftState = 'draft' | 'changed' | 'published';

/** A shift in a draft week is a draft; one in a published week with an edit nobody has seen yet is changed. */
export function shiftState(scheduleStatus: string, held: boolean): ShiftState {
  return scheduleStatus === 'DRAFT' ? 'draft' : held ? 'changed' : 'published';
}

type Editor = Pick<OperationalShiftEditorData, 'locationId' | 'employeeOptions' | 'positionOptions'>;

/** GET /weeks/{week}: every location's shifts, drafts and held changes, and what the editor offers at each location. */
export function projectWeek(input: {
  schedule: OperationalScheduleData;
  pending: Pick<SchedulePendingChangesData, 'changedShiftIds' | 'changes' | 'pendingCount' | 'hasPendingChanges' | 'truncated'> | null;
  versions: ReadonlyMap<string, string>;
  statuses: readonly { locationId: string; status: string }[];
  editors: readonly Editor[];
  today: string; timeZone: string;
}) {
  const { schedule, pending } = input;
  const held = new Set(pending?.changedShiftIds ?? []);
  const status = new Map(input.statuses.map(s => [s.locationId, s.status]));
  const active = schedule.locations.filter(l => l.active);
  const positions = new Map<string, string>();
  const offered = new Map<string, { locationIds: Set<string>; positionIds: Set<string> }>();
  for (const editor of input.editors) {
    for (const p of editor.positionOptions) positions.set(p.id, p.name);
    for (const e of editor.employeeOptions) {
      const entry = offered.get(e.id) ?? { locationIds: new Set(), positionIds: new Set() };
      entry.locationIds.add(editor.locationId);
      for (const id of e.positionIds) entry.positionIds.add(id);
      offered.set(e.id, entry);
    }
  }
  const shifts = schedule.shifts.filter(s => s.scheduleStatus !== 'ARCHIVED' && input.versions.has(s.id)).map(s => ({
    id: s.id, version: input.versions.get(s.id)!, employeeId: s.employeeId, employeeName: s.employeeName, locationId: s.locationId,
    date: s.date, startTime: s.startTime, endTime: s.endTime, positionId: s.positionId ?? null, positionName: s.positionName,
    notes: s.notes ?? null, isLead: s.isDesignatedLead, calledOut: s.isCalloutApproved, state: shiftState(s.scheduleStatus, held.has(s.id)),
  }));
  const removed = (pending?.changes ?? []).filter(c => c.kind === 'REMOVED' && c.before).map(c => ({
    shiftId: c.shiftId, employeeId: c.employeeId, employeeName: c.employeeName, locationId: c.locationId,
    date: c.before!.date, startTime: c.before!.startTime, endTime: c.before!.endTime,
  }));
  const drafts = active.filter(l => status.get(l.id) === 'DRAFT').length;
  return {
    weekStart: schedule.weekStart, currentWeekStart: weekStartFor(input.today), today: input.today, timeZone: input.timeZone,
    locations: active.map(l => ({ id: l.id, name: l.name, shortName: l.shortName, status: weekStatus(status.get(l.id)) })),
    positions: [...positions].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    people: schedule.roster.map(e => ({
      id: e.id, name: `${e.firstName} ${e.lastName}`.trim(), minutes: e.scheduledMinutesInScope,
      locationIds: [...(offered.get(e.id)?.locationIds ?? [])].sort(), positionIds: [...(offered.get(e.id)?.positionIds ?? [])].sort(),
    })),
    shifts, removed,
    publish: { draftLocations: drafts, heldChanges: pending?.pendingCount ?? 0, needed: drafts > 0 || Boolean(pending?.hasPendingChanges) },
  };
}

function weekStatus(status: string | undefined): 'none' | 'draft' | 'published' {
  return status === 'DRAFT' ? 'draft' : status === 'PUBLISHED' ? 'published' : 'none';
}

type VersionState = {
  schedules: readonly { id: string; locationId: string; weekStart: string; status: string }[];
  shifts: readonly (PublishedShiftSnapshot & { sourceShiftId: string; scheduleId: string })[];
  revisions: readonly { id: string; weekStart: string }[];
};

/**
 * What the publish review showed, as one value: the week's schedules and their statuses, every shift's fields, and the
 * latest publication. Publish compares it with the state it commits against, so the Owner publishes what they saw.
 */
export function publishVersion(state: VersionState, weekStart: string): string {
  const schedules = state.schedules.filter(s => s.weekStart === weekStart).map(s => ({ id: s.id, locationId: s.locationId, status: s.status }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const ids = new Set(schedules.map(s => s.id));
  const shifts = state.shifts.filter(s => ids.has(s.scheduleId)).map(s => ({
    id: s.sourceShiftId, scheduleId: s.scheduleId, employeeId: s.employeeId, date: s.date, start: s.startTime.slice(0, 5), end: s.endTime.slice(0, 5),
    positionId: s.positionId || null, notes: s.notes || null, lead: s.isDesignatedLead, callout: s.isCalloutApproved,
  })).sort((a, b) => a.id.localeCompare(b.id));
  const latest = state.revisions.filter(r => r.weekStart === weekStart).at(-1)?.id ?? null;
  return createHash('sha256').update(stableExportJson({ schedules, shifts, latest })).digest('hex');
}

/** The week as it will be once published: every draft schedule of the week published. */
export function afterPublish<T extends Pick<VersionState, 'schedules'>>(state: T, weekStart: string): T {
  return { ...state, schedules: state.schedules.map(s => s.weekStart === weekStart && s.status === 'DRAFT' ? { ...s, status: 'PUBLISHED' } : s) };
}

type Line = { date: string; startTime: string; endTime: string; locationId: string };
const line = (s: PublishedShiftSnapshot): Line => ({ date: s.date, startTime: s.startTime.slice(0, 5), endTime: s.endTime.slice(0, 5), locationId: s.locationId });
const order = (a: Line, b: Line) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime);

/**
 * What changes for each person when the week is published: shifts added, removed and changed, compared with what they
 * were last shown. A shift given to someone else is removed for one person and added for the other. Everyone listed
 * sees the change in their schedule.
 */
export function projectPublishPeople(changes: readonly { before: PublishedShiftSnapshot | null; after: PublishedShiftSnapshot | null }[], names: ReadonlyMap<string, string>) {
  const people = new Map<string, { added: Line[]; removed: Line[]; changed: { before: Line; after: Line }[] }>();
  const person = (id: string) => { let p = people.get(id); if (!p) people.set(id, p = { added: [], removed: [], changed: [] }); return p; };
  for (const { before, after } of changes) {
    if (before && after && before.employeeId === after.employeeId) person(after.employeeId).changed.push({ before: line(before), after: line(after) });
    else {
      if (before) person(before.employeeId).removed.push(line(before));
      if (after) person(after.employeeId).added.push(line(after));
    }
  }
  return [...people].map(([employeeId, p]) => ({
    employeeId, name: names.get(employeeId) ?? null,
    added: p.added.sort(order), removed: p.removed.sort(order), changed: p.changed.sort((a, b) => order(a.after, b.after)),
  })).sort((a, b) => (a.name ?? '￿').localeCompare(b.name ?? '￿') || a.employeeId.localeCompare(b.employeeId));
}

/** Readiness warnings the web asks the Owner to review before publishing, per location. */
export function projectReadiness(locationId: string, r: { coverageGaps: number; missingLeadBlocks: number; underTargetCount: number; overTargetCount: number; positionNeedsSetup: boolean; staffingNeedsSetup: boolean; hasWarnings: boolean }) {
  return r.hasWarnings ? [{
    locationId, coverageGaps: r.coverageGaps, missingLeads: r.missingLeadBlocks, underTarget: r.underTargetCount, overTarget: r.overTargetCount,
    needsSetup: r.positionNeedsSetup || r.staffingNeedsSetup,
  }] : [];
}

type CopyRow = {
  status: 'COMMITTED' | 'SKIPPED'; reason: string | null; warnings: { code: string }[];
  employeeName?: string | null; locationId?: string; locationName?: string | null; date?: string; startTime?: string; endTime?: string;
};

/**
 * Copy last week, before or after: what copies (shifts, hours, people), what is already there, and what can't copy and
 * why. The same rows the web's copy receipt lists.
 */
export function projectCopy(rows: readonly CopyRow[]) {
  const copies = rows.filter(r => r.status === 'COMMITTED');
  const people = new Set(copies.map(r => r.employeeName ?? ''));
  const minutes = copies.reduce((sum, r) => sum + (r.startTime && r.endTime ? durationMinutes(r.startTime, r.endTime) : 0), 0);
  const view = (r: CopyRow) => ({
    employeeName: r.employeeName ?? null, locationId: r.locationId ?? null, locationName: r.locationName ?? null,
    date: r.date ?? null, startTime: r.startTime ?? null, endTime: r.endTime ?? null,
  });
  return {
    shifts: copies.length, minutes, people: people.size,
    already: rows.filter(r => r.reason === 'ALREADY_SCHEDULED').length,
    skipped: rows.filter(r => r.status === 'SKIPPED' && r.reason !== 'ALREADY_SCHEDULED').map(r => ({ ...view(r), reason: r.reason ?? 'UNAVAILABLE' })),
    warnings: copies.filter(r => r.warnings.length).map(r => ({ ...view(r), codes: [...new Set(r.warnings.map(w => w.code))] })),
  };
}
