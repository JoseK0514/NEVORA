import 'server-only';
import { Temporal } from '@js-temporal/polyfill';
import { readCompanyResult } from '@/lib/company-access/company-result.server';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { getWorkspace } from '@/lib/data/workspaces';
import { weekStartFor } from '@/lib/date-utils';
import type { SqlExecutor } from '@/lib/notifications/types';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { submitDelegatedTimeCorrection } from '@/lib/time-corrections/service';
import { mutateTimecard, readTimecards } from '@/lib/timecards/service';
import { companyRefusal } from './owner-access.server';
import { projectOwnerTimecard, projectOwnerTimecardSummary, weekOf, type OwnerTimecardApproval, type OwnerTimeFix } from './owner-timecards';
import type { Reply } from './owner-schedule.server';

const reply = (status: number, body: Record<string, unknown>): Reply => ({ status, body });
const unavailable = () => reply(503, { state: 'unavailable' });

/** Each person's maximum weekly hours from their scheduling settings, for the over-hours flag. Missing reads as none. */
async function maximumWeeklyHours(employeeIds: string[], ex: SqlExecutor): Promise<Map<string, number>> {
  if (!employeeIds.length) return new Map();
  const rows = await ex.query<{ employeeId: string; hours: string | number }>({
    text: `SELECT employee_id AS "employeeId", maximum_weekly_hours AS hours FROM employee_scheduling_settings WHERE employee_id=ANY($1::text[])`,
    values: [employeeIds],
  });
  return new Map(rows.map(r => [r.employeeId, Number(r.hours)]));
}

/**
 * GET /owner/timecards[/weeks/{monday}] (default: this week in the company's time zone). The web's timecards
 * under the web's company-access check, one row per person. The view goes stale after validForMs, as on the web.
 */
export async function readOwnerTimecards(proof: SessionMutationProof, weekStart: string | null, ex: SqlExecutor = neonNotificationExecutor(), view: 'week' | 'summary' = 'week'): Promise<Reply> {
  try {
    const start = weekStart ?? weekStartFor(Temporal.Now.zonedDateTimeISO((await getWorkspace(ex)).timeZone).toPlainDate().toString());
    const week = weekOf(start);
    const result = await readCompanyResult(proof, () => readTimecards(proof, week, ex), ex);
    if (result.state !== 'ready') {
      if (result.reason === 'access_denied') return reply(403, { state: 'denied' });
      // The company's time zone moved in this week: the web asks to review it there first.
      if (result.reason === 'calendar_reconciliation' || result.reason === 'calendar_date_reconciliation') return reply(422, { state: 'refused', reason: 'review_on_web' });
      return unavailable();
    }
    if (view === 'summary') return reply(200, { state: 'ready', week, ...projectOwnerTimecardSummary(result.cards, proof.employee.id) });
    const maxima = await maximumWeeklyHours(result.cards.map(c => c.card.employeeId), ex);
    return reply(200, {
      state: 'ready', observedAt: result.observedAt, validForMs: result.validForMs, week,
      timeClockSetupNeeded: result.timeClockSetupNeeded === true,
      people: result.cards.map(item => projectOwnerTimecard(item, proof.employee.id, maxima.get(item.card.employeeId) ?? null)),
    });
  } catch {
    return unavailable();
  }
}

/**
 * POST /owner/timecards/approve: the web's APPROVE command for one person's week. The database decides: an Owner's own
 * card can be approved if it satisfies the same time and schedule checks.
 */
export async function approveOwnerTimecard(proof: SessionMutationProof, approval: OwnerTimecardApproval, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  const refusal = await companyRefusal(proof, ex);
  if (refusal) return refusal;
  const { weekStart, ...rest } = approval;
  const result = await mutateTimecard(proof, { ...rest, ...weekOf(weekStart), action: 'APPROVE' }, ex).catch(() => ({ status: 'unavailable' as const }));
  switch (result.status) {
    case 'approved': return reply(200, { state: 'done', revision: result.revision, ...(result.ownChange ? { ownChange: true } : {}) });
    case 'blocked': return reply(422, { state: 'refused', reason: result.reason });
    case 'conflict': return reply(409, { state: 'changed', reason: 'conflict' });
    // The database may have committed: the app resends the same operationId, which replays the same receipt.
    case 'outcome-unknown': return reply(202, { state: 'unknown' });
    default: return unavailable();
  }
}

/**
 * POST /owner/timecards/fix: the web's correction ("Fix time"), filed by the Owner for someone else. It waits
 * for review like any fix: someone other than the person and the Owner who filed it decides, on the web or in Requests.
 * Nothing about the recorded punches changes until then.
 */
export async function fixOwnerTime(proof: SessionMutationProof, fix: OwnerTimeFix, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  const refusal = await companyRefusal(proof, ex);
  if (refusal) return refusal;
  const result = await submitDelegatedTimeCorrection(proof, fix.employeeId, fix.command, ex).catch(() => ({ status: 'unavailable' as const }));
  switch (result.status) {
    case 'approved': return reply(200, { state: 'done', id: result.requestId, requestId: result.requestId, revision: result.revision, waitsForReview: false, ownChange: true });
    case 'pending': return reply(200, { state: 'done', id: result.requestId, requestId: result.requestId, revision: result.revision, waitsForReview: true });
    case 'blocked': return reply(422, { state: 'refused', reason: result.reason });
    case 'conflict': return reply(409, { state: 'changed', reason: 'conflict' });
    case 'outcome-unknown': return reply(202, { state: 'unknown' });
    default: return unavailable();
  }
}
