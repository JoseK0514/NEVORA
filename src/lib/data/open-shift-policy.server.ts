import 'server-only';
import { getWorkspace } from './workspaces';
import { neonNotificationExecutor } from './sql-executor';
import { mutationTransaction, readTransaction } from './transaction-composition';
import { workforceSessionGuards } from '../workforce/settings.server';
import type { SessionMutationProof } from '../shift-changes/types';

export async function readOpenShiftOwnerConfirmation(proof: SessionMutationProof, executor = neonNotificationExecutor()) {
  const workspace = await getWorkspace(executor);
  const guards = workforceSessionGuards(proof, workspace, true);
  const result = await readTransaction(executor, [...guards, {
    text: 'SELECT owner_confirms_open_shifts AS required FROM workspaces WHERE id=$1',
    values: [workspace.id],
  }, ...guards.slice(-2)]);
  const row = result[guards.length]?.[0] as { required: boolean } | undefined;
  if (!row) throw new Error('Open shift policy unavailable');
  return row.required;
}

export async function saveOpenShiftOwnerConfirmation(proof: SessionMutationProof, required: boolean, executor = neonNotificationExecutor()) {
  if (proof.employee.role !== 'OWNER') throw new Error('An active Owner is required');
  const workspace = await getWorkspace(executor);
  const guards = workforceSessionGuards(proof, workspace, true, true);
  await mutationTransaction(executor, [...guards, {
    text: `UPDATE workspaces SET owner_confirms_open_shifts=$2,
      updated_at=GREATEST(clock_timestamp(),updated_at+interval '1 microsecond')
      WHERE id=$1 AND owner_confirms_open_shifts IS DISTINCT FROM $2`,
    values: [workspace.id, required],
  }, ...guards.slice(-2)]);
}
