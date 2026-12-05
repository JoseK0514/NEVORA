import { expect, it, rs } from '@rstest/core';
rs.mock('server-only', () => ({}));
rs.mock('@/lib/workspace-routing/config.server', () => ({ workspaceMode: () => 'isolated' }));
import { nativeSignupHandlers, activationTarget } from './signup.server';

const SIGNUP = 'https://signup.example.invalid', COMPANY = 'https://north.portal.example.invalid';
const token = 'S'.repeat(42) + 'A', operationId = '6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f';

type Seen = { url: string; method: string; origin: string | null; cookie: string | null; body: string | null; address: string | null };
function fake(reply: (seen: Seen) => Response, overrides: Record<string, unknown> = {}) {
  const seen: Seen[] = [];
  const handle = async (request: Request) => {
    const s = { url: request.url, method: request.method, origin: request.headers.get('origin'), cookie: request.headers.get('cookie'),
      body: request.method === 'POST' ? await request.text() : null, address: request.headers.get('x-vercel-forwarded-for') };
    seen.push(s);
    return reply(s);
  };
  const config = { enabled: true, signupOrigin: SIGNUP, portalBaseDomain: 'portal.example.invalid', signupSessionTtlMs: 86_400_000, termsVersion: 'terms-1', privacyVersion: 'privacy-1' };
  const handlers = nativeSignupHandlers(() => ({
    config, senderConfigured: true, admission: { mode: 'open' },
    registration: { request: handle, verify: handle }, provisioning: { current: handle, request: handle, read: handle },
    activation: { grant: handle, activate: handle }, ...overrides,
  } as never));
  return { handlers, seen };
}
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers });
const post = (origin: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(origin + '/api/mobile/v1/signup' + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const get = (origin: string, path: string, headers: Record<string, string> = {}) => new Request(origin + '/api/mobile/v1/signup' + path, { headers });

it('reports whether signup is open and the policy versions to accept', async () => {
  const { handlers } = fake(() => json({}));
  const open = handlers.config(get(SIGNUP, ''));
  expect(await open.json()).toEqual({ apiVersion: 1, state: 'open', schemaVersion: 1, signupEnabled: true, locales: ['en', 'es'],
    terms: { version: 'terms-1', url: SIGNUP + '/terms' }, privacy: { version: 'privacy-1', url: SIGNUP + '/privacy' } });
  const closed = fake(() => json({}), { admission: { mode: 'closed' } }).handlers.config(get(SIGNUP, ''));
  expect(await closed.json()).toMatchObject({ state: 'closed', signupEnabled: false });
  const off = nativeSignupHandlers(() => ({ config: { enabled: false } } as never)).config(get(SIGNUP, ''));
  expect([off.status, await off.json()]).toEqual([503, { apiVersion: 1, state: 'unavailable', reasonCode: 'ONBOARDING_DISABLED' }]);
});

it('keeps the native boundary and answers only on the signup origin', async () => {
  const { handlers, seen } = fake(() => json({ state: 'verification_requested' }, 202));
  expect((await handlers.register(post(SIGNUP, '/registration', {}, { cookie: 'nevora_signup=' + token }))).status).toBe(403);
  expect((await handlers.register(post(SIGNUP, '/registration', {}, { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
  expect((await handlers.register(new Request(SIGNUP + '/api/mobile/v1/signup/registration', { method: 'POST', body: '{}' }))).status).toBe(415);
  expect((await handlers.register(post(COMPANY, '/registration', {}))).status).toBe(404);
  expect(seen).toEqual([]);
});

it('passes registration through unchanged, with the edge address and nothing else from the caller', async () => {
  const { handlers, seen } = fake(() => json({ state: 'verification_requested', resendAfterMs: 60000 }, 202));
  const body = { schemaVersion: 1, operationId, email: 'owner@example.invalid', locale: 'en', termsVersion: 'terms-1', privacyVersion: 'privacy-1' };
  const response = await handlers.register(post(SIGNUP, '/registration', body, { 'x-vercel-forwarded-for': '203.0.113.9', 'x-forwarded-for': '198.51.100.1', authorization: 'Bearer x' }));
  expect([response.status, await response.json()]).toEqual([202, { apiVersion: 1, state: 'verification_requested', resendAfterMs: 60000 }]);
  expect(seen).toEqual([{ url: SIGNUP + '/api/onboarding/registrations', method: 'POST', origin: SIGNUP, cookie: null, body: JSON.stringify(body), address: '203.0.113.9' }]);
});

it('returns the signup session in the body after verification, never as a cookie', async () => {
  const snapshot = { schemaVersion: 1, version: '2', registrationState: 'EMAIL_VERIFIED', workspace: null, sections: [], nextStep: 'BUSINESS' };
  const { handlers } = fake(() => json({ schemaVersion: 1, state: 'verified', snapshot }, 200, { 'set-cookie': `nevora_signup=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400; Secure` }));
  const response = await handlers.verify(post(SIGNUP, '/verification', { schemaVersion: 1, operationId, proof: 'p'.repeat(43) }));
  expect(response.headers.get('set-cookie')).toBeNull();
  const body = await response.json();
  expect(body).toMatchObject({ apiVersion: 1, state: 'verified', snapshot, signupToken: token });
  expect(Math.abs(Date.parse(body.signupExpiresAt) - Date.now() - 86_400_000)).toBeLessThan(5000);
  // A verified reply without a readable session is an unknown outcome: the app replays the same operation.
  const lost = await fake(() => json({ schemaVersion: 1, state: 'verified', snapshot })).handlers.verify(post(SIGNUP, '/verification', {}));
  expect([lost.status, await lost.json()]).toEqual([202, { apiVersion: 1, state: 'outcome_unknown' }]);
  const invalid = await fake(() => json({ state: 'invalid' }, 400)).handlers.verify(post(SIGNUP, '/verification', {}));
  expect([invalid.status, await invalid.json()]).toEqual([400, { apiVersion: 1, state: 'invalid' }]);
});

it('hands only a well-formed signup session to the web handler, as its cookie', async () => {
  const { handlers, seen } = fake(() => json({ schemaVersion: 1, state: 'ready', snapshot: {} }));
  expect((await handlers.current(get(SIGNUP, '/current'))).status).toBe(401);
  expect((await handlers.current(get(SIGNUP, '/current', { 'x-nevora-signup': token + '; fuel_session=x' }))).status).toBe(401);
  expect(seen).toEqual([]);
  expect((await handlers.current(get(SIGNUP, '/current', { 'x-nevora-signup': token }))).status).toBe(200);
  expect(seen[0]).toMatchObject({ url: SIGNUP + '/api/onboarding/registrations/current', method: 'GET', cookie: 'nevora_signup=' + token });
  await handlers.createWorkspace(post(SIGNUP, '/workspace', { schemaVersion: 1 }, { 'x-nevora-signup': token }));
  expect(seen[1]).toMatchObject({ url: SIGNUP + '/api/onboarding/workspaces', cookie: 'nevora_signup=' + token });
  expect((await handlers.operation(get(SIGNUP, '/operations/nope', { 'x-nevora-signup': token }), 'nope')).status).toBe(400);
  await handlers.operation(get(SIGNUP, '/operations/' + operationId.toUpperCase(), { 'x-nevora-signup': token }), operationId.toUpperCase());
  expect(seen[2].url).toBe(SIGNUP + '/api/onboarding/operations/' + operationId);
  await handlers.operation(get(SIGNUP, '/operations/current', { 'x-nevora-signup': token }), 'current');
  expect(seen[3].url).toBe(SIGNUP + '/api/onboarding/operations/current');
});

it('turns the activation URL into the company origin and proof, and refuses any other destination', async () => {
  const url = COMPANY + '/onboarding/activate#proof=nw1_v1.AAAA.BBBB.CCCC';
  const ready = await fake(() => json({ state: 'ready', url })).handlers.grant(post(SIGNUP, '/owner-grant', { schemaVersion: 1, operationId }, { 'x-nevora-signup': token }));
  expect(await ready.json()).toEqual({ apiVersion: 1, state: 'ready', origin: COMPANY, proof: 'nw1_v1.AAAA.BBBB.CCCC' });
  const elsewhere = await fake(() => json({ state: 'ready', url: 'https://evil.example/onboarding/activate#proof=x' })).handlers.grant(post(SIGNUP, '/owner-grant', {}, { 'x-nevora-signup': token }));
  expect([elsewhere.status, await elsewhere.json()]).toEqual([503, { apiVersion: 1, state: 'unavailable', reasonCode: 'SOURCE_UNAVAILABLE' }]);
  const pending = await fake(() => json({ state: 'pending', pollAfterMs: 1000 }, 202)).handlers.grant(post(SIGNUP, '/owner-grant', {}, { 'x-nevora-signup': token }));
  expect([pending.status, await pending.json()]).toEqual([202, { apiVersion: 1, state: 'pending', pollAfterMs: 1000 }]);
});

it('activates the Owner only on a company origin, with that origin', async () => {
  const { handlers, seen } = fake(() => json({ state: 'activated', employeeId: 'OWNER-1', nextAction: 'SIGN_IN' }));
  expect((await handlers.activate(post(SIGNUP, '/activation', {}))).status).toBe(404);
  const body = { schemaVersion: 1, operationId, proof: 'x', password: 'Fictional password 123!' };
  const response = await handlers.activate(post(COMPANY, '/activation', body));
  expect(await response.json()).toEqual({ apiVersion: 1, state: 'activated', employeeId: 'OWNER-1', nextAction: 'SIGN_IN' });
  expect(seen).toEqual([{ url: COMPANY + '/api/onboarding/owner-activation', method: 'POST', origin: COMPANY, cookie: null, body: JSON.stringify(body), address: null }]);
});

it('accepts only an HTTPS company activation address under the portal domain', () => {
  const ok = (u: string) => activationTarget(u, 'portal.example.invalid');
  expect(ok('https://north.portal.example.invalid/onboarding/activate#proof=abc.DEF_-1')).toEqual({ origin: 'https://north.portal.example.invalid', proof: 'abc.DEF_-1' });
  for (const bad of ['http://north.portal.example.invalid/onboarding/activate#proof=a', 'https://north.portal.example.invalid:8443/onboarding/activate#proof=a',
    'https://north.portal.example.invalid/onboarding/activate?x=1#proof=a', 'https://north.portal.example.invalid/other#proof=a',
    'https://a.b.portal.example.invalid/onboarding/activate#proof=a', 'https://api.portal.example.invalid/onboarding/activate#proof=a',
    'https://north.portal.example.invalid/onboarding/activate', 'https://north.portal.example.invalid/onboarding/activate#proof=a%20b']) expect(ok(bad)).toBeNull();
});
