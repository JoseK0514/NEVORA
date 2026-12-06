import {expect, it, rs} from '@rstest/core';
import {managementProof} from '../../test/fixtures/management';
import type {SqlExecutor} from '../notifications/types';
rs.mock('server-only', () => ({}));
rs.mock('../data/workspaces', () => ({
  getWorkspace: async () => ({id: 'workspace'}),
  workspaceReadGuard: () => [],
}));
rs.mock('./settings.server', () => ({
  workforceSessionGuards: () => [{text: 'owner guard', values: []}],
}));
import {readAccrualOperations} from './pto-accrual-read.server';
const operationId = '11111111-1111-4111-8111-111111111111';
const owner = {
  ...managementProof('owner'),
  employee: {...managementProof('owner').employee, role: 'OWNER' as const},
};
it('rejects managers before reading and returns invalid for selectors with injected scope', async () => {
  const executor = {query: rs.fn(), transaction: rs.fn()} as SqlExecutor;
  await expect(
    readAccrualOperations(managementProof('manager'), {operationId}, executor),
  ).rejects.toThrow('operational_authorization');
  expect(await readAccrualOperations(owner, {operationId, employeeId: 'other'}, executor)).toEqual({
    state: 'invalid',
  });
  expect(executor.transaction).not.toHaveBeenCalled();
});
it('uses a read transaction, scoped source and immutable receipt join including zero awards', async () => {
  const read = rs.fn(
    async (_statements: readonly import('../notifications/types').SqlStatement[]) => [
      [],
      [{operationId, receipts: [{awardMinutes: 0, ledgerEntryId: null}]}],
      [],
    ],
  );
  const executor = {query: rs.fn(), transaction: rs.fn(), readTransaction: read} as SqlExecutor;
  expect(await readAccrualOperations(owner, {operationId}, executor)).toMatchObject({
    state: 'ready',
    operations: [{operationId, receipts: [{awardMinutes: 0}]}],
  });
  const statements = read.mock.calls[0][0];
  expect(statements[0].text).toBe('owner guard');
  expect(statements.at(-1)!.text).toBe('owner guard');
  expect(statements[1].values).toEqual(['workspace', operationId]);
  expect(statements[1].text).toContain('pto_timecard_accrual_revisions');
  expect(statements[1].text).toContain('l.workspace_id=$1');
  expect(statements[1].text).not.toContain('INSERT');
  expect(executor.transaction).not.toHaveBeenCalled();
});
it('does not return a silently truncated period list', async () => {
  const executor = {
    query: rs.fn(),
    transaction: rs.fn(async () => [[], Array.from({length: 501}, () => ({})), []]),
  } as SqlExecutor;
  expect(
    await readAccrualOperations(owner, {startDate: '2026-01-01', endDate: '2026-01-31'}, executor),
  ).toEqual({state: 'source_limit'});
});
