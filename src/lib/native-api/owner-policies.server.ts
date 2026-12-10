import 'server-only';
import { BreakTypeError, listBreakTypes, saveBreakType } from '@/lib/clocker/break-types.server';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { applyWorkforceCommand, readOwnerPtoPolicyBasis, readWorkforceSettings } from '@/lib/workforce/settings.server';
import { moduleEnabled } from '@/lib/workspace-presentation/current.server';
import {
  parseBreakTypeWrite, parsePolicyWrite, policyCommand, policyReply, projectPolicy,
  type PtoPolicyRow, type Reply,
} from './owner-policies';

/**
 * The Owner's break types and time-off policies on iPhone, on the web's services: break-types.server.ts (Owner,
 * session and version checks, audit events) and the workforce settings command (Owner, revision and operation
 * receipts). The web's own policy screen saves through a cookie-only route, so this calls the service directly. Break
 * types follow the web's Breaks module switch; policies follow the web's Owner-only settings page, which has none.
 */

const owner = (proof: SessionMutationProof) => ({ employeeId: proof.employee.id, sessionTokenHash: proof.sessionTokenHash });
const off = (): Reply => ({ status: 404, body: { state: 'unsupported' } });

function breakFailure(error: unknown): Reply {
  if (error instanceof BreakTypeError) {
    if (error.code === 'FORBIDDEN') return { status: 403, body: { state: 'denied' } };
    if (error.code === 'INVALID') return { status: 400, body: { state: 'invalid' } };
  }
  return { status: 503, body: { state: 'unavailable' } };
}

/** GET /owner/break-types: every type, on ones first. */
export async function readOwnerBreakTypes(proof: SessionMutationProof): Promise<Reply> {
  try {
    if (!(await moduleEnabled('breaks'))) return off();
    return { status: 200, body: { state: 'ready', breakTypes: await listBreakTypes(owner(proof)) } };
  } catch (error) { return breakFailure(error); }
}

/** POST /owner/break-types: add one (id null, version 0) or edit one at its current version. */
export async function writeOwnerBreakType(proof: SessionMutationProof, body: unknown): Promise<Reply> {
  const write = parseBreakTypeWrite(body);
  if (!write) return { status: 400, body: { state: 'invalid' } };
  try {
    if (!(await moduleEnabled('breaks'))) return off();
    const saved = await saveBreakType(owner(proof), { ...write.settings, ...(write.id ? { id: write.id } : {}), expectedVersion: write.expectedVersion, operationId: write.operationId });
    return { status: 200, body: { state: 'done', breakType: saved } };
  } catch (error) {
    if (error instanceof BreakTypeError && error.code === 'DUPLICATE') return { status: 422, body: { state: 'refused', reason: 'duplicate_name' } };
    if (error instanceof BreakTypeError && error.code === 'STALE') return { status: 409, body: { state: 'changed', reason: 'conflict' } };
    if (error instanceof BreakTypeError && error.code === 'UNAVAILABLE') return { status: 202, body: { state: 'unknown' } };
    return breakFailure(error);
  }
}

/** GET /owner/time-off/policies. */
export async function readOwnerPolicies(proof: SessionMutationProof): Promise<Reply> {
  try {
    const settings = await readWorkforceSettings(proof);
    return { status: 200, body: { state: 'ready', policies: (settings.policies as PtoPolicyRow[]).map(projectPolicy) } };
  } catch { return { status: 503, body: { state: 'unavailable' } }; }
}

/** POST /owner/time-off/policies: name, full-day hours and on/off of a policy that exists. */
export async function writeOwnerPolicy(proof: SessionMutationProof, body: unknown): Promise<Reply> {
  const write = parsePolicyWrite(body);
  if (!write) return { status: 400, body: { state: 'invalid' } };
  if (proof.employee.role !== 'OWNER') return { status: 403, body: { state: 'denied' } };
  try {
    const basis = await readOwnerPtoPolicyBasis(proof, write.code, write.expectedRevision);
    if (!basis) return { status: 404, body: { state: 'not_found' } };
    const { earnedMinutesPer100Hours, carryoverCapMinutes } = basis;
    if (earnedMinutesPer100Hours === null || carryoverCapMinutes === null) return policyReply({ state: 'conflict' });
    return policyReply(await applyWorkforceCommand(proof, policyCommand(write, { earnedMinutesPer100Hours, carryoverCapMinutes })));
  } catch { return { status: 503, body: { state: 'unavailable' } }; }
}
