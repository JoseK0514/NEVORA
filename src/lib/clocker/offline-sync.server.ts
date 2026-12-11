import 'server-only';

import { createHash } from 'node:crypto';
import { getWorkspace, workspaceReadGuard } from '../data/workspaces';
import type { SqlExecutor, SqlStatement } from '../notifications/types';
import { readActivePresentation } from '../workspace-presentation/service';
import { commerceDeadlineGuard, readClockerCommercePolicy } from './commerce-policy.server';
import { clockerDeviceWriteGuards, type ClockerDeviceWriteProof } from './devices.server';
import { clockerLocationEligible } from './location-access.server';
import { offlineTiming, type OfflinePunchCommand } from './offline-contract';
import type { OfflineGrant } from './offline-grant.server';
import { assertPin, pinKeyGuard } from './pin-authority.server';
import { prepareScheduleTransaction } from './schedule-source.server';

function subjectGuards(device: ClockerDeviceWriteProof, grant: OfflineGrant, key: Buffer): SqlStatement[] {
  return [
    { text: 'SELECT employee_id FROM employee_location_eligibility WHERE employee_id=$1 AND location_id=$2 FOR SHARE',
      values: [grant.employeeId, device.locationId] },
    { text: 'SELECT employee_id FROM employee_clocker_pins WHERE employee_id=$1 FOR SHARE', values: [grant.employeeId] },
    ...clockerDeviceWriteGuards(device),
    pinKeyGuard(device.workspaceId, key),
    assertPin(`EXISTS(SELECT 1 FROM employees e JOIN employee_clocker_pins p ON p.employee_id=e.id
      WHERE e.id=$1 AND e.active AND e.updated_at::text=$2 AND p.version=$3 AND p.workspace_id=$4
      AND (${clockerLocationEligible(5)}))`, [grant.employeeId, grant.employeeUpdatedAt,
      grant.pinVersion, device.workspaceId, device.locationId], 'IDENTITY_INVALID'),
  ];
}

export async function syncOfflinePunch(device: ClockerDeviceWriteProof, grant: OfflineGrant,
  command: OfflinePunchCommand, key: Buffer, executor: SqlExecutor): Promise<Record<string, unknown>> {
  const timing = offlineTiming(command, grant.issuedAt, grant.expiresAt, Date.now());
  if (timing.state === 'expired') return { state: 'capture_expired' };
  const workspace = await getWorkspace(executor);
  if (device.workspaceId !== workspace.id) return { state: 'identity_required' };

  const policy = await readClockerCommercePolicy();
  const breakDisabled = command.action === 'START_BREAK' && !(await readActivePresentation(workspace.id, executor)).modules.breaks;
  const review = timing.state === 'review_required' ? timing.reason :
    breakDisabled || policy.mode !== 'operational' ? 'state_conflict' : null;
  const capture = review === null && command.action === 'CLOCK_IN'
    ? await prepareScheduleTransaction({ employeeId: grant.employeeId, device }, command.commandId, workspace,
      executor, new Date(command.tabletRecordedAt))
    : null;
  const identity = subjectGuards(device, grant, key);
  const guards = [
    ...workspaceReadGuard(workspace),
    ...(capture?.locks ?? []),
    { text: 'SELECT id FROM employees WHERE id=$1 FOR UPDATE', values: [grant.employeeId] },
    ...identity,
    ...commerceDeadlineGuard(policy),
  ];
  const requestHash = createHash('sha256').update(JSON.stringify(['offline-clocker-punch-v1', grant.id, command])).digest('hex');
  const before = capture?.before ?? [];
  const rows = await executor.transaction([
    ...guards, ...before,
    { text: 'SELECT clocker_sync_offline_punch($1,$2,$3,$4,$5,$6::uuid,$7::uuid,$8,$9::jsonb,$10::uuid,$11::timestamptz,$12,$13) AS result',
      values: [workspace.id, device.deviceId, device.locationId, grant.employeeId, device.credentialVersion,
        grant.id, command.commandId, command.action,
        JSON.stringify({ ...command.expected, ...(command.breakType ? { breakType: command.breakType } : {}) }),
        command.previousCommandId, command.tabletRecordedAt, review, requestHash] },
    ...identity, ...commerceDeadlineGuard(policy), ...(capture?.cleanup ?? []),
  ]);
  const row = rows[guards.length + before.length]?.[0] as { result?: Record<string, unknown> } | undefined;
  if (!row?.result) throw Error('Missing offline Clocker receipt');
  return row.result;
}
