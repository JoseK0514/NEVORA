import 'server-only';
import { commerceEnabled, currentCommerceConnection, fetchCommerceAuthority } from './access';

/** What closing has to stop, for the Owner's screen. `periodEnd` is the end of the paid period (Stripe or Apple) or
 * of the trial; null when there is no period to wait for, so only "close now" is offered. NEVORA can't cancel an
 * Apple subscription: with `apple` the app sends the Owner to iPhone Settings to turn off renewal. */
export type ClosureBilling = { source: 'stripe' | 'apple' | 'trial' | 'none'; periodEnd: string | null };
export type ClosureBillingMode = 'now' | 'period_end' | 'resume';

const instant = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && time > Date.now() ? new Date(time).toISOString() : null;
};

/** Fresh billing facts from commerce, never the cached operational grant. A company without commerce has nothing
 * to bill. Throws when commerce can't answer: the caller says billing is unavailable and changes nothing. */
export async function readClosureBilling(fetcher: typeof fetch = fetch): Promise<ClosureBilling> {
  if (!commerceEnabled()) return { source: 'none', periodEnd: null };
  const authority = await fetchCommerceAuthority(await currentCommerceConnection(), fetcher);
  const paidThrough = instant(authority.paidThrough), trialEndsAt = instant(authority.trialEndsAt);
  if (authority.billingSource === 'apple' && authority.state === 'paid' && paidThrough) return { source: 'apple', periodEnd: paidThrough };
  if (authority.state === 'paid' && paidThrough) return { source: 'stripe', periodEnd: paidThrough };
  // A failed renewal still has a live subscription to stop, but no paid period left to wait for.
  if (authority.state === 'grace' || authority.reason === 'payment_failed') return { source: 'stripe', periodEnd: null };
  if (authority.state === 'trial' && trialEndsAt) return { source: 'trial', periodEnd: trialEndsAt };
  return { source: 'none', periodEnd: null };
}

/** Ask commerce to stop (or resume) the subscription for this closure. Idempotent per operation and mode, so a retry
 * after a lost reply is safe. Resolves only when commerce confirmed it; anything else throws, and the closure isn't
 * saved. A company without commerce has nothing to change. */
export async function changeClosureBilling(operationId: string, mode: ClosureBillingMode, fetcher: typeof fetch = fetch): Promise<'done' | 'none'> {
  if (!commerceEnabled()) return 'none';
  const c = await currentCommerceConnection();
  const response = await fetcher(`${c.origin}/internal/closure`, {
    method: 'POST',
    headers: { authorization: `Bearer ${c.secret}`, 'x-nevora-installation': c.installationId, 'content-type': 'application/json' },
    body: JSON.stringify({ operationId, mode }),
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error('commerce_closure_unavailable');
  const value = await response.json().catch(() => null) as { state?: unknown } | null;
  if (value?.state !== 'done' && value?.state !== 'none') throw Error('commerce_closure_unreadable');
  await c.assertCurrent?.();
  return value.state;
}
