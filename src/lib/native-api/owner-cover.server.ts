import 'server-only';
import { assertOperationalAccess, isOperationalAuthorizationError } from '@/lib/company-access/operational-scope.server';
import { generationMutationGuards } from '@/lib/data/generation-guards';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import { notificationIntentStatements } from '@/lib/data/notifications';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { maintenanceExchangeSource, readShiftChangeMaintenanceSnapshot } from '@/lib/data/shift-change-maintenance';
import { getWorkspace } from '@/lib/data/workspaces';
import { bindWorkspaceNotificationConfig, readNotificationConfig } from '@/lib/notifications/config';
import { buildNotificationIntents } from '@/lib/notifications/recipients';
import type { SqlExecutor } from '@/lib/notifications/types';
import { affectedWorkweeks, shiftPeriod } from '@/lib/scheduling/periods';
import { rankShiftChangeCandidates } from '@/lib/scheduling/shift-change-evaluation';
import { projectShiftChangeState } from '@/lib/shift-changes/maintenance';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { COVER_REOFFER_COOLDOWN_MINUTES, coverOfferEventKey, coverSkipped, coverStatus, isCoverId, projectCoverPeople, type CoverCandidateFacts } from './owner-cover';
import type { Reply } from './owner-schedule.server';

/**
 * Find cover for an approved can't-work, over the web's own cover request: the request approval opened, the
 * marketplace's eligibility and fairness order (rankShiftChangeCandidates), and the same "Coverage available"
 * invitation the web sends. Owner only (the route checks the role; this checks company-wide operational access).
 * Suggestions are private management data, so nothing here is shown to employees.
 */
const reply = (status: number, body: Record<string, unknown>): Reply => ({ status, body });
const done = (body: Record<string, unknown>) => reply(200, { state: 'done', ...body });
const invalid = () => reply(400, { state: 'invalid' });
const denied = () => reply(403, { state: 'denied' });
const notFound = () => reply(404, { state: 'not_found' });
const changed = () => reply(409, { state: 'changed', reason: 'conflict' });
const refused = (reason: string) => reply(422, { state: 'refused', reason });
const unknown = () => reply(202, { state: 'unknown' });
const unavailable = () => reply(503, { state: 'unavailable' });
/** Dates leave as ISO 8601 with milliseconds and Z, the form the app's decoder reads. */
const iso = (value: string | null | undefined) => { const t = value ? Date.parse(value) : NaN; return Number.isNaN(t) ? null : new Date(t).toISOString(); };

async function admitted(proof: SessionMutationProof, ex: SqlExecutor) {
  try { await assertOperationalAccess(proof, { kind: 'COMPANY' }, ex); return true; }
  catch (error) { if (isOperationalAuthorizationError(error) || isManagementAuthorizationError(error)) return false; throw error; }
}

type Callout = { status: string; requestId: string | null; legacyManual: boolean };
async function readCallout(calloutId: string, ex: SqlExecutor): Promise<Callout | null> {
  const [row] = await ex.query<Callout>({
    text: 'SELECT status,linked_coverage_request_id AS "requestId",legacy_manual AS "legacyManual" FROM shift_callouts WHERE id=$1',
    values: [calloutId],
  });
  return row ?? null;
}

/** The cover request as the rules see it now, or why there's nothing to show. */
async function readCover(calloutId: string, ex: SqlExecutor, now: Date) {
  const callout = await readCallout(calloutId, ex);
  if (!callout) return { kind: 'missing' as const };
  if (callout.status !== 'APPROVED' || !callout.requestId || callout.legacyManual) return { kind: 'not_open' as const, callout };
  const [snapshot, workspace] = await Promise.all([readShiftChangeMaintenanceSnapshot(callout.requestId, 'EXCHANGE', ex, now), getWorkspace(ex)]);
  if (!snapshot || !snapshot.lifecycle.source || snapshot.row.linked_callout_id !== calloutId
    || snapshot.scheduling.facts.workspace.id !== workspace.id) return { kind: 'unavailable' as const };
  const effective = projectShiftChangeState(snapshot.lifecycle, new Date(snapshot.scheduling.observedAt));
  return { kind: 'ready' as const, requestId: callout.requestId, snapshot, effective, status: coverStatus(effective.status) };
}

/**
 * Who got "Coverage available" for this request within the cooldown, by the database's clock (the clock that stamped
 * the notifications), so a server clock that drifts can't shorten or stretch it.
 */
