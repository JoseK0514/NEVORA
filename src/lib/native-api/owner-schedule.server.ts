import 'server-only';
import { readOperationalSchedule, readOperationalShiftEditor, readSchedulePendingChanges } from '@/lib/company-access/operational-read.server';
import { assertOperationalAccess, assertOriginalOperationalAccess, isOperationalAuthorizationError } from '@/lib/company-access/operational-scope.server';
import { businessDate, shiftBoundaryInstants } from '@/lib/business-time';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import { ManualAssignmentConflictError } from '@/lib/data/manual-assignment-validation';
import { neonNotificationExecutor, pendingPublicationChanges, readNotificationWeekState } from '@/lib/data/notification-transactions';
import { publishScheduleChanges } from '@/lib/data/publication-revisions';
import { executeScheduleCopy, previewScheduleCopy } from '@/lib/data/schedule-copy';
import { getSchedulePublishReadiness } from '@/lib/data/schedule-publication-review';
import { deleteShift, getShiftForManagement, getShiftValidationContext, insertShiftAtLocation, updateShift } from '@/lib/data/schedules';
import { requireShiftReview, shiftReviewSql, ShiftReviewConflictError } from '@/lib/data/shift-review';
import { getWorkspace } from '@/lib/data/workspaces';
import { isDateInWeek } from '@/lib/date-utils';
import type { SqlExecutor } from '@/lib/notifications/types';
import { prepareExchangeContext } from '@/lib/scheduling/exchange-validation';
import { OpenShiftOwnerConfirmationError } from '@/lib/scheduling/open-shifts';
import { PublicationLocationMoveError } from '@/lib/scheduling/pending-changes';
import { validateShift } from '@/lib/scheduling/validate-shift';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { NATIVE_API_VERSION, nativeJson } from './http.server';
import {
  afterPublish, projectCopy, projectIssues, projectPublishPeople, projectReadiness, projectWeek, publishVersion, sameShift, type ShiftDraft,
} from './owner-schedule';

/**
 * Each function mirrors one web schedule action for an Owner (src/app/app/schedule/actions.ts and
 * publish/actions.ts): the same admission, the same validator before the write, the same writer, and the same admission
 * check after it. Replies use the native vocabulary: done 200, changed 409 (someone else changed it; reload),
 * refused 422 (the rules said no; reason is the web's code), unknown 202 (retry with the same operationId).
 */
export type Reply = { status: number; body: Record<string, unknown> };
const reply = (status: number, body: Record<string, unknown>): Reply => ({ status, body });
const done = (body: Record<string, unknown> = {}) => reply(200, { state: 'done', ...body });
const changed = () => reply(409, { state: 'changed', reason: 'conflict' });
const refused = (reason: string) => reply(422, { state: 'refused', reason });
const unknown = () => reply(202, { state: 'unknown' });
const invalid = () => reply(400, { state: 'invalid' });
const denied = () => reply(403, { state: 'denied' });
const unavailable = () => reply(503, { state: 'unavailable' });
const notFound = () => reply(404, { state: 'not_found' });
const isDenied = (error: unknown) => isOperationalAuthorizationError(error) || isManagementAuthorizationError(error);

/** The reply as the app reads it. */
export const sendReply = ({ status, body }: Reply): Response => nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);

class PublishReviewChanged extends Error { constructor() { super('publish_review_changed'); } }

type Readiness = (weekStart: string, locationId: string) => Promise<Parameters<typeof projectReadiness>[1] | null>;
const webReadiness: Readiness = (weekStart, locationId) => getSchedulePublishReadiness(weekStart, locationId, false).catch(() => null);

async function stillAdmitted(proof: SessionMutationProof, admission: Awaited<ReturnType<typeof assertOperationalAccess>>, ex: SqlExecutor) {
  try { await assertOriginalOperationalAccess(proof, admission, ex); return true; }
  catch (error) { if (isDenied(error)) return false; throw error; }
}

async function admit(proof: SessionMutationProof, footprint: Parameters<typeof assertOperationalAccess>[1], ex: SqlExecutor) {
  try { return await assertOperationalAccess(proof, footprint, ex); }
  catch (error) { if (isDenied(error)) return null; throw error; }
}

