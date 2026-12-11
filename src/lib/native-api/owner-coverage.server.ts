import 'server-only';
import { isOperationalAuthorizationError } from '@/lib/company-access/operational-scope.server';
import { readOwnerCoverageWeek } from '@/lib/data/coverage-repair.server';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import type { SqlExecutor } from '@/lib/notifications/types';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { isCoverageWeek, projectCoverage } from './owner-coverage';
import type { Reply } from './owner-schedule.server';

/** GET /owner/coverage/weeks/{weekStart}: open places from today on, by location, with the people who could fill each.
 * ready 200; invalid 400 (not a week start); denied 403; unavailable 503. */
export async function readOwnerCoverage(proof: SessionMutationProof, weekStart: string, ex: SqlExecutor = neonNotificationExecutor(), now = new Date()): Promise<Reply> {
  if (proof.employee.role !== 'OWNER') return { status: 403, body: { state: 'denied' } };
  if (!isCoverageWeek(weekStart)) return { status: 400, body: { state: 'invalid' } };
  try {
    const read = await readOwnerCoverageWeek(proof, weekStart, ex, now);
    if (read.state !== 'ready') {
      if (read.reason === 'access_denied') return { status: 403, body: { state: 'denied' } };
      return { status: 503, body: { state: 'unavailable' } };
    }
    return { status: 200, body: { state: 'ready', observedAt: now.toISOString(), weekStart, today: read.data.today, locations: projectCoverage(read.data.gaps) } };
  } catch (error) {
    if (isOperationalAuthorizationError(error) || isManagementAuthorizationError(error)) return { status: 403, body: { state: 'denied' } };
    return { status: 503, body: { state: 'unavailable' } };
  }
}
