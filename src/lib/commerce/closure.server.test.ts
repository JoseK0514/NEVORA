import { beforeEach, expect, it, rs } from '@rstest/core';

const state = rs.hoisted(() => ({ enabled: true, authority: {} as Record<string, unknown> }));
rs.mock('server-only', () => ({}));
rs.mock('./access', () => ({
  commerceEnabled: () => state.enabled,
  currentCommerceConnection: async () => ({ origin: 'https://billing.example.test', installationId: 'slot-fictional', secret: 'instance-secret' }),
  fetchCommerceAuthority: async () => state.authority,
}));
const { changeClosureBilling, readClosureBilling } = await import('./closure.server');

const later = new Date(Date.now() + 10 * 86400000).toISOString(), earlier = new Date(Date.now() - 86400000).toISOString();
beforeEach(() => { state.enabled = true; state.authority = {}; });

// Company closure (Jose, Dec 5, 2026): what closing has to stop, read fresh from commerce.
it('reads what billing closing has to stop, and when the paid period or trial ends', async () => {
  state.authority = { state: 'paid', paidThrough: later };
  expect(await readClosureBilling()).toEqual({ source: 'stripe', periodEnd: later });
  // NEVORA can't cancel an Apple subscription; the app sends the Owner to iPhone Settings instead.
  state.authority = { state: 'paid', paidThrough: later, billingSource: 'apple' };
  expect(await readClosureBilling()).toEqual({ source: 'apple', periodEnd: later });
  state.authority = { state: 'grace', paidThrough: earlier, reason: 'payment_failed' };
  expect(await readClosureBilling()).toEqual({ source: 'stripe', periodEnd: null });
  state.authority = { state: 'trial', trialEndsAt: later };
  expect(await readClosureBilling()).toEqual({ source: 'trial', periodEnd: later });
  state.authority = { state: 'trial', trialEndsAt: earlier };
  expect(await readClosureBilling()).toEqual({ source: 'none', periodEnd: null });
  state.authority = { state: 'restricted' };
  expect(await readClosureBilling()).toEqual({ source: 'none', periodEnd: null });
  state.enabled = false;
  expect(await readClosureBilling()).toEqual({ source: 'none', periodEnd: null });
});

it('asks commerce with the installation secret, and trusts only a confirmed answer', async () => {
  const fetcher = rs.fn(async () => Response.json({ state: 'done' }));
  expect(await changeClosureBilling('7c1f3a52-9d4e-4b8a-a6f2-0e5d9c3b1a77', 'now', fetcher as never)).toBe('done');
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://billing.example.test/internal/closure');
  expect(init.headers).toMatchObject({ authorization: 'Bearer instance-secret', 'x-nevora-installation': 'slot-fictional' });
  expect(JSON.parse(String(init.body))).toEqual({ operationId: '7c1f3a52-9d4e-4b8a-a6f2-0e5d9c3b1a77', mode: 'now' });
  await expect(changeClosureBilling('7c1f3a52-9d4e-4b8a-a6f2-0e5d9c3b1a77', 'now', (async () => Response.json({ error: 'billing_unavailable' }, { status: 503 })) as never)).rejects.toThrow();
  await expect(changeClosureBilling('7c1f3a52-9d4e-4b8a-a6f2-0e5d9c3b1a77', 'now', (async () => Response.json({ state: 'maybe' })) as never)).rejects.toThrow();
  state.enabled = false;
  expect(await changeClosureBilling('7c1f3a52-9d4e-4b8a-a6f2-0e5d9c3b1a77', 'resume', fetcher as never)).toBe('none');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
