import { readOfflineClockerReview } from '@/lib/clocker/offline-review.server';
import { isOperationalAuthorizationError } from '@/lib/company-access/operational-scope.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeOwner } from '@/lib/native-api/http.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (request: Request) => withNativeOwner(request, false, async proof => {
  try {
    const result = await readOfflineClockerReview(proof);
    if (result.state === 'denied') return nativeFailure('denied', 403);
    return nativeJson({ apiVersion: NATIVE_API_VERSION, ...result });
  } catch (error) {
    return isOperationalAuthorizationError(error) ? nativeFailure('denied', 403) : nativeFailure('unavailable', 503);
  }
});
