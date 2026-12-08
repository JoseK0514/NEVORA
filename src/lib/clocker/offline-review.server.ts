import 'server-only';

import { assertOperationalAccess, isOperationalAuthorizationError, operationalScopeStatements } from '../company-access/operational-scope.server';
import { isManagementAuthorizationError } from '../data/management-session';
import { neonNotificationExecutor } from '../data/sql-executor';
import { workspaceReadGuard } from '../data/workspaces';
import type { SqlExecutor } from '../notifications/types';
import type { SessionMutationProof } from '../shift-changes/types';

const instant = (column: string) => `to_char(${column} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const punch = `p.command_id AS "commandId",p.device_id AS "deviceId",p.employee_id AS "employeeId",
 trim(concat_ws(' ',e.first_name,e.last_name)) AS "employeeName",p.location_id AS "locationId",
 l.name AS "locationName",d.name AS "deviceName",p.action,${instant('p.tablet_recorded_at')} AS "tabletRecordedAt",
 ${instant('p.received_at')} AS "receivedAt",p.review_reason AS reason`;
const decision = `r.decision,r.actor_employee_id AS "resolvedBy",${instant('r.resolved_at')} AS "resolvedAt"`;

export type OfflineReviewCommand = { deviceId: string; commandId: string; operationId: string; decision: 'RESOLVED' | 'DISMISSED' };
type Resolution = OfflineReviewCommand & { resolvedBy: string; resolvedAt: string };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const device = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export function parseOfflineReviewCommand(value: unknown): OfflineReviewCommand | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { deviceId, commandId, operationId, decision, ...rest } = value as Record<string, unknown>;
  return typeof deviceId === 'string' && device.test(deviceId) && typeof commandId === 'string' && uuid.test(commandId)
    && typeof operationId === 'string' && uuid.test(operationId) && (decision === 'RESOLVED' || decision === 'DISMISSED')
    && !Object.keys(rest).length ? { deviceId, commandId: commandId.toLowerCase(), operationId: operationId.toLowerCase(), decision } : null;
}

export async function readOfflineClockerReview(proof: SessionMutationProof, executor: SqlExecutor = neonNotificationExecutor()) {
  if (proof.employee.role !== 'OWNER') return { state: 'denied' } as const;
  const { workspace, authority: access } = await assertOperationalAccess(proof, { kind: 'COMPANY' }, executor);
  const authority = operationalScopeStatements(proof, workspace, { kind: 'COMPANY' }, access);
  const guards = [...workspaceReadGuard(workspace), ...authority];
  const rows = await executor.transaction([...guards, {
    text: `SELECT ${punch} FROM clocker_offline_punches p
      JOIN employees e ON e.id=p.employee_id JOIN locations l ON l.id=p.location_id JOIN clocker_devices d ON d.id=p.device_id
      WHERE p.workspace_id=$1 AND p.outcome='review_required' AND NOT EXISTS (
        SELECT 1 FROM clocker_offline_review_resolutions r WHERE r.device_id=p.device_id AND r.command_id=p.command_id)
      ORDER BY p.received_at DESC,p.command_id,p.device_id LIMIT 101`,
    values: [workspace.id],
  }, {
    text: `SELECT ${punch},${decision},trim(concat_ws(' ',owner.first_name,owner.last_name)) AS "resolvedByName"
      FROM clocker_offline_review_resolutions r JOIN clocker_offline_punches p USING(device_id,command_id)
      JOIN employees e ON e.id=p.employee_id JOIN employees owner ON owner.id=r.actor_employee_id
      JOIN locations l ON l.id=p.location_id JOIN clocker_devices d ON d.id=p.device_id
      WHERE r.workspace_id=$1 ORDER BY r.resolved_at DESC,r.command_id,r.device_id LIMIT 101`,
    values: [workspace.id],
  }, ...authority]);
  const items = rows[guards.length], history = rows[guards.length + 1];
  return {
    state: 'ready', items: items.slice(0, 100), more: items.length > 100,
    history: history.slice(0, 100), moreHistory: history.length > 100, timeZone: workspace.timeZone,
  } as const;
}

export async function resolveOfflineClockerReview(proof: SessionMutationProof, input: unknown, executor: SqlExecutor = neonNotificationExecutor()) {
  const command = parseOfflineReviewCommand(input);
  if (!command) return { state: 'invalid' } as const;
  if (proof.employee.role !== 'OWNER') return { state: 'denied' } as const;
  try {
    const { workspace, authority: access } = await assertOperationalAccess(proof, { kind: 'COMPANY' }, executor);
    const authority = operationalScopeStatements(proof, workspace, { kind: 'COMPANY' }, access);
    const actor = proof.employee.id;
    const guards = [...workspaceReadGuard(workspace),
      { text: 'SELECT id FROM employees WHERE id=$1 FOR SHARE', values: [actor] }, ...authority];
    const values = [workspace.id, command.deviceId, command.commandId, command.operationId, actor, command.decision];
    const rows = await executor.transaction([...guards, {
      text: `INSERT INTO clocker_offline_review_resolutions(workspace_id,device_id,command_id,operation_id,actor_employee_id,decision)
        SELECT $1,$2,$3::uuid,$4::uuid,$5,$6 FROM clocker_offline_punches p
        WHERE p.workspace_id=$1 AND p.device_id=$2 AND p.command_id=$3::uuid AND p.outcome='review_required'
        ON CONFLICT DO NOTHING`,
      values,
    }, {
      text: `SELECT r.device_id AS "deviceId",r.command_id AS "commandId",r.operation_id AS "operationId",${decision}
        FROM clocker_offline_review_resolutions r WHERE r.workspace_id=$1
        AND (r.operation_id=$4::uuid OR (r.device_id=$2 AND r.command_id=$3::uuid))`,
      values: values.slice(0, 4),
    }, ...authority]);
    const receipts = rows[guards.length + 1] as Resolution[];
    const receipt = receipts.find(item => item.operationId === command.operationId && item.resolvedBy === actor
      && item.deviceId === command.deviceId && item.commandId === command.commandId && item.decision === command.decision);
    if (receipt) return { state: 'done', receipt } as const;
    return { state: receipts.length ? 'changed' : 'not_found' } as const;
  } catch (error) {
    if (isOperationalAuthorizationError(error) || isManagementAuthorizationError(error) ||
      (error instanceof Error && error.message.includes('clocker_offline_review_denied'))) return { state: 'denied' } as const;
    return { state: 'unknown', operationId: command.operationId } as const;
  }
}

export const offlineReviewHttpStatus = { done: 200, invalid: 400, denied: 403, changed: 409, not_found: 404, unknown: 202 };