async function recentlyInvited(requestId: string, ex: SqlExecutor): Promise<Set<string>> {
  const rows = await ex.query<{ employeeId: string }>({
    text: `SELECT DISTINCT employee_id AS "employeeId" FROM notifications WHERE type='COVERAGE_INVITATION' AND source_kind='EXCHANGE'
      AND source_id=$1 AND created_at > clock_timestamp() - make_interval(mins => $2::int)`,
    values: [requestId, COVER_REOFFER_COOLDOWN_MINUTES],
  });
  return new Set(rows.map(r => r.employeeId));
}

type Ready = Extract<Awaited<ReturnType<typeof readCover>>, { kind: 'ready' }>;

/** Who got "Coverage available" for this request, and when last: approval's invitation or an Owner's offer. */
async function invitations(requestId: string, ex: SqlExecutor) {
  const rows = await ex.query<{ employeeId: string; at: string }>({
    text: `SELECT employee_id AS "employeeId",to_jsonb(max(created_at)) #>> '{}' AS at FROM notifications
      WHERE type='COVERAGE_INVITATION' AND source_kind='EXCHANGE' AND source_id=$1 GROUP BY employee_id`,
    values: [requestId],
  });
  return new Map(rows.map(r => [r.employeeId, iso(r.at)!]));
}

function eligible(cover: Ready) {
  return cover.status === 'open' && cover.effective.actionable ? rankShiftChangeCandidates(cover.snapshot.scheduling) : [];
}

function people(cover: Ready, invited: Map<string, string>) {
  const { facts } = cover.snapshot.scheduling, source = cover.snapshot.lifecycle.source!;
  const weeks = affectedWorkweeks(shiftPeriod(source));
  const listed: CoverCandidateFacts[] = eligible(cover).map(c => {
    const person = facts.employees.find(e => e.id === c.employeeId);
    const week = c.evaluation.scheduledProjections.find(p => p.employeeId === c.employeeId && p.weekStart === weeks[0])
      ?? c.evaluation.scheduledProjections.find(p => p.employeeId === c.employeeId);
    return {
      employeeId: c.employeeId, name: c.employeeName, decision: c.evaluation.decision as CoverCandidateFacts['decision'],
      week: week ? { existingHours: week.existingHours, projectedHours: week.projectedHours, maximumHours: week.maximumHours, targetHours: week.targetHours } : null,
      primaryLocationId: person?.primaryLocationId ?? null,
      availabilityConfirmed: !!person && weeks.every(w => person.weeklyAvailability.some(a => a.weekStart === w && a.submitted)),
      invitedAt: invited.get(c.employeeId) ?? null,
    };
  });
  return projectCoverPeople(listed, source.locationId);
}

function nameOf(cover: Ready, employeeId: unknown) {
  const e = cover.snapshot.scheduling.facts.employees.find(x => x.id === employeeId);
  return e ? { employeeId: e.id, name: `${e.firstName} ${e.lastName}` } : null;
}

function shift(cover: Ready) {
  const { facts } = cover.snapshot.scheduling, t = cover.snapshot.lifecycle.source!;
  return {
    date: t.date, startTime: t.startTime, endTime: t.endTime, locationId: t.locationId,
    locationName: facts.locations.find(l => l.id === t.locationId)?.name ?? null,
    positionName: t.positionId ? facts.positions.find(p => p.id === t.positionId)?.name ?? null : null,
    isLead: t.isDesignatedLead === true,
  };
}

/** GET /owner/cover/{calloutId}: the shift, where its cover stands, and who can take it, ranked, with reasons. */
export async function readOwnerCover(proof: SessionMutationProof, calloutId: string, ex: SqlExecutor = neonNotificationExecutor(), now = new Date()): Promise<Reply> {
  if (!isCoverId(calloutId)) return invalid();
  try {
    if (!await admitted(proof, ex)) return denied();
    const cover = await readCover(calloutId, ex, now);
    if (cover.kind === 'missing') return notFound();
    if (cover.kind === 'not_open') return done({ state: 'ready', status: 'not_open', calloutId });
    if (cover.kind === 'unavailable') return unavailable();
    const invited = await invitations(cover.requestId, ex);
    const row = cover.snapshot.row;
    return done({
      state: 'ready', observedAt: cover.snapshot.scheduling.observedAt, calloutId, requestId: cover.requestId,
      revision: cover.snapshot.lifecycle.revision, status: cover.status, shift: shift(cover),
      calledOut: nameOf(cover, row.requested_by_employee_id),
      takenBy: cover.status === 'waiting' || cover.status === 'covered' ? nameOf(cover, row.target_employee_id) : null,
      deadline: iso(cover.effective.completionDeadline),
      // Unknown rules can't prove an empty list: the app says so instead of "no one".
      eligibilityUnverified: cover.snapshot.lifecycle.eligibilityUnverified === true,
      people: cover.status === 'open' ? people(cover, invited) : [],
    });
  } catch { return unavailable(); }
}

