import { reportHandledServerError } from '@/lib/server-error';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerBilling } from '@/lib/commerce/plans.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET: the plans, the company's plan and how it pays (docs/native/pricing-and-subscription-contract.md). Owner only;
 * open while the company is paused, so the Owner can subscribe. `none`: this company has no billing to show. */
export const GET = (request: Request) => withNativeOwner(request, false, async () => {
  try {
    const billing = await readOwnerBilling();
    return nativeJson(billing ? { apiVersion: NATIVE_API_VERSION, state: 'ready', billing } : { apiVersion: NATIVE_API_VERSION, state: 'none' });
  } catch (error) {
    reportHandledServerError(error, '/api/mobile/v1/owner/billing');
    return nativeFailure('unavailable', 503);
  }
});
