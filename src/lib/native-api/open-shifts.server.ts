import 'server-only';

import { isOperationalAuthorizationError } from '@/lib/company-access/operational-scope.server';
import { isManagementAuthorizationError } from '@/lib/data/management-session';
import { executeOpenShift, listClaimableOpenShifts, readManagedOpenShifts } from '@/lib/data/open-shifts.server';
import { parseOpenShiftCommand } from '@/lib/scheduling/open-shifts';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { moduleEnabled } from '@/lib/workspace-presentation/current.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson } from './http.server';

const respond = (body: object, status = 200) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);
const denied = () => respond({ state: 'forbidden' }, 403);

export async function readNativeOpenShifts(proof: SessionMutationProof): Promise<Response> {
  if (!await moduleEnabled('marketplace')) return denied();
  try {
    const data = proof.employee.role === 'OWNER'
      ? await readManagedOpenShifts(proof)
      : { shifts: await listClaimableOpenShifts(proof) };
    return respond({ state: 'ready', ...data });
  } catch (error) {
    return isOperationalAuthorizationError(error) || isManagementAuthorizationError(error)
      ? denied() : nativeFailure('unavailable', 503);
  }
}

export async function mutateNativeOpenShift(proof: SessionMutationProof, input: unknown): Promise<Response> {
  const command = parseOpenShiftCommand(input);
  if (!command) return nativeFailure('invalid', 400);
  const owner = proof.employee.role === 'OWNER';
  if (owner === (command.kind === 'claim')) return denied();
  if (command.kind !== 'withdraw' && !await moduleEnabled('marketplace')) return denied();
  const result = await executeOpenShift(proof, command);
  const status = {
    posted: 200, claimed: 200, withdrawn: 200, filled: 409, expired: 410, ineligible: 409, conflict: 409,
    outcome_unknown: 503, invalid: 400, forbidden: 403, unavailable: 404,
  };
  return respond(result, result.state === 'withdrawn' && command.kind === 'claim' ? 410 : status[result.state]);
}
