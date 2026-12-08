import { readSessionMutationProof } from '@/lib/auth/session';
import { offlineReviewHttpStatus, readOfflineClockerReview, resolveOfflineClockerReview } from '@/lib/clocker/offline-review.server';
import { isOperationalAuthorizationError } from '@/lib/company-access/operational-scope.server';
import { correctionBoundaryResponse, correctionJson, readCorrectionJson } from '@/lib/time-corrections/http.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const boundary = correctionBoundaryResponse(request, false, 'x-nevora-clocker-recovery');
  if (boundary) return boundary;
  try {
    const proof = await readSessionMutationProof();
    if (!proof) return correctionJson({ state: 'unavailable' }, 401);
    const result = await readOfflineClockerReview(proof);
    if (result.state === 'denied') return correctionJson({ state: 'unavailable' }, 403);
    return correctionJson(result);
  } catch (error) {
    return correctionJson({ state: 'unavailable' }, isOperationalAuthorizationError(error) ? 403 : 503);
  }
}

export async function POST(request: Request) {
  const boundary = correctionBoundaryResponse(request, true, 'x-nevora-clocker-recovery', 2048);
  if (boundary) return boundary;
  try {
    const proof = await readSessionMutationProof();
    if (!proof) return correctionJson({ state: 'unavailable' }, 401);
    const body = await readCorrectionJson(request, 2048).catch(() => null);
    const result = await resolveOfflineClockerReview(proof, body);
    return correctionJson(result, offlineReviewHttpStatus[result.state]);
  } catch {
    return correctionJson({ state: 'unavailable' }, 503);
  }
}
