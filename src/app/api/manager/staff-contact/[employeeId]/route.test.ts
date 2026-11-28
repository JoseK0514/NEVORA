import { beforeEach, expect, it, rs } from '@rstest/core';
import { getSession } from '@/lib/auth/session';
import { readOperationalEmployeeProfile } from '@/lib/company-access/operational-read.server';
import { withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { GET } from './route';
rs.mock('@/lib/auth/session', () => ({getSession: rs.fn(), requireSessionMutationProof: rs.fn(async () => ({employee: {id: 'owner', role: 'OWNER'}, sessionTokenHash: 'a'.repeat(64)}))}));
rs.mock('@/lib/company-access/operational-read.server', () => ({readOperationalEmployeeProfile: rs.fn()}));
rs.mock('@/lib/company-access/operational-scope.server', () => ({isOperationalAuthorizationError: rs.fn(() => false), withOperationalCompany: rs.fn(async (_proof, read) => ({state: 'ready', data: await read()}))}));
const request = (headers: Record<string, string> = {'X-Nevora-Staff-Contact': '1'}) => new Request('http://localhost/api/manager/staff-contact/fictional', {headers});
const params = {params: Promise.resolve({employeeId: 'fictional'})};
beforeEach(() => {
  rs.clearAllMocks();
  rs.mocked(getSession).mockResolvedValue({id: 'owner', role: 'OWNER'} as never);
  rs.mocked(readOperationalEmployeeProfile).mockResolvedValue({state: 'ready', data: {profile: {phone: '787-555-0101', email: 'private@example.invalid', birthDate: '2000-01-01'}}} as never);
});
it('returns only the phone after the same protected profile read, with private no-store headers', async () => {
  const response = await GET(request(), params);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({state: 'ready', phone: '787-555-0101'});
  expect(response.headers.get('cache-control')).toBe('no-store, private');
  expect(response.headers.get('vary')).toBe('Cookie');
  expect(readOperationalEmployeeProfile).toHaveBeenCalledWith(expect.objectContaining({employee: {id: 'owner', role: 'OWNER'}}), 'fictional');
});
it('does not read contacts for a location-scoped manager refused by the company boundary', async () => {
  rs.mocked(getSession).mockResolvedValue({id: 'manager', role: 'MANAGER'} as never);
  rs.mocked(withOperationalCompany).mockResolvedValueOnce({state: 'unavailable', reason: 'access_denied'} as never);
  const response = await GET(request(), params);
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({state: 'unavailable'});
  expect(readOperationalEmployeeProfile).not.toHaveBeenCalled();
});
it.each(['EMPLOYEE', 'LEAD'])('refuses %s before a profile read', async role => {
  rs.mocked(getSession).mockResolvedValue({id: 'person', role} as never);
  expect((await GET(request(), params)).status).toBe(403);
  expect(readOperationalEmployeeProfile).not.toHaveBeenCalled();
});
it('refuses an unauthenticated caller', async () => {
  rs.mocked(getSession).mockResolvedValue(null);
  expect((await GET(request(), params)).status).toBe(401);
  expect(readOperationalEmployeeProfile).not.toHaveBeenCalled();
});
it('refuses cross-site and unmarked requests before authentication', async () => {
  expect((await GET(request({}), params)).status).toBe(403);
  expect((await GET(request({'X-Nevora-Staff-Contact': '1', 'Sec-Fetch-Site': 'cross-site'}), params)).status).toBe(403);
  expect(getSession).not.toHaveBeenCalled();
});
it('returns no phone when the protected profile denies another company or target', async () => {
  rs.mocked(readOperationalEmployeeProfile).mockResolvedValueOnce({state: 'unavailable', reason: 'access_denied'} as never);
  const response = await GET(request(), params);
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({state: 'unavailable'});
});
it('distinguishes no saved phone from failed reads', async () => {
  rs.mocked(readOperationalEmployeeProfile).mockResolvedValueOnce({state: 'ready', data: {profile: {phone: ''}}} as never);
  expect(await (await GET(request(), params)).json()).toEqual({state: 'ready', phone: null});
  rs.mocked(readOperationalEmployeeProfile).mockRejectedValueOnce(new Error('private database detail'));
  const failed = await GET(request(), params);
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({state: 'unavailable'});
});
