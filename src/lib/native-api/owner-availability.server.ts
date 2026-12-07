import 'server-only';
import { isOperationalAuthorizationError, withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { listTeamAvailabilityWindows } from '@/lib/data/availability';
import { listAvailabilitySubmissionStatuses } from '@/lib/data/availability-submissions';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { getUpcomingAvailabilityWeek, getWeekSettings, setAvailabilityDeadline } from '@/lib/data/week-settings';
import { getWorkspace, WorkspaceConcurrencyError } from '@/lib/data/workspaces';
import { businessDate, localDateTimeToInstant } from '@/lib/business-time';
import { weekStartFor } from '@/lib/date-utils';
import type { SqlExecutor } from '@/lib/notifications/types';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { applyWorkforceCommand, readPtoAccount, readWorkforceSettings } from '@/lib/workforce/settings.server';
import { parseBalanceAdjustment, parseDeadline, projectTeamAvailability, projectTimeOffBalance } from './owner-availability';
import type { Reply } from './owner-schedule.server';

const denied = (): Reply => ({ status: 403, body: { state: 'denied' } });
const unavailable = (): Reply => ({ status: 503, body: { state: 'unavailable' } });
const invalid = (): Reply => ({ status: 400, body: { state: 'invalid' } });
const refusedAccess = (error: unknown) => isOperationalAuthorizationError(error) || isManagementAuthorizationError(error);
const owner = (proof: SessionMutationProof) => proof.employee.role === 'OWNER';

/** GET /owner/availability[/weeks/{monday}]: the web's team availability (src/components/manager-availability.tsx).
 * With no week, the next week that has a deadline, else this week, as the web chooses. */
export async function readOwnerAvailability(proof: SessionMutationProof, week: string | null, ex: SqlExecutor = neonNotificationExecutor(), now = new Date()): Promise<Reply> {
  if (!owner(proof)) return denied();
  try {
    const workspace = await getWorkspace(ex);
    const currentWeek = weekStartFor(businessDate(now, workspace.timeZone));
    const source = await withOperationalCompany(proof, async () => {
      const weekStart = week ?? (await getUpcomingAvailabilityWeek(currentWeek))?.weekStart ?? currentWeek;
      const [settings, statuses, windows] = await Promise.all([getWeekSettings(weekStart), listAvailabilitySubmissionStatuses(weekStart), listTeamAvailabilityWindows(weekStart)]);
      return { weekStart, settings, people: projectTeamAvailability(statuses, windows) };
    }, ex);
    if (source.state !== 'ready') return source.reason === 'access_denied' ? denied() : unavailable();
    const deadline = source.data.settings?.availabilityDeadline ?? null;
    return { status: 200, body: {
      state: 'ready', observedAt: now.toISOString(), timeZone: workspace.timeZone, currentWeek, weekStart: source.data.weekStart,
      deadline, locked: deadline !== null && Date.parse(deadline) < now.getTime(),
      submitted: source.data.people.filter(p => p.submitted).length, people: source.data.people,
    } };
  } catch (error) { return refusedAccess(error) ? denied() : unavailable(); }
}

/** POST /owner/availability/deadline: the web's deadline save (src/app/app/schedule/actions.ts). The Owner's date and
 * time is read in the workplace's zone, pinned to the zone they saw. Setting the same deadline again changes nothing. */
export async function setOwnerAvailabilityDeadline(proof: SessionMutationProof, body: unknown, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  if (!owner(proof)) return denied();
  const command = parseDeadline(body);
  if (!command) return invalid();
  try {
    const workspace = await getWorkspace(ex);
    if (workspace.timeZone !== command.timeZone) return { status: 409, body: { state: 'changed', reason: 'time_zone' } };
    let deadlineIso: string | undefined;
    if (command.deadline) {
      try { deadlineIso = localDateTimeToInstant(command.deadline, workspace.timeZone); } catch { return invalid(); }
    }
    await setAvailabilityDeadline({ weekStart: command.weekStart, deadlineIso, conversionWorkspace: command.deadline ? workspace : undefined, updatedBy: proof.employee.id, proof });
    const saved = await getWeekSettings(command.weekStart);
    return { status: 200, body: { state: 'done', weekStart: command.weekStart, deadline: saved?.availabilityDeadline ?? null } };
  } catch (error) {
    if (error instanceof WorkspaceConcurrencyError) return { status: 409, body: { state: 'changed', reason: 'time_zone' } };
    return refusedAccess(error) ? denied() : { status: 202, body: { state: 'unknown' } };
  }
}

/** GET /owner/team/{id}/time-off: the web's Owner balance read (Employees > Time off), with each policy's revision. */
export async function readOwnerTimeOffBalance(proof: SessionMutationProof, employeeId: string, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  if (!owner(proof)) return denied();
  try {
    const source = await withOperationalCompany(proof, () => Promise.all([readPtoAccount(proof, employeeId, ex), readWorkforceSettings(proof, ex)]), ex);
    if (source.state !== 'ready') return source.reason === 'access_denied' ? denied() : unavailable();
    const [account, settings] = source.data;
    if (!account) return { status: 404, body: { state: 'not_found' } };
    return { status: 200, body: { state: 'ready', ...projectTimeOffBalance(account, settings.policies as never) } };
  } catch (error) { return refusedAccess(error) ? denied() : unavailable(); }
}

/** POST /owner/team/{id}/time-off/adjust: the web's ADJUSTMENT ledger entry. A resend of the same operation returns
 * the same receipt. A stale policy, a balance below zero or a future date comes back as changed: reload and check. */
export async function adjustOwnerTimeOffBalance(proof: SessionMutationProof, employeeId: string, body: unknown, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  if (!owner(proof)) return denied();
  const command = parseBalanceAdjustment(body, employeeId);
  if (!command) return invalid();
  try {
    const outcome = await applyWorkforceCommand(proof, command, ex);
    switch (outcome.state) {
      case 'saved': return { status: 200, body: { state: 'done', id: outcome.receipt.entryId ?? null, minutes: outcome.receipt.minutes ?? null, balanceMinutes: outcome.receipt.balanceMinutes ?? null } };
      case 'unknown': return { status: 202, body: { state: 'unknown' } };
      case 'invalid': return invalid();
      default: return { status: 409, body: { state: 'changed', reason: 'conflict' } };
    }
  } catch (error) { return refusedAccess(error) ? denied() : { status: 202, body: { state: 'unknown' } }; }
}
