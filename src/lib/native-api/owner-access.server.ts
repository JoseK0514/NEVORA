import 'server-only';
import { assertOperationalAccess, isOperationalAuthorizationError } from '@/lib/company-access/operational-scope.server';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import type { SqlExecutor } from '@/lib/notifications/types';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import type { Reply } from './owner-schedule.server';

/**
 * Some web services report a refused session or scope as plain "unavailable". Before calling one, the native routes run
 * the same company-access check the service runs, so a refusal reaches the app as 403 denied, never as an outage it
 * would retry. Real failures still come back as 503.
 */
export async function companyRefusal(proof: SessionMutationProof, ex: SqlExecutor): Promise<Reply | null> {
  try { await assertOperationalAccess(proof, { kind: 'COMPANY' }, ex); return null; }
  catch (error) {
    if (isOperationalAuthorizationError(error) || isManagementAuthorizationError(error)) return { status: 403, body: { state: 'denied' } };
    return { status: 503, body: { state: 'unavailable' } };
  }
}
