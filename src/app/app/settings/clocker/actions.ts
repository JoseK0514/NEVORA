"use server";
import {publicWorkspaceToken} from '@/lib/workspace-routing/token-envelope.server';

import { headers } from 'next/headers';
import { requireSessionMutationProof } from '@/lib/auth/session';
import {
  ClockerDeviceError, registerClockerDevice, renameClockerDevice, revokeClockerDevice, rotateClockerDevice, setClockerDeviceSignInMode,
  type ClockerSignInMode,
} from '@/lib/clocker/devices.server';
import { clockerOriginFailure, clockerSecurity } from '../../../../lib/clocker/setup.server';
import { clockerDeviceView, type ClockerOwnerResult } from '../../../../lib/clocker/views';
import { readPageLang } from "@/lib/i18n/page-lang.server";
import { serverMessage } from "@/lib/i18n/server-messages";
import { SETTINGS_ACTIONS_COPY } from "../actions-copy";

function field(form: FormData, name: string): string {
  const values = form.getAll(name);
  if (values.length !== 1 || typeof values[0] !== 'string') throw Error('invalid');
  return values[0];
}

/**
 * Owner/origin-checked device administration with exact per-operation fields.
 * Mutations use expectedVersion; register/rotate exposes the enrollment secret
 * only in the immediate setup result. If a response is uncertain, refresh device
 * state before another mutation rather than blindly replaying registration.
 */
export async function manageClockerDeviceAction(form: FormData): Promise<ClockerOwnerResult> {
  const session = await requireSessionMutationProof();
  const lang = await readPageLang(), t = SETTINGS_ACTIONS_COPY[lang];
  const invalid: ClockerOwnerResult = { ok: false, error: t.deviceInvalid, refresh: false };
  if (session.employee.role !== 'OWNER') {
    return { ok: false, error: t.deviceOwnerOnly, refresh: false };
  }
  const originError = clockerOriginFailure(await headers(), await clockerSecurity());
  // Audit F-09: on the Owner's settings page, "Open Clocker directly on this site" pointed at the wrong screen; the cause is
  // the page's address (setup codes are tied to the workspace's configured address), so say that instead.
  if (originError) return { ok: false, error: originError.code === 'ORIGIN_REJECTED' ? t.deviceWrongAddress : serverMessage(lang, originError.error), refresh: false };
  const proof = { employeeId: session.employee.id, sessionTokenHash: session.sessionTokenHash };
  let operation: string, name = '', locationId = '', deviceId = '', expectedVersion = 0;
  let signInMode: ClockerSignInMode = 'EMPLOYEE_ID';
  try {
    operation = field(form, 'operation');
    if (!['REGISTER', 'RENAME', 'ROTATE', 'REVOKE', 'SET_SIGN_IN_MODE'].includes(operation)) return invalid;
    const allowed = operation === 'REGISTER' ? ['operation', 'name', 'locationId']
      : ['operation', 'deviceId', 'expectedVersion', ...(operation === 'RENAME' ? ['name'] : []), ...(operation === 'SET_SIGN_IN_MODE' ? ['signInMode'] : [])];
    if ([...form.keys()].some(key => !allowed.includes(key))) return invalid;
    if (operation === 'REGISTER' || operation === 'RENAME') name = field(form, 'name');
    if (operation === 'SET_SIGN_IN_MODE') {
      const mode = field(form, 'signInMode');
      if (mode !== 'EMPLOYEE_ID' && mode !== 'NAME_PICKER') return invalid;
      signInMode = mode;
    }
    if (operation === 'REGISTER') locationId = field(form, 'locationId');
    else {
      deviceId = field(form, 'deviceId');
      const version = field(form, 'expectedVersion');
      if (!/^[1-9]\d{0,9}$/.test(version)) return invalid;
      expectedVersion = Number(version);
    }
  } catch { return invalid; }
  try {
    if (operation === 'REGISTER' || operation === 'ROTATE') {
      const result = operation === 'REGISTER'
        ? await registerClockerDevice(proof, { name, locationId })
        : await rotateClockerDevice(proof, { deviceId, expectedVersion });
      const device = clockerDeviceView(result.device);
      if (!device.enrollmentExpiresAt) throw Error('Missing setup expiration');
      return { ok: true, device, setup: { code: await publicWorkspaceToken('CLOCKER_ENROLLMENT',result.enrollmentToken,Date.parse(device.enrollmentExpiresAt)), expiresAt: device.enrollmentExpiresAt } };
    }
    if (operation === 'SET_SIGN_IN_MODE') {
      const device = await setClockerDeviceSignInMode(proof, { deviceId, expectedVersion, signInMode });
      return { ok: true, device: clockerDeviceView(device) };
    }
    const device = operation === 'RENAME'
      ? await renameClockerDevice(proof, { deviceId, expectedVersion, name })
      : await revokeClockerDevice(proof, { deviceId, expectedVersion });
    return { ok: true, device: clockerDeviceView(device) };
  } catch (error) {
    if (error instanceof ClockerDeviceError && error.code !== 'UNAVAILABLE') {
      return { ok: false, error: serverMessage(lang, error.message), refresh: error.code === 'STALE' || error.code === 'OWNER_REQUIRED' };
    }
    // A failed response may follow a committed mutation. Never invite blind replay.
    return { ok: false, error: t.deviceUnconfirmed, refresh: true };
  }
}