/** GET /weeks/{week}: the web's schedule read for every location, its held changes, and each location's editor options. */
export async function readOwnerWeek(proof: SessionMutationProof, weekStart: string, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  const [schedule, pending, workspace] = await Promise.all([
    readOperationalSchedule(proof, { weekStart }, ex), readSchedulePendingChanges(proof, { weekStart }, ex), getWorkspace(ex),
  ]);
  if (schedule.state !== 'ready') return schedule.reason === 'access_denied' ? denied() : unavailable();
  const active = schedule.data.locations.filter(l => l.active);
  const editors = await Promise.all(active.map(l => readOperationalShiftEditor(proof, { weekStart, locationId: l.id }, ex)));
  if (editors.some(e => e.state !== 'ready')) return unavailable();
  // Versions and statuses for exactly the rows the guarded read returned: the same review version the web editor checks.
  const ids = schedule.data.shifts.map(s => s.id);
  const [versions, statuses] = await Promise.all([
    ex.query<{ id: string; version: string }>({ text: `SELECT sh.id,${shiftReviewSql} AS version FROM shifts sh JOIN schedules s ON s.id=sh.schedule_id WHERE sh.id=ANY($1::text[])`, values: [ids] }),
    ex.query<{ locationId: string; status: string }>({ text: 'SELECT s.location_id AS "locationId",s.status FROM schedules s JOIN locations l ON l.id=s.location_id WHERE s.week_start=$1 AND l.workspace_id=$2', values: [weekStart, workspace.id] }),
  ]);
  return done({
    state: 'ready', observedAt: schedule.observedAt,
    ...projectWeek({
      schedule: schedule.data, pending: pending.state === 'ready' ? pending.data : null,
      versions: new Map(versions.map(v => [v.id, v.version])), statuses,
      editors: editors.flatMap(e => e.state === 'ready' ? [e.data] : []),
      today: businessDate(new Date(), workspace.timeZone), timeZone: workspace.timeZone,
    }),
  });
}

/** The web's validator, for the editor's inline conflicts before saving (the web runs it on save). */
async function validate(shift: ShiftDraft, weekStart: string, existing: Awaited<ReturnType<typeof getShiftForManagement>>, ex: SqlExecutor) {
  const workspace = await getWorkspace(ex);
  try { shiftBoundaryInstants(shift, workspace.timeZone); } catch { return [{ code: 'INVALID_SHIFT_TIMES', blocking: true }]; }
  const positionId = shift.positionId ?? undefined;
  const context = await getShiftValidationContext({ employeeId: shift.employeeId, locationId: shift.locationId, positionId, date: shift.date, weekStart }, ex);
  if (!context) return [{ code: 'EMPLOYEE_NOT_FOUND', blocking: true }];
  const adjusted = existing && existing.employeeId === shift.employeeId ? prepareExchangeContext(context, existing) : context;
  const result = validateShift({
    candidate: { employeeId: shift.employeeId, locationId: shift.locationId, positionId, date: shift.date, startTime: shift.startTime, endTime: shift.endTime, isDesignatedLead: shift.isLead },
    ...adjusted, mode: 'MANAGER_SCHEDULE',
  });
  return projectIssues(result.issues);
}

/** POST /weeks/{week}/shifts/check: conflicts for a new or edited shift, in the web's codes. Writes nothing. */
export async function checkOwnerShift(proof: SessionMutationProof, weekStart: string, shift: ShiftDraft, shiftId: string | null, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  const admission = await admit(proof, { kind: 'COMPANY' }, ex);
  if (!admission) return denied();
  const existing = shiftId ? await getShiftForManagement(shiftId, ex) : null;
  if (shiftId && (!existing || existing.weekStart !== weekStart)) return notFound();
  const issues = await validate(shift, weekStart, existing, ex);
  if (!await stillAdmitted(proof, admission, ex)) return denied();
  return done({ state: 'ready', issues });
}

/** POST /weeks/{week}/shifts: the web's createShiftAction for one assigned shift. */
export async function createOwnerShift(proof: SessionMutationProof, weekStart: string, operationId: string, shift: ShiftDraft, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  const admission = await admit(proof, { kind: 'LOCATIONS', locationIds: [shift.locationId] }, ex);
  if (!admission) return denied();
  if (admission.scope.mode !== 'COMPANY' || !isDateInWeek(shift.date, weekStart)) return denied();
  // A retry of a create whose reply was lost: the shift carries the operationId as its id.
  if (await getShiftForManagement(operationId, ex)) return done({ id: operationId });
  const issues = await validate(shift, weekStart, null, ex);
  const blocking = issues.find(i => i.blocking);
  if (!await stillAdmitted(proof, admission, ex)) return denied();
  if (blocking) return refused(blocking.code);
  try {
    await insertShiftAtLocation({
      actorEmployeeId: proof.employee.id, proof, weekStart, ids: [operationId], employeeId: shift.employeeId, locationId: shift.locationId,
      date: shift.date, startTime: shift.startTime, endTime: shift.endTime, notes: shift.notes ?? undefined, positionId: shift.positionId, isDesignatedLead: shift.isLead,
    }, ex);
  } catch (error) {
    if (isDenied(error)) return denied();
    if (error instanceof ManualAssignmentConflictError) return refused(error.code);
    return await getShiftForManagement(operationId, ex).catch(() => null) ? done({ id: operationId }) : unknown();
  }
  if (!await stillAdmitted(proof, admission, ex)) return denied();
  return done({ id: operationId, warnings: issues.filter(i => !i.blocking).map(i => i.code) });
}

