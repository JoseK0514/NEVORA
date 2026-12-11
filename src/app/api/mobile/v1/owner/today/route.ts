import { isOperationalAuthorizationError, withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { readToday } from '@/lib/data/today.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { projectOwnerToday } from '@/lib/native-api/owner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/today: today's published shifts against recorded punches, read-only. The same company-wide read as the
 * web's Today (src/app/api/manager/today/route.ts); a 403 denied means the account no longer oversees the company. */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => {
  try {
    const source = await withOperationalCompany(proof, () => readToday(proof));
    if (source.state === 'unavailable') return nativeFailure(source.reason === 'access_denied' ? 'denied' : 'unavailable', source.reason === 'access_denied' ? 403 : 503);
    const today = source.data;
    if (today.state !== 'ready') return nativeFailure(today.reason === 'access_denied' ? 'denied' : 'unavailable', today.reason === 'access_denied' ? 403 : 503);
    return nativeJson({ apiVersion: NATIVE_API_VERSION, ...projectOwnerToday(today) });
  } catch (error) {
    return isOperationalAuthorizationError(error) ? nativeFailure('denied', 403) : nativeFailure('unavailable', 503);
  }
});
