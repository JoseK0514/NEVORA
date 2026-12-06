import { expect, it, rs } from '@rstest/core';
import { createCommerce, type BillingPort } from './service';

// Company closure (Jose, Dec 5, 2026; docs/native/company-closure-contract.md): the app asks commerce to stop the
// subscription with the installation's own secret. Exact keys, a lowercase UUID operation and a known mode only.
const business = { id: 'biz-fictional', slotId: 'slot-fictional', subscriptionId: 'sub_fictional' };
const installation = rs.fn(async (_id: string, secret: string, _readOnly?: boolean) => { if (secret !== 'instance-secret') throw Object.assign(Error('unauthorized'), { status: 401 }); return business; });
const closure = rs.fn(async () => ({ state: 'done' as const }));
const app = (billing?: Partial<BillingPort>) => createCommerce({ store: { installation } as never, origin: 'https://billing.example.test', allowedOrigins: [], billing: billing as BillingPort });
const call = (handler: ReturnType<typeof createCommerce>, body: unknown, secret = 'instance-secret') => handler(new Request('https://billing.example.test/internal/closure', {
  method: 'POST', headers: { authorization: `Bearer ${secret}`, 'x-nevora-installation': 'slot-fictional', 'content-type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body) }), '203.0.113.5');
const operationId = '7c1f3a52-9d4e-4b8a-a6f2-0e5d9c3b1a77';

it('passes a valid closure to billing with the installation\'s business, write-authorized', async () => {
  for (const mode of ['now', 'period_end', 'resume']) {
    const response = await call(app({ closure }), { operationId, mode });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ state: 'done' });
    expect(closure).toHaveBeenLastCalledWith(business, operationId, mode);
  }
  // The worker's read-only secret is allowed only for GET /internal/access.
  expect(installation).toHaveBeenLastCalledWith('slot-fictional', 'instance-secret', false);
});

it('refuses a malformed command without touching billing', async () => {
  closure.mockClear();
  for (const body of [{ operationId, mode: 'later' }, { operationId: operationId.toUpperCase(), mode: 'now' }, { operationId, mode: 'now', refund: true },
    { operationId: 'not-a-uuid', mode: 'now' }, [operationId, 'now'], 'not json']) {
    const response = await call(app({ closure }), body);
    expect(response.status).toBe(400);
  }
  expect(closure).not.toHaveBeenCalled();
});

it('answers billing_unavailable when this commerce has no billing, and refuses a wrong secret', async () => {
  const response = await call(app(), { operationId, mode: 'now' });
  expect(response.status).toBe(503);
  expect(await call(app({ closure }), { operationId, mode: 'now' }, 'wrong')).not.toHaveProperty('status', 200);
});
