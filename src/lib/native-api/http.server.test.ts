import {beforeEach, expect, it, rs} from '@rstest/core';

const auth = rs.hoisted(() => ({bearer: rs.fn()}));
rs.mock('@/lib/auth/session', () => ({readSessionForBearer: auth.bearer}));
const routing = rs.hoisted(() => ({binding: rs.fn(), open: rs.fn()}));
rs.mock('@/lib/workspace-routing/context.server', () => ({currentWorkspaceBinding: routing.binding}));
rs.mock('@/lib/workspace-routing/token-envelope.server', () => ({privateWorkspaceToken: routing.open}));
import {nativeBoundary, withNativeAccount, withNativeEmployee, withNativeOwner} from './http.server';

const token = 'A'.repeat(43);
const proof = (role: string) => ({sessionTokenHash: 'a'.repeat(64), employee: {id: 'E1', firstName: 'Ana', lastName: 'Rivera', role, primaryLocationId: 'loc-1'}});
const req = (headers: Record<string, string> = {}, path = '/api/mobile/v1/employee/me', method = 'GET') =>
  new Request('https://nevora.example' + path, {method, headers});
const ok = rs.fn(async () => Response.json({fine: true}));
const env = {...process.env};
beforeEach(() => { auth.bearer.mockReset(); ok.mockClear(); routing.binding.mockReset(); routing.open.mockReset(); routing.open.mockImplementation(async (_purpose: string, value: string) => value); process.env = {...env, NEXT_PUBLIC_NEVORA_RELEASE_PROFILE: 'first'}; delete process.env.NEVORA_WORKSPACE_MODE; });

it('refuses browser credentials and browser-originated requests before reading any session', async () => {
  for (const headers of <Record<string, string>[]>[{cookie: 'fuel_session=x', authorization: `Bearer ${token}`}, {'sec-fetch-site': 'same-origin', authorization: `Bearer ${token}`}, {'sec-fetch-site': 'cross-site'}]) {
    const response = await withNativeEmployee(req(headers), false, ok);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({apiVersion: 1, state: 'denied'});
  }
  expect(auth.bearer).not.toHaveBeenCalled();
});

it('refuses query strings, non-JSON writes and an unknown hosting mode', async () => {
  expect(nativeBoundary(req({}, '/api/mobile/v1/employee/me?x=1'), false)?.status).toBe(400);
  expect(nativeBoundary(req({'content-type': 'text/plain'}, '/x', 'POST'), true)?.status).toBe(415);
  expect(nativeBoundary(req({'content-type': 'application/json'}, '/x', 'POST'), true)).toBeNull();
  process.env.NEVORA_WORKSPACE_MODE = 'isolated';
  expect(nativeBoundary(req(), false)).toBeNull();
  process.env.NEVORA_WORKSPACE_MODE = 'shared';
  expect(nativeBoundary(req(), false)?.status).toBe(503);
});

it('in isolated hosting, opens the sealed token for this host\'s company and refuses other hosts', async () => {
  process.env.NEVORA_WORKSPACE_MODE = 'isolated';
  const sealed = 'nw1_v1.' + 'n'.repeat(16) + '.' + 'c'.repeat(80) + '.' + 't'.repeat(22);
  routing.binding.mockRejectedValueOnce(new Error('Workspace is unavailable'));
  const elsewhere = await withNativeEmployee(req({authorization: `Bearer ${sealed}`}), false, ok);
  expect([elsewhere.status, (await elsewhere.json()).state]).toEqual([404, 'not_found']);
  expect(routing.open).not.toHaveBeenCalled();

  routing.binding.mockResolvedValue({});
  routing.open.mockResolvedValueOnce(null);
  const otherCompany = await withNativeEmployee(req({authorization: `Bearer ${sealed}`}), false, ok);
  expect([otherCompany.status, (await otherCompany.json()).state]).toEqual([401, 'session_ended']);
  expect(auth.bearer).not.toHaveBeenCalled();

  routing.open.mockResolvedValueOnce(token);
  auth.bearer.mockResolvedValue(proof('EMPLOYEE'));
  expect((await withNativeEmployee(req({authorization: `Bearer ${sealed}`}), false, ok)).status).toBe(200);
  expect(routing.open).toHaveBeenLastCalledWith('SESSION', sealed);
  expect(auth.bearer).toHaveBeenCalledWith(token);
});

it('separates a missing bearer from an ended session', async () => {
  const missing = await withNativeEmployee(req(), false, ok);
  expect([missing.status, (await missing.json()).state]).toEqual([401, 'signed_out']);
  const malformed = await withNativeEmployee(req({authorization: 'Bearer short'}), false, ok);
  expect([malformed.status, (await malformed.json()).state]).toEqual([401, 'signed_out']);
  auth.bearer.mockResolvedValue(null);
  const ended = await withNativeEmployee(req({authorization: `Bearer ${token}`}), false, ok);
  expect([ended.status, (await ended.json()).state]).toEqual([401, 'session_ended']);
  expect(auth.bearer).toHaveBeenCalledWith(token);
  expect(ok).not.toHaveBeenCalled();
});

it('admits only the roles the iPhone app serves, each on its own endpoints', async () => {
  for (const role of ['MANAGER', 'LEAD']) {
    auth.bearer.mockResolvedValue(proof(role));
    const response = await withNativeEmployee(req({authorization: `Bearer ${token}`}), false, ok);
    expect([response.status, (await response.json()).state]).toEqual([403, 'role_unsupported']);
    const owner = await withNativeOwner(req({authorization: `Bearer ${token}`}), false, ok);
    expect([owner.status, (await owner.json()).state]).toEqual([403, 'role_unsupported']);
  }
  auth.bearer.mockResolvedValue(proof('OWNER'));
  const ownerOnEmployee = await withNativeEmployee(req({authorization: `Bearer ${token}`}), false, ok);
  expect([ownerOnEmployee.status, (await ownerOnEmployee.json()).state]).toEqual([403, 'denied']);
  expect(ok).not.toHaveBeenCalled();
  expect((await withNativeOwner(req({authorization: `Bearer ${token}`}), false, ok)).status).toBe(200);
  expect((await withNativeAccount(req({authorization: `Bearer ${token}`}), false, ['EMPLOYEE', 'OWNER'], ok)).status).toBe(200);
  auth.bearer.mockResolvedValue(proof('EMPLOYEE'));
  const employeeOnOwner = await withNativeOwner(req({authorization: `Bearer ${token}`}), false, ok);
  expect([employeeOnOwner.status, (await employeeOnOwner.json()).state]).toEqual([403, 'denied']);
  const response = await withNativeEmployee(req({authorization: `Bearer ${token}`}), false, ok);
  expect(response.status).toBe(200);
  expect(ok).toHaveBeenCalledWith(proof('EMPLOYEE'));
});

it('reports a lost SQL authority as denied and other failures as unavailable, never leaking detail', async () => {
  auth.bearer.mockResolvedValue(proof('EMPLOYEE'));
  const lost = Object.assign(new Error('invalid input syntax for type integer: "management_authorization"'), {code: '22P02'});
  const denied = await withNativeEmployee(req({authorization: `Bearer ${token}`}), false, async () => { throw lost; });
  expect([denied.status, await denied.json()]).toEqual([403, {apiVersion: 1, state: 'denied'}]);
  const broken = await withNativeEmployee(req({authorization: `Bearer ${token}`}), false, async () => { throw new Error('db host 10.0.0.1 down'); });
  expect([broken.status, await broken.json()]).toEqual([503, {apiVersion: 1, state: 'unavailable'}]);
  expect(broken.headers.get('cache-control')).toBe('no-store, private');
});
