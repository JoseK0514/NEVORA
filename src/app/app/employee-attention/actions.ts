'use server';
import {revalidatePath} from 'next/cache';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {recordEmployeeAttentionReceipt} from '@/lib/data/employee-attention-receipts.server';
import {validOutcomeReceipt, type OutcomeKind, type OutcomeReadReceipt} from '@/lib/employee-attention/outcome';
import {hoursRequestId} from '@/lib/employee-hours-identifiers';
import {planningId} from '@/lib/employee-planning';

export async function markEmployeeOutcomeRead(kind: OutcomeKind, id: string, receipt: OutcomeReadReceipt): Promise<boolean> {
  if (!(kind === 'TIME_OFF' ? planningId(id) : kind === 'TIME_CORRECTION' && hoursRequestId(id))
      || !validOutcomeReceipt(receipt, kind) || receipt.state !== 'unread') return false;
  const proof = await requireSessionMutationProof();
  if (proof.employee.role !== 'EMPLOYEE' && proof.employee.role !== 'LEAD') return false;
  const result = await recordEmployeeAttentionReceipt(proof, {kind: 'MARK_READ', ref: {kind, id, version: receipt.version},
    operationId: receipt.operationId, authority: receipt.authority});
  if (result.status !== 'committed') return false;
  revalidatePath('/app/notifications');
  return true;
}
