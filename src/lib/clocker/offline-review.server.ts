import 'server-only';

import { assertOperationalAccess, operationalScopeStatements } from '../company-access/operational-scope.server';
import { neonNotificationExecutor } from '../data/sql-executor';
import { workspaceReadGuard } from '../data/workspaces';
import type { SqlExecutor } from '../notifications/types';
import type { SessionMutationProof } from '../shift-changes/types';

export async function readOfflineClockerReview(proof: SessionMutationProof, executor: SqlExecutor = neonNotificationExecutor()) {
  if (proof.employee.role !== 'OWNER') return { state: 'denied' } as const;
  const access = await assertOperationalAccess(proof, { kind: 'COMPANY' }, executor);
  const { workspace } = access;
  const authority = operationalScopeStatements(proof, workspace, { kind: 'COMPANY' }, access.authority);
  const guards = [...workspaceReadGuard(workspace), ...authority];
  const rows = await executor.transaction([...guards, {
    text: `SELECT p.command_id AS "commandId",p.employee_id AS "employeeId",trim(concat_ws(' ',e.first_name,e.last_name)) AS "employeeName",
      p.location_id AS "locationId",l.name AS "locationName",d.name AS "deviceName",p.action,
      p.tablet_recorded_at::text AS "tabletRecordedAt",p.received_at::text AS "receivedAt",p.review_reason AS reason
      FROM clocker_offline_punches p JOIN employees e ON e.id=p.employee_id JOIN locations l ON l.id=p.location_id
      JOIN clocker_devices d ON d.id=p.device_id
      WHERE p.workspace_id=$1 AND p.outcome='review_required'
      ORDER BY p.received_at DESC,p.command_id,p.device_id LIMIT 101`,
    values: [workspace.id],
  }, ...authority]);
  const entries = rows[guards.length];
  return { state: 'ready', items: entries.slice(0, 100), more: entries.length > 100, timeZone: workspace.timeZone } as const;
}