/** POST /shifts/{id}: the web's updateShiftAction against the version the Owner edited. */
export async function editOwnerShift(proof: SessionMutationProof, shiftId: string, expectedVersion: string, shift: ShiftDraft, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  const admission = await admit(proof, undefined, ex);
  if (!admission) return denied();
  if (admission.scope.mode !== 'COMPANY') return denied();
  const editor = await readOperationalShiftEditor(proof, { shiftId }, ex);
  if (!await stillAdmitted(proof, admission, ex)) return denied();
  if (editor.state !== 'ready' || !editor.data.shift) return await getShiftForManagement(shiftId, ex) ? unavailable() : notFound();
  if (editor.data.saveAvailability !== 'available') return refused('LOCATION_INACTIVE');
  const current = editor.data.shift;
  if (current.reviewVersion !== expectedVersion) return sameShift(current, shift) ? done({ id: shiftId }) : changed();
  const existing = await getShiftForManagement(shiftId, ex);
  if (!existing || !isDateInWeek(shift.date, existing.weekStart)) return invalid();
  const moved = shift.locationId !== existing.locationId;
  const issues = await validate(shift, existing.weekStart, existing, ex);
  const blocking = issues.find(i => i.blocking);
  if (!await stillAdmitted(proof, admission, ex)) return denied();
  if (blocking) return refused(blocking.code);
  let updated: boolean;
  try {
    updated = await updateShift({
      actorEmployeeId: proof.employee.id, proof, shiftId, expectedReviewVersion: requireShiftReview(expectedVersion), employeeId: shift.employeeId,
      date: shift.date, startTime: shift.startTime, endTime: shift.endTime, notes: shift.notes ?? undefined, positionId: shift.positionId,
      isDesignatedLead: shift.isLead, ...(moved ? { locationId: shift.locationId } : {}),
    }, ex);
  } catch (error) {
    if (isDenied(error)) return denied();
    if (error instanceof PublicationLocationMoveError) return refused('MOVE_NEEDS_PUBLICATION');
    if (error instanceof ManualAssignmentConflictError) return refused(error.code);
    const now = await getShiftForManagement(shiftId, ex).catch(() => undefined);
    if (now && sameShift(now, shift)) return done({ id: shiftId });
    return error instanceof ShiftReviewConflictError ? changed() : unknown();
  }
  if (!await stillAdmitted(proof, admission, ex)) return denied();
  if (!updated) return refused('INVALID_SHIFT');
  return done({ id: shiftId, warnings: issues.filter(i => !i.blocking).map(i => i.code) });
}

/** POST /shifts/{id}/delete: the web's deleteShiftAction. A shift already gone reads as deleted, so a retry is safe. */
export async function deleteOwnerShift(proof: SessionMutationProof, shiftId: string, expectedVersion: string, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  const admission = await admit(proof, undefined, ex);
  if (!admission) return denied();
  if (admission.scope.mode !== 'COMPANY') return denied();
  const editor = await readOperationalShiftEditor(proof, { shiftId }, ex);
  if (!await stillAdmitted(proof, admission, ex)) return denied();
  if (editor.state !== 'ready' || !editor.data.shift) return await getShiftForManagement(shiftId, ex) ? unavailable() : done({ id: shiftId });
  if (editor.data.saveAvailability !== 'available') return refused('LOCATION_INACTIVE');
  if (editor.data.shift.reviewVersion !== expectedVersion) return changed();
  let deleted: boolean;
  try { deleted = await deleteShift(shiftId, proof, ex, requireShiftReview(expectedVersion)); }
  catch (error) {
    if (isDenied(error)) return denied();
    const now = await getShiftForManagement(shiftId, ex).catch(() => undefined);
    if (now === null) return done({ id: shiftId });
    return error instanceof ShiftReviewConflictError ? changed() : unknown();
  }
  if (!await stillAdmitted(proof, admission, ex)) return denied();
  return deleted ? done({ id: shiftId }) : refused('SHIFT_HAS_EXCHANGE_HISTORY');
}

/** GET /weeks/{week}/copy: what Copy last week would do now. */
export async function previewOwnerCopy(proof: SessionMutationProof, weekStart: string, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  try { return done({ state: 'ready', ...projectCopy(await previewScheduleCopy(proof, weekStart, ex)) }); }
  catch (error) { if (isDenied(error)) return denied(); throw error; }
}

