import 'server-only';
import { isOperationalAuthorizationError } from '@/lib/company-access/operational-scope.server';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import { readRecordedNoShows } from '@/lib/timecards/recorded-no-shows.server';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { projectNoShows } from './owner-no-shows';
import type { Reply } from './owner-schedule.server';

/** GET /owner/team/{id}/no-shows[/before/{cursor}]: the web's No-show history page (readRecordedNoShows). The Owner's
 * own record and anyone outside the company are denied, as on the web; a person who isn't there is not_found. */
export async function readOwnerNoShows(proof: SessionMutationProof, employeeId: string, before?: string): Promise<Reply> {
  if (proof.employee.role !== 'OWNER') return { status: 403, body: { state: 'denied' } };
  try {
    const source = await readRecordedNoShows(proof, employeeId, before);
    if (source.state !== 'ready') return source.reason === 'access_denied' ? { status: 403, body: { state: 'denied' } } : { status: 503, body: { state: 'unavailable' } };
    if (!source.data) return { status: 404, body: { state: 'not_found' } };
    return { status: 200, body: { state: 'ready', observedAt: source.observedAt, ...projectNoShows(source.data) } };
  } catch (error) {
    return isOperationalAuthorizationError(error) || isManagementAuthorizationError(error)
      ? { status: 403, body: { state: 'denied' } } : { status: 503, body: { state: 'unavailable' } };
  }
}
