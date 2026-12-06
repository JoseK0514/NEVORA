import { afterEach, beforeAll, beforeEach, describe, expect, it } from '@rstest/core';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { CommerceStore, type Business } from './store';
import { dropTestDatabase } from './test-database';
import { createCommerce } from './service';
import { appleAccountToken, type AppleConfig } from './apple';
import { createAppleTestChain, type AppleTestChain } from './apple-fixture';

// Apple subscriptions against a real catalog (docs/native/pricing-and-subscription-contract.md): what a verified
// transaction changes, what it refuses, and how notifications and the web store keep out of each other's way.
const enabled = Boolean(process.env.NEVORA_COMMERCE_TEST_URL);
const bundleId = 'com.velani.nevora.employee', DAY = 86_400_000;
const first = '11111111-1111-4111-8111-111111111111', second = '22222222-2222-4222-8222-222222222222';
describe.skipIf(!enabled)('Apple subscriptions in the commerce catalog', () => {
  let admin: Pool, pool: Pool, store: CommerceStore, name: string, chain: AppleTestChain, now: number;
  const limits: { business: string; limit: number }[] = [];
  beforeAll(() => { chain = createAppleTestChain(); });
  beforeEach(async () => {
    const url = new URL(process.env.NEVORA_COMMERCE_TEST_URL!);
    if (url.hostname !== '127.0.0.1' || url.search || process.env.DATABASE_URL) throw Error('Owned loopback cluster required');
    admin = new Pool({ connectionString: url.href }); name = 'commerce_test_' + randomUUID().replaceAll('-', '');
    await admin.query(`CREATE DATABASE "${name}"`); url.pathname = '/' + name;
    pool = new Pool({ connectionString: url.href, max: 3, statement_timeout: 4000 });
    await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
    store = new CommerceStore(pool, Buffer.alloc(32, 47));
    // The installation's own secret is covered elsewhere; here every internal call is the company it names.
    store.installation = async (id: string) => store.business(id);
    now = Date.now(); limits.length = 0;
    for (const id of [first, second]) {
      await pool.query('INSERT INTO commerce.accounts(id,email,profile,verified_at) VALUES($1,$2,$3,clock_timestamp())', [id, id + '@example.invalid', { email: id + '@example.invalid' }]);
      await pool.query("INSERT INTO commerce.businesses(id,state,employee_count,trial_started_at,trial_ends_at) VALUES($1,'ready',12,$2,$3)", [id, new Date(now - 25 * DAY), new Date(now + 5 * DAY)]);
    }
  });
  afterEach(async () => { await pool?.end(); if (admin) { if (name) await dropTestDatabase(admin, name); await admin.end(); } });

  const config = (): AppleConfig => ({ bundleId, environments: ['Sandbox'], rootFingerprint: chain.rootFingerprint });
  const app = (headcount = 12) => createCommerce({ store, origin: 'https://billing.example.test', allowedOrigins: [], apple: config(),
    headcount: async () => headcount, capacity: async (business: Business, limit: number) => { limits.push({ business: business.id, limit }); } });
  const signed = (business: string, overrides: Record<string, unknown> = {}) => chain.sign({
    transactionId: String(2_000_000_000_000_000 + Math.floor(Math.random() * 1e9)), originalTransactionId: '2000000000000001', bundleId,
    productId: `${bundleId}.plan.up30`, type: 'Auto-Renewable Subscription', environment: 'Sandbox',
    appAccountToken: appleAccountToken(store.key, business), purchaseDate: now, expiresDate: now + 30 * DAY, signedDate: now, ...overrides });
  const internal = (handler: ReturnType<typeof createCommerce>, business: string, path: string, body?: unknown) => handler(new Request(`https://billing.example.test${path}`, {
    method: body === undefined ? 'GET' : 'POST', headers: { authorization: 'Bearer fictional', 'x-nevora-installation': business, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), '127.0.0.1');
  const row = async (id: string) => (await pool.query('SELECT billing_source,apple_original_transaction_id,apple_environment,plan_key,paid_through,subscription_status FROM commerce.businesses WHERE id=$1', [id])).rows[0];

  it('applies the 0006 migration again without changing a catalog that already has it', async () => {
    await pool.query(await readFile(new URL('./migrations/0006_pricing_tiers_apple.sql', import.meta.url), 'utf8'));
    await expect(pool.query("UPDATE commerce.businesses SET plan_key='up100',employee_count=100 WHERE id=$1", [first])).resolves.toBeTruthy();
    await expect(pool.query("UPDATE commerce.businesses SET employee_count=101 WHERE id=$1", [first])).rejects.toThrow();
    await expect(pool.query("UPDATE commerce.businesses SET plan_key='enterprise' WHERE id=$1", [first])).rejects.toThrow();
    await expect(pool.query("UPDATE commerce.businesses SET billing_source='paypal' WHERE id=$1", [first])).rejects.toThrow();
    const ready = await createCommerce({ store, origin: 'https://billing.example.test', allowedOrigins: [] })(new Request('https://billing.example.test/ready'), '127.0.0.1');
    expect(ready.status).toBe(200);
  });

  it('shows the Owner the three plans, the trial and when the in-app purchase opens', async () => {
    const response = await internal(app(), first, '/internal/plans');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.plans).toEqual([
      { key: 'up30', employees: 30, amount: 1700, appleProductId: `${bundleId}.plan.up30` },
      { key: 'up50', employees: 50, amount: 2700, appleProductId: `${bundleId}.plan.up50` },
      { key: 'up100', employees: 100, amount: 4500, appleProductId: `${bundleId}.plan.up100` }]);
    expect(body).toMatchObject({ plan: null, billingSource: null, activeEmployees: 12, employeeLimit: 100 });
    expect(body.apple.accountToken).toBe(appleAccountToken(store.key, first));
    expect(Date.parse(body.apple.subscribeOpensAt)).toBe(Date.parse(body.trialEndsAt) - 7 * DAY);
  });

  it('records a purchase, applies the plan limit, ignores an older copy and refuses another company', async () => {
    const handler = app(), purchase = signed(first);
    const response = await internal(handler, first, '/internal/apple', { signedTransaction: purchase });
    expect(await response.json()).toMatchObject({ state: 'applied', plan: 'up30' });
    expect(await row(first)).toMatchObject({ billing_source: 'apple', apple_original_transaction_id: '2000000000000001', apple_environment: 'Sandbox', plan_key: 'up30', subscription_status: 'active' });
    expect(limits).toEqual([{ business: first, limit: 30 }]);
    // An upgrade in the same group arrives as a newer signature for the same original transaction.
    const upgrade = signed(first, { productId: `${bundleId}.plan.up50`, signedDate: now + 1000 });
    expect(await (await internal(handler, first, '/internal/apple', { signedTransaction: upgrade })).json()).toMatchObject({ state: 'applied', plan: 'up50' });
    expect(await (await internal(handler, first, '/internal/apple', { signedTransaction: purchase })).json()).toMatchObject({ state: 'stale', plan: 'up50' });
    expect((await row(first)).plan_key).toBe('up50');
    // The same Apple subscription can't pay for a second company, even with that company's token.
    const stolen = await internal(handler, second, '/internal/apple', { signedTransaction: signed(second) });
    expect(stolen.status).toBe(409);
    expect((await stolen.json()).error.code).toBe('apple_transaction_owned');
    const access = await internal(handler, first, '/internal/access');
    expect(await access.json()).toMatchObject({ state: 'paid', operational: true, plan: 'up50', employeeLimit: 50, billingSource: 'apple' });
  });

  it('refuses an Apple purchase while the web subscription is live, and web checkout while Apple is', async () => {
    await pool.query("UPDATE commerce.businesses SET stripe_subscription_id='sub_fictional',subscription_status='active',billing_source='stripe',plan_key='up30',paid_through=$2 WHERE id=$1", [first, new Date(now + 10 * DAY)]);
    const refused = await internal(app(), first, '/internal/apple', { signedTransaction: signed(first) });
    expect(refused.status).toBe(409);
    expect((await refused.json()).error.code).toBe('billed_on_web');
    expect((await row(first)).billing_source).toBe('stripe');
    await pool.query("UPDATE commerce.businesses SET subscription_status='canceled',paid_through=$2 WHERE id=$1", [first, new Date(now - DAY)]);
    expect(await (await internal(app(), first, '/internal/apple', { signedTransaction: signed(first) })).json()).toMatchObject({ state: 'applied' });
    const plans = await (await internal(app(), first, '/internal/plans')).json();
    expect(plans).toMatchObject({ billingSource: 'apple', plan: 'up30', apple: { subscribeOpensAt: null } });
  });

  it('ends access on a refund, keeps it during Apple billing grace, and changes nothing for a lapsed stranger', async () => {
    const handler = app();
    await internal(handler, first, '/internal/apple', { signedTransaction: signed(first) });
    const grace = chain.sign({ originalTransactionId: '2000000000000001', environment: 'Sandbox', gracePeriodExpiresDate: now + 6 * DAY, signedDate: now + 2000 });
    const failed = signed(first, { expiresDate: now - 1000, signedDate: now + 2000 });
    expect(await (await internal(handler, first, '/internal/apple', { signedTransaction: failed, signedRenewalInfo: grace })).json()).toMatchObject({ state: 'applied' });
    expect(await row(first)).toMatchObject({ subscription_status: 'past_due' });
    expect(Math.abs(new Date((await row(first)).paid_through).getTime() - (now + 6 * DAY))).toBeLessThan(1000);
    const refund = signed(first, { revocationDate: now + 3000, signedDate: now + 3000 });
    expect(await (await internal(handler, first, '/internal/apple', { signedTransaction: refund })).json()).toMatchObject({ state: 'applied', paidThrough: null });
    expect(await (await internal(handler, first, '/internal/access')).json()).toMatchObject({ state: 'trial' });
    const lapsed = signed(second, { originalTransactionId: '3000000000000001', expiresDate: now - DAY });
    expect(await (await internal(handler, second, '/internal/apple', { signedTransaction: lapsed })).json()).toMatchObject({ state: 'stale' });
    expect((await row(second)).billing_source).toBeNull();
  });

  it('applies verified notifications once, for subscriptions a company already holds', async () => {
    const handler = app();
    await internal(handler, first, '/internal/apple', { signedTransaction: signed(first) });
    const notify = (uuid: string, transaction: string, environment = 'Sandbox') => handler(new Request('https://billing.example.test/v1/apple/notifications', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ signedPayload: chain.sign({ notificationType: 'DID_RENEW', notificationUUID: uuid, data: { bundleId, environment, signedTransactionInfo: transaction } }) }) }), '17.0.0.1');
    const renewal = signed(first, { expiresDate: now + 60 * DAY, signedDate: now + 5000, productId: `${bundleId}.plan.up100` });
    const uuid = randomUUID();
    expect((await notify(uuid, renewal)).status).toBe(200);
    expect((await row(first)).plan_key).toBe('up100');
    await pool.query("UPDATE commerce.businesses SET plan_key='up30' WHERE id=$1", [first]);
    expect((await notify(uuid, renewal)).status).toBe(200);
    expect((await row(first)).plan_key).toBe('up30');
    // Unknown subscriptions and other environments change nothing.
    expect((await notify(randomUUID(), signed(second, { originalTransactionId: '4000000000000001' }))).status).toBe(200);
    expect((await row(second)).billing_source).toBeNull();
    expect((await notify(randomUUID(), renewal, 'Production')).status).toBe(200);
    // A forged notification is refused.
    const forged = await handler(new Request('https://billing.example.test/v1/apple/notifications', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ signedPayload: 'a.b.c' }) }), '17.0.0.1');
    expect(forged.status).toBe(400);
    // The renewal and the unknown subscription are recorded; a notification from an environment not allowed is not.
    expect((await pool.query('SELECT count(*)::int n FROM commerce.apple_notifications')).rows[0].n).toBe(2);
  });
});
