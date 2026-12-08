import 'server-only';

import type { SqlExecutor } from '../notifications/types';
import { authenticateClockerDevice } from './devices.server';
import { readClockerJson } from './json-body';
import { parseOfflineInput } from './offline-contract';
import { issueOfflineGrant, readOfflineGrant } from './offline-grant.server';
import { syncOfflinePunch } from './offline-sync.server';
import { readPinKey } from './pin-crypto.server';
import { readClockerIdentity } from './pin-identity.server';
import { pinCookieName } from './pin-transport.server';
import { ClockerPunchError } from './punch-command';
import { clockerCookieNames, clockerOriginFailure, type ClockerCookieStore, type ClockerSecurity } from './setup.server';

type Dependencies = { enabled: boolean; cookies: ClockerCookieStore; executor: SqlExecutor; security: ClockerSecurity; key?: Buffer };

function response(body: object, status = 200) {
  return Response.json(body, { status, headers: {
    'Cache-Control': 'no-store, private', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
  } });
}

export async function handleOfflineClocker(request: Request, locationKey: string, deps: Dependencies): Promise<Response> {
  if (!deps.enabled) return response({ state: 'disabled' }, 503);
  const origin = clockerOriginFailure(request.headers, deps.security);
  if (origin) return response({ state: 'unavailable', code: origin.code }, origin.status);
  if (request.method !== 'POST' || request.headers.get('x-nevora-clocker') !== '1' ||
      request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return response({ state: 'unavailable', code: 'ORIGIN_REJECTED' }, 403);
  }
  if (locationKey.length > 64 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(locationKey)) return response({ state: 'invalid' }, 400);
  const input = parseOfflineInput(await readClockerJson(request, 6144).catch(() => null));
  if (!input) return response({ state: 'invalid' }, 400);
  try {
    const name = clockerCookieNames(deps.security.production).device;
    const credential = deps.cookies.get(name)?.value ?? '';
    const device = await authenticateClockerDevice({ credential, locationKey }, deps.executor);
    if (!device) return response({ state: 'device_required' }, 401);
    const key = deps.key ?? readPinKey();
    if (input.operation === 'grant') {
      const pin = deps.cookies.get(pinCookieName(deps.security.production))?.value ?? '';
      const identity = await readClockerIdentity(device.proof, pin, key, deps.executor);
      if (!identity) return response({ state: 'identity_required' }, 401);
      return response(await issueOfflineGrant(identity.proof, key, deps.executor));
    }
    const grant = readOfflineGrant(input.grant, device.proof, key);
    if (!grant) return response({ state: 'identity_required' }, 401);
    const result = await syncOfflinePunch(device.proof, grant, input.command, key, deps.executor);
    return response(result, result.state === 'capture_expired' ? 422 : result.state === 'identity_required' ? 401 : 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/clocker_pin_IDENTITY_INVALID|clocker_device_denied/.test(message)) return response({ state: 'identity_required' }, 401);
    if (message === 'clocker_offline_PREDECESSOR') return response({ state: 'predecessor_required' }, 409);
    if (message === 'clocker_punch_COMMAND_REUSED') return response({ state: 'conflict' }, 409);
    if (error instanceof ClockerPunchError && error.code === 'AUTH_REQUIRED') return response({ state: 'identity_required' }, 401);
    if (error instanceof ClockerPunchError && error.code === 'SUBSCRIPTION_REQUIRED') return response({ state: 'unavailable', code: error.code }, 402);
    return response({ state: 'unavailable' }, 503);
  }
}
