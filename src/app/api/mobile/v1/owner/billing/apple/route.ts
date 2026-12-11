import { reportHandledServerError } from '@/lib/server-error';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { parseAppleSubmission } from '@/lib/native-api/billing';
import { submitAppleTransaction } from '@/lib/commerce/plans.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST {signedTransaction, signedRenewalInfo?}: an App Store purchase or renewal the app saw. Commerce verifies
 * Apple's signature and this company's account token before it changes access. Safe to repeat. */
export const POST = (request: Request) => withNativeOwner(request, true, async () => {
  const input = parseAppleSubmission(await readNativeJson(request, 70000));
  if (!input) return nativeFailure('invalid', 400);
  try {
    const outcome = await submitAppleTransaction(input);
    return nativeJson({ apiVersion: NATIVE_API_VERSION, state: outcome }, outcome === 'unavailable' ? 503 : 200);
  } catch (error) {
    reportHandledServerError(error, '/api/mobile/v1/owner/billing/apple');
    return nativeFailure('unavailable', 503);
  }
});
