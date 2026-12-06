import 'server-only';
import {OperationalAuthorizationError} from '../company-access/operational-scope.server';
import {neonNotificationExecutor} from '../data/sql-executor';
import {readTransaction} from '../data/transaction-composition';
import {getWorkspace} from '../data/workspaces';
import type {SqlExecutor} from '../notifications/types';
import type {SessionMutationProof} from '../shift-changes/types';
import {workforceSessionGuards} from './settings.server';
import {parseAccrualSelector, type AccrualOperation} from './pto-accrual-contract';

/** Historical recovery never recalculates, reposts or drops zero-change receipts. */
export async function readAccrualOperations(
  proof: SessionMutationProof,
  value: unknown,
  executor: SqlExecutor = neonNotificationExecutor(),
) {
  if (proof.employee.role !== 'OWNER') throw new OperationalAuthorizationError();
  const selector = parseAccrualSelector(value);
  if (!selector) return {state: 'invalid' as const};
  const workspace = await getWorkspace(executor);
  const guards = workforceSessionGuards(proof, workspace, true);
  const byId = 'operationId' in selector;
  const result = await readTransaction(executor, [
    ...guards,
    {
      text: `SELECT t.operation_id::text AS "operationId",t.employee_id AS "employeeId",
 trim(e.first_name||' '||e.last_name) AS "employeeName",t.start_date::text AS "startDate",t.end_date::text AS "endDate",t.revision,
 NOT EXISTS(SELECT 1 FROM timecard_revisions n WHERE n.workspace_id=t.workspace_id AND n.employee_id=t.employee_id
 AND n.start_date=t.start_date AND n.end_date=t.end_date AND n.revision>t.revision) AS current,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('policyCode',a.policy_code,'policyId',a.policy_id,'policyLabel',p.label,'policyRevision',p.revision,
 'qualifyingMinutes',a.qualifying_minutes,'awardMinutes',a.award_minutes,'changeMinutes',a.change_minutes,
 'ledgerEntryId',a.ledger_entry_id,'recordedAt',a.recorded_at::text,'evidence',a.statutory_evidence) ORDER BY a.policy_code)
 FROM pto_timecard_accrual_revisions a JOIN pto_policy_revisions p ON p.workspace_id=a.workspace_id AND p.id=a.policy_id WHERE a.workspace_id=t.workspace_id AND a.timecard_operation_id=t.operation_id),'[]'::jsonb) AS receipts
 FROM timecard_revisions t JOIN employees e ON e.id=t.employee_id JOIN locations l ON l.id=e.primary_location_id
 WHERE t.workspace_id=$1 AND l.workspace_id=$1 AND t.action='FINALIZE'
 AND ${byId ? 't.operation_id=$2::uuid' : 't.start_date=$2::date AND t.end_date=$3::date'}
 ORDER BY t.employee_id,t.revision DESC LIMIT 501`,
      values: byId
        ? [workspace.id, selector.operationId]
        : [workspace.id, selector.startDate, selector.endDate],
    },
    ...guards.slice(-2),
  ]);
  const operations = result[guards.length] as AccrualOperation[];
  if (operations.length > 500) return {state: 'source_limit' as const};
  return {state: 'ready' as const, operations};
}
