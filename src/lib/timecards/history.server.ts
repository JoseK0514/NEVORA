import 'server-only';
import type {SessionMutationProof} from '../shift-changes/types';
import type {SqlExecutor} from '../notifications/types';
import {neonNotificationExecutor} from '../data/sql-executor';
import {getWorkspace,workspaceReadGuard} from '../data/workspaces';
import {assertManagementProof,managementSessionStatements} from '../data/management-session';
import {assertOperationalAccess,operationalScopeStatements} from '../company-access/operational-scope.server';
import {parseTimecardHistoryRequest,parseTimecardHistoryPage,TIMECARD_HISTORY_PAGE_SIZE} from './read-model';

/** The anchor pins an immutable revision chain; new revisions never shift an older page. */
export async function readTimecardHistory(proof:SessionMutationProof,input:unknown,executor:SqlExecutor=neonNotificationExecutor()) {
  const request=parseTimecardHistoryRequest(input);
  assertManagementProof(proof,proof.employee.id);
  const management=['OWNER','MANAGER'].includes(proof.employee.role);
  if(!management && request.employeeId!==proof.employee.id)throw Error('History access denied');
  const workspace=await getWorkspace(executor);
  const access=management?await assertOperationalAccess(proof,{kind:'COMPANY'},executor):null;
  const roles=management?['OWNER','MANAGER'] as const:['EMPLOYEE','LEAD'] as const;
  const guards=[...workspaceReadGuard(workspace),...managementSessionStatements(proof,proof.employee.id,roles),
    ...(access?operationalScopeStatements(proof,workspace,{kind:'COMPANY'},access.authority):[])];
  const result=await executor.transaction([...guards,{text:`SELECT h.operation_id AS "operationId",h.revision,h.action,
    h.occurred_at::text AS "occurredAt",trim(a.first_name||' '||a.last_name) AS "actorName",h.note,
    h.source_hash AS "sourceHash",h.snapshot,h.own_change AS "ownChange"
    FROM timecard_revisions h JOIN employees a ON a.id=h.actor_employee_id
    WHERE h.workspace_id=$1 AND h.employee_id=$2 AND h.start_date=$3::date AND h.end_date=$4::date
      AND h.revision<$5::bigint AND EXISTS(SELECT 1 FROM timecard_revisions anchor WHERE anchor.workspace_id=h.workspace_id
        AND anchor.employee_id=h.employee_id AND anchor.start_date=h.start_date AND anchor.end_date=h.end_date AND anchor.revision=$6)
    ORDER BY h.revision DESC LIMIT ${TIMECARD_HISTORY_PAGE_SIZE}`,
    values:[workspace.id,request.employeeId,request.startDate,request.endDate,request.beforeRevision,request.revision]},...guards]);
  const history=result[guards.length];
  const last=history.at(-1) as {revision:number}|undefined;
  return parseTimecardHistoryPage({...request,history,nextBeforeRevision:last?.revision===1?null:last?.revision},request);
}
