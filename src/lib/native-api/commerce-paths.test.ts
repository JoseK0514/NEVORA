import {afterEach, expect, it} from '@rstest/core';
import {nativeCommerceDenial, nativeCommerceExempt, nativePublicRequest, projectNativeAccess} from './commerce-paths';
import {commerceGate, resetCommerceAccessCache} from '../commerce/access';

const env = {...process.env};
afterEach(() => { process.env = {...env}; resetCommerceAccessCache(); });

it('keeps sign-in, policies, signup, deletion, profile, hours and billing open for a paused workspace', () => {
  for (const [method, path] of [
    ['POST', 'auth/sign-in'], ['POST', 'auth/sign-out'], ['POST', 'auth/recovery'], ['POST', 'auth/reset'],
    ['GET', 'legal/privacy'], ['POST', 'workspaces/resolve'], ['POST', 'account/deletion/check'],
    ['GET', 'session'], ['GET', 'employee/me'], ['GET', 'owner/me'], ['GET', 'account/deletion'], ['POST', 'account/deletion'],
    ['POST', 'account/workspace-closure'], ['POST', 'account/contact'], ['POST', 'account/password'],
    ['GET', 'employee/hours'], ['GET', 'employee/hours/weeks/2026-11-30'], ['GET', 'owner/billing'], ['POST', 'owner/billing/apple'],
  ]) expect(nativeCommerceExempt('/api/mobile/v1/' + path, method)).toBe(true);
});

it('pauses everyday work, and never opens a route by method or prefix alone', () => {
  for (const [method, path] of [
    ['GET', 'employee/home'], ['GET', 'employee/schedule/current'], ['POST', 'employee/time-off'], ['POST', 'employee/shift-changes'],
    ['GET', 'owner/requests'], ['POST', 'owner/requests'], ['GET', 'owner/today'], ['POST', 'employee/hours/corrections'],
    ['GET', 'employee/hours/corrections'], ['POST', 'employee/hours'], ['GET', 'auth/sign-in'], ['GET', 'legal/privacy/extra'],
  ]) expect(nativeCommerceExempt('/api/mobile/v1/' + path, method)).toBe(false);
  expect(nativePublicRequest('/api/mobile/v1/employee/me', 'GET')).toBe(false);
  expect(nativeCommerceExempt('/api/mobile/v2/employee/me', 'GET')).toBe(false);
});

it('answers a paused workspace with the native shape, the reason and the trial end, and nothing else', async () => {
  const response = nativeCommerceDenial('subscription_required', {operational: false, state: 'restricted', reason: 'trial_ended', trialEndsAt: '2026-12-31T04:00:00.000Z', secret: 'x'} as never);
  expect(response.status).toBe(402);
  expect(response.headers.get('cache-control')).toBe('no-store, private');
  expect(await response.json()).toEqual({apiVersion: 1, state: 'workspace_paused', access: {state: 'paused', reason: 'trial_ended', trialEndsAt: '2026-12-31T04:00:00.000Z'}});
  const unknown = nativeCommerceDenial('billing_status_unavailable');
  expect([unknown.status, await unknown.json()]).toEqual([503, {apiVersion: 1, state: 'billing_unavailable'}]);
});

it('projects only named access fields', () => {
  expect(projectNativeAccess(null)).toEqual({state: 'unknown'});
  expect(projectNativeAccess({operational: true, state: 'trial', trialEndsAt: '2026-12-31T04:00:00Z'})).toEqual({state: 'trial', trialEndsAt: '2026-12-31T04:00:00.000Z'});
  expect(projectNativeAccess({operational: true, state: 'paid', trialEndsAt: 7})).toEqual({state: 'paid', trialEndsAt: null});
  expect(projectNativeAccess({operational: false, state: 'restricted', reason: 'setup_pending'})).toEqual({state: 'paused', reason: 'setup_required', trialEndsAt: null});
  expect(projectNativeAccess({operational: false, state: 'restricted', reason: '<script>'})).toEqual({state: 'paused', reason: 'other', trialEndsAt: null});
});

it('lets the gate admit native recovery routes without a billing lookup and refuse the rest in the native shape', async () => {
  process.env.NEVORA_COMMERCE_ENABLED = 'true';
  process.env.NEVORA_COMMERCE_API_ORIGIN = 'https://commerce.example';
  process.env.NEVORA_COMMERCE_INSTALLATION_ID = 'inst';
  process.env.NEVORA_COMMERCE_INSTANCE_SECRET = 'S'.repeat(43);
  let lookups = 0;
  const restricted = (async () => { lookups++; return Response.json({operational: false, state: 'restricted', reason: 'trial_ended', trialEndsAt: '2026-12-01T00:00:00.000Z', validUntil: Date.now() + 30000}); }) as typeof fetch;
  expect(await commerceGate('/api/mobile/v1/account/deletion', 'POST', restricted)).toBeNull();
  expect(lookups).toBe(0);
  const paused = await commerceGate('/api/mobile/v1/employee/home', 'GET', restricted);
  expect(paused?.status).toBe(402);
  expect(await paused!.json()).toMatchObject({apiVersion: 1, state: 'workspace_paused', access: {state: 'paused', reason: 'trial_ended'}});
  resetCommerceAccessCache();
  const down = await commerceGate('/api/mobile/v1/owner/today', 'GET', (async () => { throw Error('down'); }) as typeof fetch);
  expect([down?.status, await down!.json()]).toEqual([503, {apiVersion: 1, state: 'billing_unavailable'}]);
});