/** POST /weeks/{week}/copy: the web's copyPreviousWeekAction; its receipt says what copied and what didn't. */
export async function applyOwnerCopy(proof: SessionMutationProof, weekStart: string, operationId: string, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  const admission = await admit(proof, { kind: 'COMPANY' }, ex);
  if (!admission) return denied();
  try {
    const receipt = await executeScheduleCopy(proof, { operationId, kind: 'PREVIOUS_WEEK', weekStart }, ex);
    return done({ id: operationId, ...projectCopy(receipt.rows) });
  } catch (error) {
    if (isDenied(error)) return denied();
    if (error instanceof Error && /^(COPY_COMMAND_CONFLICT|Invalid copy command)$/.test(error.message)) return invalid();
    return unknown();
  }
}

/** GET /weeks/{week}/publish: what changes for each person, the web's readiness warnings, and the version to publish. */
export async function readOwnerPublishReview(proof: SessionMutationProof, weekStart: string, ex: SqlExecutor = neonNotificationExecutor(), readiness: Readiness = webReadiness): Promise<Reply> {
  const admission = await admit(proof, { kind: 'COMPANY' }, ex);
  if (!admission) return denied();
  const [state, schedule] = await Promise.all([readNotificationWeekState([weekStart], ex), readOperationalSchedule(proof, { weekStart }, ex)]);
  if (schedule.state !== 'ready') return unavailable();
  const names = new Map(schedule.data.roster.map(e => [e.id, `${e.firstName} ${e.lastName}`.trim()]));
  const pending = pendingPublicationChanges(afterPublish(state, weekStart), weekStart);
  const drafts = state.schedules.filter(s => s.weekStart === weekStart && s.status === 'DRAFT').map(s => s.locationId);
  const touched = new Set([...drafts, ...pending.changes.flatMap(c => [c.before?.locationId, c.after?.locationId]).filter((v): v is string => !!v)]);
  const warnings = (await Promise.all([...touched].sort().map(async id => { const r = await readiness(weekStart, id); return r ? projectReadiness(id, r) : []; }))).flat();
  if (!await stillAdmitted(proof, admission, ex)) return denied();
  return done({
    state: 'ready', version: publishVersion(state, weekStart), draftLocationIds: drafts.sort(),
    hasChanges: drafts.length > 0 || pending.hasPendingChanges, people: projectPublishPeople(pending.changes, names), warnings,
  });
}

/** POST /weeks/{week}/publish: the web's Owner "Publish" (drafts and held changes together), only if the week is still what the review showed. */
export async function publishOwnerWeek(proof: SessionMutationProof, weekStart: string, operationId: string, expectedVersion: string, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  const admission = await admit(proof, { kind: 'COMPANY' }, ex);
  if (!admission) return denied();
  const state = await readNotificationWeekState([weekStart], ex);
  const replayed = () => readNotificationWeekState([weekStart], ex).then(s => s.revisions.find(r => r.weekStart === weekStart && r.sourceId === operationId)).catch(() => undefined);
  const earlier = state.revisions.find(r => r.weekStart === weekStart && r.sourceId === operationId);
  if (earlier) return done({ id: earlier.id, revision: earlier.revisionNumber });
  if (publishVersion(state, weekStart) !== expectedVersion) return changed();
  const people = projectPublishPeople(pendingPublicationChanges(afterPublish(state, weekStart), weekStart).changes, new Map()).length;
  const drafts = state.schedules.filter(s => s.weekStart === weekStart && s.status === 'DRAFT').map(s => s.locationId);
  let result: Awaited<ReturnType<typeof publishScheduleChanges>>;
  try {
    result = await publishScheduleChanges({
      weekStart, managerId: proof.employee.id, proof, draftLocationIds: drafts, sourceId: operationId,
      assertState: current => { if (publishVersion(current, weekStart) !== expectedVersion) throw new PublishReviewChanged(); },
    }, ex);
  } catch (error) {
    if (isDenied(error)) return denied();
    if (error instanceof PublishReviewChanged) return changed();
    if (error instanceof PublicationLocationMoveError) return refused('MOVE_NEEDS_PUBLICATION');
    if (error instanceof OpenShiftOwnerConfirmationError) return refused('OPEN_SHIFT_CONFIRMATION');
    const revision = await replayed();
    return revision ? done({ id: revision.id, revision: revision.revisionNumber, people }) : unknown();
  }
  if (!await stillAdmitted(proof, admission, ex)) return denied();
  if (!result.published || !result.revision) return refused('NOTHING_TO_PUBLISH');
  return done({ id: result.revision.id, revision: result.revision.revisionNumber, people });
}
