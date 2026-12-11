import 'server-only';

import { createHmac, randomUUID } from 'node:crypto';
import { openOnboardingValue, sealOnboardingValue } from '../onboarding/crypto.server';
import type { SqlExecutor } from '../notifications/types';
import type { ClockerDeviceWriteProof } from './devices.server';
import type { ClockerIdentityProof } from './pin-identity.server';
import { ClockerPunchError } from './punch-command';
import { ClockerPunchService } from './punches.server';
import { OFFLINE_CAPTURE_MS } from './offline-contract';
import { readClockerCommercePolicy } from './commerce-policy.server';

export type OfflineGrant = {
  id: string; employeeId: string; employeeUpdatedAt: string; pinVersion: number;
  issuedAt: number; expiresAt: number;
};

function grantScope(device: ClockerDeviceWriteProof) {
  return JSON.stringify(['clocker-offline-grant', device.workspaceId, device.locationId, device.deviceId,
    device.credentialHash, device.credentialVersion]);
}

function grantKey(key: Buffer) {
  return createHmac('sha256', key).update('nevora-clocker-offline-grant-key-v1').digest('base64url');
}

export function recoverySubject(key: Buffer, device: ClockerDeviceWriteProof, employeeId: string) {
  return createHmac('sha256', key).update(JSON.stringify(['nevora-punch-recovery-subject-v1',
    device.workspaceId, device.deviceId, device.credentialHash, device.credentialVersion, employeeId])).digest('hex');
}

/** Create a tablet-specific capture grant only after the current online PIN
 * session and eligibility pass the ordinary Clocker read boundary. */
export async function issueOfflineGrant(proof: ClockerIdentityProof, key: Buffer, executor: SqlExecutor) {
  const policy = await readClockerCommercePolicy();
  if (policy.mode !== 'operational') throw new ClockerPunchError('SUBSCRIPTION_REQUIRED');
  const view = await new ClockerPunchService(key, executor).read(proof);
  if (view.atOtherLocation || !view.allowedActions.length || view.commerceRestriction) {
    throw new ClockerPunchError('CONTEXT_CHANGED');
  }
  const issuedAt = Date.now();
  const expiresAt = Math.min(issuedAt + OFFLINE_CAPTURE_MS, policy.validUntil ?? Infinity);
  if (expiresAt <= issuedAt) throw new ClockerPunchError('UNAVAILABLE');
  const claims: OfflineGrant = { id: randomUUID(), employeeId: proof.employeeId, pinVersion: proof.pinVersion,
    employeeUpdatedAt: proof.employeeUpdatedAt, issuedAt, expiresAt };
  const grant = sealOnboardingValue(JSON.stringify(claims), grantScope(proof.device), grantKey(key));
  return { state: 'ready' as const, grant, subject: recoverySubject(key, proof.device, proof.employeeId),
    serverNow: new Date(issuedAt).toISOString(), expiresAt: new Date(expiresAt).toISOString(),
    snapshot: view.snapshot, allowedActions: view.allowedActions, breakTypes: view.breakTypes };
}

export function readOfflineGrant(value: string, device: ClockerDeviceWriteProof, key: Buffer): OfflineGrant | null {
  const opened = openOnboardingValue(value, grantScope(device), grantKey(key));
  if (!opened) return null;
  // Only this server creates the authenticated payload. The time-of-capture
  // window is checked against the command when it arrives, including late sync.
  const grant = JSON.parse(opened) as OfflineGrant;
  if (!Number.isSafeInteger(grant.expiresAt) || !Number.isSafeInteger(grant.issuedAt) ||
      grant.expiresAt <= grant.issuedAt || grant.expiresAt - grant.issuedAt > OFFLINE_CAPTURE_MS) return null;
  return grant;
}
