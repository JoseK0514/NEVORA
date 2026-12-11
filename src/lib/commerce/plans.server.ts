import 'server-only';
import { commerceEnabled, currentCommerceConnection, resetCommerceAccessCache } from './access';
import { appleOutcome, projectNativeBilling, type AppleOutcome, type NativeBilling } from '../native-api/billing';

/** The Owner's plans and billing state from commerce. Null when the company has no commerce billing. Throws when
 * commerce can't answer, so the caller says billing is unavailable. */
export async function readOwnerBilling(fetcher: typeof fetch = fetch): Promise<NativeBilling | null> {
  if (!commerceEnabled()) return null;
  const c = await currentCommerceConnection();
  const response = await fetcher(`${c.origin}/internal/plans`, {
    headers: { authorization: `Bearer ${c.secret}`, 'x-nevora-installation': c.installationId },
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error('commerce_plans_unavailable');
  const billing = projectNativeBilling(await response.json());
  await c.assertCurrent?.();
  return billing;
}

/** Sends a signed Apple transaction for commerce to verify and record. Commerce decides access, never the app. */
export async function submitAppleTransaction(input: { signedTransaction: string; signedRenewalInfo?: string }, fetcher: typeof fetch = fetch): Promise<AppleOutcome> {
  if (!commerceEnabled()) return 'unavailable';
  const c = await currentCommerceConnection();
  const response = await fetcher(`${c.origin}/internal/apple`, {
    method: 'POST',
    headers: { authorization: `Bearer ${c.secret}`, 'x-nevora-installation': c.installationId, 'content-type': 'application/json' },
    body: JSON.stringify(input), cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  const outcome = appleOutcome(response.status, await response.json().catch(() => null));
  // A recorded purchase changes access now; drop this instance's cached grant so the next request reads it.
  if (outcome === 'applied') resetCommerceAccessCache();
  return outcome;
}
