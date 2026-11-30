import { beforeEach, expect, it, rs } from '@rstest/core';
import { StatementHome } from '@/components/payroll/payroll-runs';
import { PayrollRoute } from './payroll-route';

const state = rs.hoisted(() => ({ native: false, payOn: true, workspaces: rs.fn() }));
rs.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error(path); } }));
rs.mock('@/lib/i18n/page-lang.server', () => ({ readPageLang: async () => 'en' }));
rs.mock('@/lib/auth/session', () => ({ requireSessionMutationProof: async () => ({employee: {id: 'owner', role: 'OWNER'}}) }));
rs.mock('@/lib/payroll/service', () => ({
  payrollFeatureEnabled: () => true,
  readPayrollCapabilities: async () => ({canReview: true, internalCalculatorAvailable: state.native}),
}));
rs.mock('@/lib/workspace-presentation/current.server', () => ({moduleGate: async () => state.payOn ? null : 'off', currentBrand: async () => ({modules:{payStatements: state.payOn}})}));
rs.mock('@/lib/data/workspaces', () => ({ getWorkspace: state.workspaces }));
rs.mock('@/lib/data/employees', () => ({ listEmployees: async () => [] }));
rs.mock('@/lib/payroll/pay-calendar.server', () => ({ currentPayPeriod: async () => null }));
beforeEach(() => { state.native = false; state.payOn = true; state.workspaces.mockReset().mockResolvedValue({ id: 'fictional', name: 'Company', timeZone: 'UTC' }); });

it.each(['prepare', 'import', 'fix', 'review', 'people'] as const)('opens pay statements from the old %s bookmark without a record', async view => {
  await expect(PayrollRoute({view})).rejects.toThrow('/app/payroll');
  expect(state.workspaces).not.toHaveBeenCalled();
});
it('opens the same stored record when an old fix or import bookmark identifies it', async () => {
  for (const view of ['fix', 'import'] as const) {
    await expect(PayrollRoute({view, runId: 'record-123'})).rejects.toThrow('/app/payroll/review?run=record-123&from=history');
  }
});
it('preserves deliberate internal preparation and historical record reads', async () => {
  await expect(PayrollRoute({view: 'review', runId: 'record-123'})).resolves.toBeTruthy();
  state.native = true;
  await expect(PayrollRoute({view: 'prepare'})).resolves.toBeTruthy();
});

it('opens the statement tools without starting a payroll history request', async () => {
  const result = await PayrollRoute({view: 'home'});
  expect(result.type).toBe(StatementHome);
  expect(result.props).toMatchObject({canShare: true, company: 'Company'});
});

it('keeps an existing payroll bookmark closed until the owner opts in', async () => {
  state.payOn = false;
  expect(await PayrollRoute({view:'home'})).toBe('off');
  expect(state.workspaces).not.toHaveBeenCalled();
  state.payOn = true;
  expect((await PayrollRoute({view:'home'})).type).toBe(StatementHome);
});
