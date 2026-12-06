import {afterEach, beforeEach, expect, it, rs} from '@rstest/core';
import {OperationalAuthorizationError} from '@/lib/company-access/operational-scope.server';
const mocks = rs.hoisted(() => ({proof: rs.fn(), read: rs.fn()}));
rs.mock('@/lib/auth/session', () => ({requireSessionMutationProof: mocks.proof}));
rs.mock('@/lib/workforce/pto-accrual-read.server', () => ({readAccrualOperations: mocks.read}));
import {POST} from './route';
const origin = 'https://nevora.example.invalid';
const request = (body: unknown = {}, requestOrigin = origin) =>
  new Request(origin + '/api/workforce/pto-accrual-receipts', {
    method: 'POST',
    headers: {origin: requestOrigin, 'x-nevora-workforce': '1', 'content-type': 'application/json'},
    body: JSON.stringify(body),
  });
beforeEach(() => {
  rs.resetAllMocks();
  rs.stubEnv('NEVORA_WORKSPACE_MODE', 'single_company');
  rs.stubEnv('FUEL_PORTAL_ORIGIN', origin);
  mocks.proof.mockResolvedValue({employee: {role: 'OWNER'}});
});
afterEach(() => {
  rs.unstubAllEnvs();
});
it('rejects cross-origin and signed-out reads before reading private receipts', async () => {
  expect((await POST(request({}, 'https://other.invalid'))).status).toBe(403);
  expect(mocks.read).not.toHaveBeenCalled();
  mocks.proof.mockRejectedValue(Error('session'));
  expect((await POST(request())).status).toBe(401);
  expect(mocks.read).not.toHaveBeenCalled();
});
it('retains authorization, source-limit and transport distinctions without private exception text', async () => {
  mocks.read.mockRejectedValueOnce(new OperationalAuthorizationError());
  expect((await POST(request())).status).toBe(403);
  mocks.read.mockResolvedValueOnce({state: 'source_limit'});
  const limit = await POST(request());
  expect(limit.status).toBe(503);
  expect(await limit.json()).toEqual({state: 'source_limit'});
  mocks.read.mockRejectedValueOnce(Error('PRIVATE SQL'));
  const failed = await POST(request());
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toContain('PRIVATE');
});
it('returns private no-store receipt reads', async () => {
  mocks.read.mockResolvedValue({state: 'ready', operations: []});
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
});
