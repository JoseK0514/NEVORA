import {requireSessionMutationProof} from '@/lib/auth/session';
import {isOperationalAuthorizationError} from '@/lib/company-access/operational-scope.server';
import {isManagementAuthorizationError} from '@/lib/data/management-session';
import {
  correctionBoundaryResponse,
  correctionJson,
  readCorrectionJson,
} from '@/lib/time-corrections/http.server';
import {readAccrualOperations} from '@/lib/workforce/pto-accrual-read.server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** POST carries a private, bounded selector; this endpoint never mutates. */
export async function POST(request: Request) {
  const blocked = correctionBoundaryResponse(request, true, 'x-nevora-workforce');
  if (blocked) return blocked;
  let proof;
  try {
    proof = await requireSessionMutationProof();
  } catch {
    return correctionJson({state: 'unavailable'}, 401);
  }
  let value: unknown;
  try {
    value = await readCorrectionJson(request);
  } catch {
    return correctionJson({state: 'invalid'}, 400);
  }
  try {
    const result = await readAccrualOperations(proof, value);
    return correctionJson(
      result,
      result.state === 'ready' ? 200 : result.state === 'invalid' ? 400 : 503,
    );
  } catch (error) {
    return correctionJson(
      {state: 'unavailable'},
      isOperationalAuthorizationError(error) || isManagementAuthorizationError(error) ? 403 : 503,
    );
  }
}
