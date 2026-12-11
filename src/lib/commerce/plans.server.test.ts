import { beforeEach, expect, it, rs } from '@rstest/core';

const state = rs.hoisted(() => ({ enabled: true, resets: 0 }));
rs.mock('server-only', () => ({}));
rs.mock('./access', () => ({
  commerceEnabled: () => state.enabled,
  currentCommerceConnection: async () => ({ origin: 'https://billing.example.test', installationId: 'slot-fictional', secret: 'instance-secret' }),
  resetCommerceAccessCache: () => { state.resets++; },
}));
const { readOwnerBilling, submitAppleTransaction } = await import('./plans.server');
const { parseAppleSubmission, projectNativeBilling } = await import('../native-api/billing');

// Pricing tiers and the Apple subscription (Jose, Dec 5, 2026; docs/native/pricing-and-subscription-contract.md).
const token = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b';
const reply = (overrides: Record<string, unknown> = {}) => ({
  currency: 'usd',
  plans: [{ key: 'small', employees: 30, amount: 1900, appleProductId: 'com.velani.nevora.employee.plan.small' },
    { key: 'team', employees: 50, amount: 2900, appleProductId: 'com.velani.nevora.employee.plan.team' }],
  plan: null, billingSource: null, paidThrough: null, trialEndsAt: '2026-12-30T12:00:00.000Z', activeEmployees: 12, employeeLimit: 50,
  apple: { accountToken: token, subscribeOpensAt: '2026-12-23T12:00:00.000Z' }, ...overrides,
});
beforeEach(() => { state.enabled = true; state.resets = 0; });

it('projects the two plans, recommends the smallest that covers today\'s team and keeps Stripe out of the reply', () => {
  const billing = projectNativeBilling(reply());
  expect(billing.plans.map(p => [p.key, p.employees, p.amount])).toEqual([['small', 30, 1900], ['team', 50, 2900]]);
  expect(billing).toMatchObject({ recommended: 'small', current: null, source: null, apple: { accountToken: token } });
  expect(projectNativeBilling(reply({ activeEmployees: 0 })).recommended).toBe('small');
  expect(projectNativeBilling(reply({ activeEmployees: 30 })).recommended).toBe('small');
  expect(projectNativeBilling(reply({ activeEmployees: 31 })).recommended).toBe('team');
  expect(projectNativeBilling(reply({ activeEmployees: 50 })).recommended).toBe('team');
  expect(projectNativeBilling(reply({ activeEmployees: 51 })).recommended).toBeNull();
  expect(projectNativeBilling(reply({ plan: 'small', employeeLimit: 30 })).employeeLimit).toBe(30);
  expect(projectNativeBilling(reply({ plan: 'team', billingSource: 'stripe', employeeLimit: 50 }))).toMatchObject({ current: 'team', source: 'stripe' });
  expect(projectNativeBilling(reply({ apple: null })).apple).toBeNull();
  expect(JSON.stringify(projectNativeBilling(reply({ stripeCustomerId: 'cus_secret' })))).not.toContain('cus_');
});

it('refuses a reply with a wrong price list rather than show a wrong price', () => {
  const plans = reply().plans;
  for (const overrides of [{ currency: 'eur' }, { plans: plans.slice(0, 1) }, { plans: [plans[1], plans[0]] },
    { plans: [{ ...plans[0], employees: 15 }, plans[1]] }, { plans: [plans[0], { ...plans[1], employees: 30 }] }, { plans: [{ ...plans[0], amount: -1 }, plans[1]] },
    { plans: [{ ...plans[0], appleProductId: 'bad id' }, plans[1]] }, { plan: 'up30' }, { billingSource: 'paypal' },
    { employeeLimit: 100 }, { employeeLimit: 15 }, { activeEmployees: -1 }, { apple: { accountToken: 'not-a-uuid', subscribeOpensAt: null } },
    { trialEndsAt: 'soon' }])
    expect(() => projectNativeBilling(reply(overrides))).toThrow('invalid_plans');
});

it('reads plans with the installation secret and answers null for a company without billing', async () => {
  const fetcher = rs.fn(async (_url: string, _init: RequestInit) => Response.json(reply()));
  expect((await readOwnerBilling(fetcher as never))?.recommended).toBe('small');
  expect(fetcher.mock.calls[0][0]).toBe('https://billing.example.test/internal/plans');
  expect(fetcher.mock.calls[0][1].headers).toEqual({ authorization: 'Bearer instance-secret', 'x-nevora-installation': 'slot-fictional' });
  await expect(readOwnerBilling((async () => new Response('{}', { status: 503 })) as never)).rejects.toThrow('commerce_plans_unavailable');
  state.enabled = false;
  expect(await readOwnerBilling(fetcher as never)).toBeNull();
});

it('forwards a signed transaction, maps refusals and drops the cached grant only after a recorded purchase', async () => {
  const jws = 'aGVhZA.Ym9keQ.c2ln';
  const answer = (status: number, body: unknown) => rs.fn(async () => Response.json(body, { status }));
  const ok = answer(200, { state: 'applied', plan: 'small', paidThrough: '2027-01-05T00:00:00.000Z' });
  expect(await submitAppleTransaction({ signedTransaction: jws }, ok as never)).toBe('applied');
  expect(state.resets).toBe(1);
  expect(JSON.parse(String((ok.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ signedTransaction: jws });
  expect(await submitAppleTransaction({ signedTransaction: jws }, answer(200, { state: 'stale' }) as never)).toBe('stale');
  for (const [code, outcome] of [['apple_transaction_owned', 'owned'], ['billed_on_web', 'web'], ['apple_subscription_held', 'held'],
    ['apple_signature_invalid', 'invalid'], ['apple_environment_refused', 'invalid'], ['apple_unavailable', 'unavailable'], ['rate_limited', 'unavailable']] as const)
    expect(await submitAppleTransaction({ signedTransaction: jws }, answer(409, { error: { code } }) as never)).toBe(outcome);
  expect(state.resets).toBe(1);
  state.enabled = false;
  expect(await submitAppleTransaction({ signedTransaction: jws }, ok as never)).toBe('unavailable');
});

it('accepts only a compact signed transaction and optional renewal info from the app', () => {
  const jws = 'aGVhZA.Ym9keQ.c2ln';
  expect(parseAppleSubmission({ signedTransaction: jws })).toEqual({ signedTransaction: jws });
  expect(parseAppleSubmission({ signedTransaction: jws, signedRenewalInfo: jws })).toEqual({ signedTransaction: jws, signedRenewalInfo: jws });
  for (const value of [null, [], {}, { signedTransaction: 'a.b' }, { signedTransaction: jws, productId: 'x' }, { signedTransaction: jws, signedRenewalInfo: 7 },
    { signedTransaction: 'x'.repeat(40000) + '.a.b' }, { signedTransaction: 'a b.c.d' }])
    expect(parseAppleSubmission(value)).toBeNull();
});
