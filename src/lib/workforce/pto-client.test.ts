import { afterEach, expect, it, rs } from '@rstest/core';
import { readOwnAccount, readOwnPaidTime, type PtoPolicy } from './pto-client';

const account = { employeeId: 'fictional-self', checkedOn:'2026-11-28', balances: [{ code: 'VACATION', label: 'Vacation', enabled: true, balanceMinutes: 1200 }], entries: [], historyTruncated: false };
const policy: PtoPolicy = { id: '11111111-1111-4111-8111-111111111111', code: 'VACATION', label: 'Vacation', revision: 1, enabled: true, fullDayMinutes: 480, earnedMinutesPer100Hours: 0, carryoverCapMinutes: 0 };
const reply = (status: number, data?: unknown) => new Response(JSON.stringify(data ?? { state: 'unavailable' }), { status, headers: { 'Content-Type': 'application/json' } });
afterEach(() => {
  rs.unstubAllGlobals();
});

it('reads only the session-selected account through the existing private request contract', async () => {
  const fetcher = rs.fn().mockResolvedValue(reply(200, { state: 'ready', data: account }));
  rs.stubGlobal('fetch', fetcher);
  const signal = new AbortController().signal;
  expect(await readOwnAccount(signal)).toEqual({ kind: 'ready', account });
  expect(fetcher).toHaveBeenCalledWith('/api/workforce/pto', {
    headers: { 'x-nevora-workforce': '1' }, cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal,
  });
});

it.each([[401, 'signed_out'], [403, 'denied'], [503, 'unavailable']] as const)('keeps HTTP %s distinct as %s even without JSON', async (status, kind) => {
  rs.stubGlobal('fetch', rs.fn().mockResolvedValue(new Response('No JSON', { status })));
  expect(await readOwnAccount()).toEqual({ kind });
});

it('treats transport failure and malformed successful account responses as unavailable', async () => {
  const fetcher = rs.fn().mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(reply(200, {state:'ready',data:{...account,checkedOn:'2026-02-30'}}))
    .mockResolvedValueOnce(reply(200, { state: 'ready', data: { ...account, employeeId: '' } }))
    .mockResolvedValueOnce(reply(200, { state: 'ready', data: { ...account, balances: [{ ...account.balances[0], balanceMinutes: '1200' }] } }));
  rs.stubGlobal('fetch', fetcher);
  for (let n = 0; n < 4; n++) expect(await readOwnAccount()).toEqual({ kind: 'unavailable' });
});

it.each([
  [401, 503, 'signed_out'], [503, 401, 'signed_out'], [200, 403, 'denied'], [403, 200, 'denied'], [200, 503, 'unavailable'],
] as const)('discards all data when policy/account reads return %s/%s', async (policyStatus, accountStatus, kind) => {
  rs.stubGlobal('fetch', rs.fn(async (path: string) => path === '/api/workforce/settings'
    ? reply(policyStatus, { state: 'ready', data: { policies: [policy] } })
    : reply(accountStatus, { state: 'ready', data: account })));
  expect(await readOwnPaidTime()).toEqual({ kind });
});

it('returns current enabled policies and account, then drops both on a later denied read', async () => {
  let denied = false;
  rs.stubGlobal('fetch', rs.fn(async (path: string) => path === '/api/workforce/settings'
    ? reply(200, { state: 'ready', data: { policies: [policy, { ...policy, id: 'disabled', enabled: false }] } })
    : denied ? reply(403) : reply(200, { state: 'ready', data: account })));
  expect(await readOwnPaidTime()).toEqual({ kind: 'ready', policies: [policy], account });
  denied = true;
  expect(await readOwnPaidTime()).toEqual({ kind: 'denied' });
});
