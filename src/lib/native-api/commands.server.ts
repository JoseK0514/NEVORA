import 'server-only';
import type { CommandResult } from '@/lib/employee-attention/types';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson } from './http.server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Every native write carries an operationId the app generates once per tap and reuses on retry, so a lost response
 * never runs a command twice: the service's own operation ledger replays the first result.
 */
export async function readCommand<T extends Record<string, unknown>>(request: Request, limit = 4096): Promise<(T & { operationId: string }) | null> {
  const body = await readNativeJson(request, limit);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const operationId = (body as Record<string, unknown>).operationId;
  if (typeof operationId !== 'string' || !UUID.test(operationId)) return null;
  return { ...(body as T), operationId: operationId.toLowerCase() };
}

/**
 * Service command outcomes in the app's vocabulary. Reasons pass through as stable strings so the app can choose
 * copy, but nothing else from the service result (authorities, internal ids) is returned.
 * - done: committed. changed: what the person saw is no longer current; reload and look again.
 * - refused: the rules said no (reason says why). unknown: the result isn't known yet; retry with the same operationId.
 */
export function nativeCommandResult(result: CommandResult): Response {
  switch (result.status) {
    case 'committed': return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'done', id: result.id });
    case 'conflict': return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'changed', reason: result.reason }, 409);
    case 'blocked': return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'refused', reason: result.reason }, 422);
    case 'outcome_unknown': return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'unknown' }, 202);
    default: return nativeFailure('unavailable', 503);
  }
}
