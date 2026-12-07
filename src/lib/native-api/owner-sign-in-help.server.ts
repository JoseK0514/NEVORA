import 'server-only';
import { issueAssistedRecovery } from '@/lib/auth/recovery.server';
import { readPinKey } from '@/lib/clocker/pin-crypto.server';
import { readClockerPinOperation } from '@/lib/clocker/pin-operations.server';
import { ClockerPinError, readEmployeeClockerPin, setEmployeeClockerPin } from '@/lib/clocker/pins.server';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import type { SqlExecutor } from '@/lib/notifications/types';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { publicWorkspaceToken } from '@/lib/workspace-routing/token-envelope.server';
import { companyRefusal } from './owner-access.server';
import type { ClockerPinCommand } from './owner-sign-in-help';
import type { Reply } from './owner-schedule.server';
import { isoInstant } from './projections';

const reply = (status: number, body: Record<string, unknown>): Reply => ({ status, body });
const unavailable = () => reply(503, { state: 'unavailable' });
const owner = (proof: SessionMutationProof) => ({ employeeId: proof.employee.id, sessionTokenHash: proof.sessionTokenHash });
const pinFailure = (error: unknown): Reply | null => {
  if (!(error instanceof ClockerPinError)) return null;
  if (error.code === 'FORBIDDEN') return reply(403, { state: 'denied' });
  if (error.code === 'STALE') return reply(409, { state: 'changed', reason: 'pin_changed' });
  if (error.code === 'PIN_UNAVAILABLE') return reply(422, { state: 'refused', reason: 'pin_taken' });
  if (error.code === 'INVALID') return reply(400, { state: 'invalid' });
  return null;
};

/** GET /owner/team/{id}/clocker-pin: whether the person has a Clocker PIN, and its version for the next change. */
export async function readOwnerClockerPin(proof: SessionMutationProof, employeeId: string, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  try {
    const view = await readEmployeeClockerPin(owner(proof), employeeId, ex);
    return reply(200, { state: 'ready', employeeId: view.employeeId, configured: view.configured, version: view.version });
  } catch (error) { return pinFailure(error) ?? unavailable(); }
}

/**
 * POST /owner/team/{id}/clocker-pin: the web's PIN writer (saveClockerPinAction), Owner only. A resend of the same
 * operation finds the PIN already saved and says so, instead of failing on the version it moved.
 */
export async function setOwnerClockerPin(proof: SessionMutationProof, employeeId: string, command: ClockerPinCommand,
  ex: SqlExecutor = neonNotificationExecutor(), key?: Buffer): Promise<Reply> {
  let pinKey: Buffer;
  try { pinKey = key ?? readPinKey(); } catch { return unavailable(); }
  const recorded = async () => {
    const r = await readClockerPinOperation(owner(proof), employeeId, command.operationId, ex);
    return r.state === 'recorded' ? reply(200, { state: 'done', version: r.version }) : null;
  };
  try {
    const replay = await recorded();
    if (replay) return replay;
    const view = await setEmployeeClockerPin(owner(proof), { employeeId, pin: command.pin, expectedVersion: command.expectedVersion, operationId: command.operationId }, pinKey, ex);
    return reply(200, { state: 'done', version: view.version });
  } catch (error) {
    const known = pinFailure(error);
    if (known) return known;
    // The save may have committed before the reply was lost: read back before saying anything.
    return (await recorded().catch(() => null)) ?? reply(202, { state: 'unknown' });
  }
}

/**
 * POST /owner/team/{id}/recovery {attestation}: the web's assisted recovery. Returns the one-time code the person types
 * or opens at /reset-access#proof={code}; earlier unused codes stop working. Nothing is sent to the person.
 */
export async function issueOwnerRecovery(proof: SessionMutationProof, employeeId: string, attestation: string, ex: SqlExecutor = neonNotificationExecutor()): Promise<Reply> {
  if (employeeId === proof.employee.id) return reply(422, { state: 'refused', reason: 'self' });
  const refusal = await companyRefusal(proof, ex);
  if (refusal) return refusal;
  const issued = await issueAssistedRecovery(proof, employeeId, attestation, ex);
  if (issued.state !== 'issued') return unavailable();
  try {
    const expiresAt = isoInstant(issued.expiresAt);
    return reply(200, { state: 'done', employeeId, code: await publicWorkspaceToken('RECOVERY', issued.proof, Date.parse(expiresAt)), expiresAt });
  } catch { return unavailable(); }
}