async function offerSent(requestId: string, operationId: string, ex: SqlExecutor) {
  const rows = await ex.query<{ employeeId: string }>({
    text: `SELECT employee_id AS "employeeId" FROM notifications WHERE type='COVERAGE_INVITATION' AND source_kind='EXCHANGE'
      AND source_id=$1 AND split_part(event_key,':',5)=$2 AND split_part(event_key,':',2)='COVERAGE_OFFER'`,
    values: [requestId, operationId],
  });
  return rows.map(r => r.employeeId);
}

/**
 * POST /owner/cover/{calloutId}/offer {operationId, employeeIds}: "Coverage available" again, now, to the chosen people
 * who can still take the shift and weren't sent it in the last COVER_REOFFER_COOLDOWN_MINUTES. Who may claim doesn't
 * change: anyone eligible still can, as on the web.
 */
export async function offerOwnerCover(proof: SessionMutationProof, calloutId: string, operationId: string, employeeIds: readonly string[], ex: SqlExecutor = neonNotificationExecutor(), now = new Date()): Promise<Reply> {
  if (!isCoverId(calloutId)) return invalid();
  let requestId: string | null = null;
  try {
    if (!await admitted(proof, ex)) return denied();
    const cover = await readCover(calloutId, ex, now);
    if (cover.kind === 'missing') return notFound();
    if (cover.kind === 'unavailable') return unavailable();
    if (cover.kind === 'not_open') return refused('not_open');
    requestId = cover.requestId;
    // A retry of an offer that went through: the same answer, nothing sent twice.
    const sent = await offerSent(cover.requestId, operationId, ex);
    if (sent.length) return done({ offered: sent, skipped: coverSkipped(employeeIds, sent, await recentlyInvited(cover.requestId, ex)) });
    if (cover.status !== 'open') return refused(cover.status === 'waiting' || cover.status === 'covered' ? 'taken' : 'closed');
    const can = new Set(eligible(cover).map(c => c.employeeId));
    const recent = await recentlyInvited(cover.requestId, ex);
    const able = employeeIds.filter(id => can.has(id));
    // Someone who got "Coverage available" for this shift a few minutes ago isn't sent it again yet.
    const chosen = able.filter(id => !recent.has(id));
    if (!chosen.length) return refused(able.length ? 'recently_offered' : 'not_eligible');
    const { scheduling } = cover.snapshot;
    const config = bindWorkspaceNotificationConfig(readNotificationConfig(process.env), scheduling.facts.workspace);
    const intents = buildNotificationIntents({ after: maintenanceExchangeSource(cover.snapshot), recipients: cover.snapshot.recipients, environment: config.environment, now, policy: config.policy })
      .filter(i => i.type === 'COVERAGE_INVITATION' && chosen.includes(i.employeeId));
    if (!intents.length) return refused('not_eligible');
    for (const intent of intents) intent.eventKey = coverOfferEventKey(intent.environment, cover.requestId, intent.employeeId, operationId);
    const weeks = [...new Set(scheduling.ledger.flatMap(t => [t.weekStart, ...affectedWorkweeks(shiftPeriod(t))]))];
    // The source guards make the write fail if anything the rules read changed since: someone claimed it, the shift moved.
    await ex.transaction([...generationMutationGuards(scheduling.source, weeks), ...notificationIntentStatements(intents)]);
    const offered = intents.map(i => i.employeeId);
    return done({ offered, skipped: coverSkipped(employeeIds, offered, recent) });
  } catch {
    if (!requestId) return unavailable();
    // The reply may be lost after a commit: read back before saying anything.
    const id = requestId;
    const back = await Promise.all([offerSent(id, operationId, ex), recentlyInvited(id, ex)]).catch(() => null);
    if (back === null) return unknown();
    const [sent, recent] = back;
    if (sent.length) return done({ offered: sent, skipped: coverSkipped(employeeIds, sent, recent) });
    return changed();
  }
}
