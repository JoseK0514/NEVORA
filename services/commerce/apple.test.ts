import { beforeAll, expect, it } from '@rstest/core';
import { createAppleTestChain, type AppleTestChain } from './apple-fixture';
import { APPLE_ROOT_G3_SHA256, appleAccountToken, applePlanFor, appleProductId, readAppleConfig, readAppleTransaction, verifyAppleJws, type AppleConfig } from './apple';

// Apple subscriptions (docs/native/pricing-and-subscription-contract.md). A generated chain stands in for Apple's;
// production pins Apple Root CA - G3, so the same signature is refused without the test fingerprint.
let chain: AppleTestChain;
beforeAll(() => { chain = createAppleTestChain(); });
const bundleId = 'com.velani.nevora.employee';
const key = Buffer.alloc(32, 7), businessId = '11111111-1111-4111-8111-111111111111';
const token = appleAccountToken(key, businessId);
const config = (): AppleConfig => ({ bundleId, environments: ['Sandbox'], rootFingerprint: chain.rootFingerprint });
const now = Date.now();
const transaction = (overrides: Record<string, unknown> = {}) => ({
  transactionId: '2000000000000002', originalTransactionId: '2000000000000001', bundleId, productId: `${bundleId}.plan.team`,
  type: 'Auto-Renewable Subscription', environment: 'Sandbox', appAccountToken: token,
  purchaseDate: now - 1000, expiresDate: now + 30 * 86_400_000, signedDate: now, ...overrides,
});

it('verifies a chained ES256 signature and returns the payload', () => {
  const payload = verifyAppleJws(chain.sign(transaction()), { rootFingerprint: chain.rootFingerprint });
  expect(payload.productId).toBe(`${bundleId}.plan.team`);
});

it('pins Apple Root CA - G3 unless a test passes its own root', () => {
  expect(APPLE_ROOT_G3_SHA256).toBe('63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79');
  expect(() => verifyAppleJws(chain.sign(transaction()))).toThrow('apple_signature_invalid');
});

it('refuses tampering, other algorithms, broken chains, missing markers and expired certificates', () => {
  const good = chain.sign(transaction());
  const [head, , signature] = good.split('.');
  const forged = Buffer.from(JSON.stringify(transaction({ productId: `${bundleId}.plan.small` }))).toString('base64url');
  const refuse = (jws: unknown, options: { now?: number } = {}) =>
    expect(() => verifyAppleJws(jws, { rootFingerprint: chain.rootFingerprint, ...options })).toThrow('apple_signature_invalid');
  refuse(`${head}.${forged}.${signature}`);
  refuse(chain.sign(transaction(), { alg: 'HS256' }));
  refuse(chain.sign(transaction(), { x5c: [chain.x5c[0], chain.x5c[2], chain.x5c[1]] }));
  refuse(chain.sign(transaction(), { x5c: chain.x5c.slice(0, 2) }));
  refuse(chain.sign(transaction(), { x5c: [chain.leafWithoutMarker, chain.x5c[1], chain.x5c[2]] }));
  refuse(chain.sign(transaction(), { x5c: [chain.x5c[1], chain.x5c[1], chain.x5c[2]] }));
  refuse(good, { now: now + 400 * 86_400_000 });
  for (const value of [undefined, '', 'a.b', 'a.b.c.d', 42, 'x'.repeat(40000), `${head}.${forged}`]) refuse(value);
});

it('accepts only this app, its two plans, an allowed environment and the company\'s own token', () => {
  const read = (overrides: Record<string, unknown>) => readAppleTransaction(transaction(overrides), config(), token);
  expect(read({})).toMatchObject({ plan: 'team', originalTransactionId: '2000000000000001', environment: 'Sandbox', revoked: false });
  expect(read({ revocationDate: now })).toMatchObject({ revoked: true });
  for (const overrides of [{ bundleId: 'com.other.app' }, { productId: `${bundleId}.plan.up30` }, { productId: `${bundleId}.plan.enterprise` },
    { type: 'Consumable' }, { transactionId: 'abc' }, { expiresDate: undefined }, { signedDate: -1 }])
    expect(() => read(overrides)).toThrow('apple_transaction_invalid');
  for (const environment of ['Production', 'Xcode', undefined]) expect(() => read({ environment })).toThrow('apple_environment_refused');
  for (const appAccountToken of [undefined, appleAccountToken(key, '22222222-2222-4222-8222-222222222222')])
    expect(() => read({ appAccountToken })).toThrow('apple_transaction_owned');
  expect(read({ appAccountToken: token.toUpperCase() }).plan).toBe('team');
});

it('derives a stable UUID token per company that does not reveal its id', () => {
  expect(token).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(appleAccountToken(key, businessId)).toBe(token);
  expect(token).not.toContain(businessId.slice(0, 8));
  expect(appleAccountToken(Buffer.alloc(32, 8), businessId)).not.toBe(token);
});

it('names one product per plan on sale', () => {
  expect((['small', 'team'] as const).map(plan => appleProductId(bundleId, plan))).toEqual([
    `${bundleId}.plan.small`, `${bundleId}.plan.team`]);
  expect(applePlanFor(bundleId, `${bundleId}.plan.team`)).toBe('team');
  expect(applePlanFor(bundleId, `${bundleId}.plan.up30`)).toBeNull();
  expect(applePlanFor(bundleId, `other.plan.small`)).toBeNull();
  expect(readAppleConfig({}, 'development')).toBeUndefined();
});
