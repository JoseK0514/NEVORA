import {afterEach, beforeEach, expect, it, rs} from '@rstest/core';
import {POST} from '../../app/api/compensation/wages/route';
import {readSessionMutationProof} from '../auth/session';
import {employeeWages} from './wages.server';
import {POST as laborCost} from '../../app/api/compensation/labor-cost/route';
import {draftLaborCost} from './labor-cost.server';
import {moduleEnabled} from '../workspace-presentation/current.server';

rs.mock('../auth/session', () => ({readSessionMutationProof:rs.fn()}));
rs.mock('../workspace-presentation/current.server', () => ({moduleEnabled:rs.fn()}));
rs.mock('./labor-cost.server', () => ({draftLaborCost:rs.fn()}));
rs.mock('./wages.server', () => ({employeeWages:rs.fn()}));
beforeEach(() => { rs.stubEnv('FUEL_PORTAL_ORIGIN','http://localhost:3000'); });
afterEach(() => { rs.resetAllMocks(); rs.unstubAllEnvs(); });
const request = (origin = 'http://localhost:3000') => new Request('http://localhost:3000/api/compensation/wages', {
  method:'POST', headers:{origin,host:'localhost:3000','content-type':'application/json','x-nevora-payroll':'1'},body:'{"action":"READ_WAGES","employeeId":"example"}'
});
it('rejects cross-origin, signed-out and ordinary scheduling reads before fetching any wages', async () => {
  expect((await POST(request('https://another.example'))).status).toBe(403);
  rs.mocked(readSessionMutationProof).mockResolvedValue(null);
  expect((await POST(request())).status).toBe(401);
  rs.mocked(readSessionMutationProof).mockResolvedValue({sessionTokenHash:'a'.repeat(64),
    employee:{id:'m',role:'MANAGER',primaryLocationId:'L',firstName:'Fictional',lastName:'Manager'}});
  const denied = await POST(request());
  expect(denied.status).toBe(403);
  expect(denied.headers.get('cache-control')).toContain('no-store');
  expect(employeeWages).not.toHaveBeenCalled();
});

it('requires company opt-in for both compensation routes, even for an Owner', async () => {
  rs.mocked(readSessionMutationProof).mockResolvedValue({sessionTokenHash:'a'.repeat(64),
    employee:{id:'owner',role:'OWNER',primaryLocationId:'L',firstName:'Fictional',lastName:'Owner'}});
  rs.mocked(moduleEnabled).mockResolvedValue(false);
  for (const route of [POST, laborCost]) {
    const response = await route(request());
    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toContain('no-store');
  }
  expect(employeeWages).not.toHaveBeenCalled();
  expect(draftLaborCost).not.toHaveBeenCalled();
  rs.mocked(moduleEnabled).mockResolvedValue(true);
  rs.mocked(draftLaborCost).mockResolvedValue({} as Awaited<ReturnType<typeof draftLaborCost>>);
  expect((await laborCost(request())).status).toBe(200);
  expect(moduleEnabled).toHaveBeenCalledWith('payStatements');
  expect(draftLaborCost).toHaveBeenCalledTimes(1);
});
