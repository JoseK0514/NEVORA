import { afterEach, beforeEach, expect, it, rs } from '@rstest/core';
import { GET, POST } from './route';
import { runScheduledPayroll } from '@/lib/payroll/worker';

const service = rs.hoisted(() => ({ commands: rs.fn(), reads: rs.fn(), canReview: true }));
rs.mock('@/lib/auth/session', () => ({
  getSession: async () => ({id: 'owner'}),
  requireSessionMutationProof: async () => ({employee: {id: 'owner', role: 'OWNER'}}),
}));
rs.mock('@/lib/workspace-presentation/current.server', () => ({moduleEnabled: async () => true}));
rs.mock('@/lib/payroll/service', () => ({
  command: service.commands, runs: service.reads,
  readPayrollCapabilities: async () => ({canReview: service.canReview}),
}));
const savedMode = process.env.NEVORA_PAYROLL_CALCULATION_MODE;
const savedFeature = process.env.NEVORA_PAYROLL_ENABLED;
beforeEach(() => {
  process.env.NEVORA_PAYROLL_ENABLED = 'true';
  process.env.NEVORA_PAYROLL_CALCULATION_MODE = 'external';
  service.canReview = true;
  service.commands.mockReset().mockResolvedValue({ state: 'APPLIED' });
  service.reads.mockReset().mockResolvedValue({ runs: [] });
});
afterEach(() => {
  if (savedMode === undefined) delete process.env.NEVORA_PAYROLL_CALCULATION_MODE;
  else process.env.NEVORA_PAYROLL_CALCULATION_MODE = savedMode;
  if (savedFeature === undefined) delete process.env.NEVORA_PAYROLL_ENABLED;
  else process.env.NEVORA_PAYROLL_ENABLED = savedFeature;
});
const origin = 'https://fixture.example';
const request = (action: string) => new Request(origin + '/api/payroll/runs', {
  method: 'POST', headers: {'Content-Type':'application/json', 'x-nevora-payroll':'1', origin},
  body: JSON.stringify({action}),
});
it.each(['PREPARE','IMPORT','APPROVE','PUBLISH','PAYMENT_EXPORT','RETRY_JOB'])('blocks the old %s command in a statement-sharing account', async action => {
  const response = await POST(request(action));
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({error:'PAY_STATEMENTS_ONLY'});
  expect(service.commands).not.toHaveBeenCalled();
});
it('maintains role denial while keeping authorized history readable', async () => {
  service.canReview = false;
  expect((await POST(request('PREPARE'))).status).toBe(403);
  const read = await GET(new Request(origin + '/api/payroll/runs', {headers:{'x-nevora-payroll':'1'}}));
  expect(read.status).toBe(200);
  expect(service.reads).toHaveBeenCalledOnce();
});
it('does not claim or change queued legacy jobs in a statement-sharing account', async () => {
  const executor = {query: rs.fn(), transaction: rs.fn()};
  expect(await runScheduledPayroll(executor)).toEqual({processed:false});
  expect(executor.query).not.toHaveBeenCalled();
  expect(executor.transaction).not.toHaveBeenCalled();
});
