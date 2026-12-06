import { randomBytes } from 'node:crypto';

/** Company closure and Owner transfer: shapes, references and the native replies. Pure, so the status mapping is
 * tested on its own. See docs/native/company-closure-contract.md. */
export type ClosureMode = 'now' | 'period_end';
export type ClosureStatus = 'scheduled' | 'closed' | 'cancelled';
export type Closure = { reference: string; status: ClosureStatus; closesAt: string };
export type ClosureCandidate = { id: string; firstName: string; lastName: string; role: string; version: string };

export type RequestResult =
  | { outcome: 'closed'; closure: Closure; deletionReference: string | null }
  | { outcome: 'scheduled'; closure: Closure }
  | { outcome: 'wrong_password' }
  | { outcome: 'refused'; reason: 'other_owners' | 'no_period' | 'already_scheduled' }
  | { outcome: 'billing_unavailable' | 'unavailable' | 'unknown' };
export type CancelResult =
  | { outcome: 'cancelled' }
  | { outcome: 'refused'; reason: 'not_scheduled' | 'too_late' }
  | { outcome: 'billing_unavailable' | 'unavailable' | 'unknown' };

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CLOSURE_REFERENCE = /^CLS-[A-HJ-NP-Z2-9]{8}$/;
/** "CLS-" and 8 characters without 0/O/1/I, like the deletion reference, easy to read out to support. */
export function newClosureReference(bytes: Uint8Array = randomBytes(8)): string {
  return `CLS-${Array.from(bytes.subarray(0, 8), byte => ALPHABET[byte % ALPHABET.length]).join('')}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const exactKeys = (value: unknown, keys: string[]): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === [...keys].sort().join(',');
const password = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 1024;

/** POST body: {operationId, mode, password}. Exact keys and sizes. */
export function parseClosureCommand(value: unknown): { operationId: string; mode: ClosureMode; password: string } | null {
  if (!exactKeys(value, ['operationId', 'mode', 'password'])) return null;
  const { operationId, mode } = value;
  if (typeof operationId !== 'string' || !UUID.test(operationId) || (mode !== 'now' && mode !== 'period_end') || !password(value.password)) return null;
  return { operationId: operationId.toLowerCase(), mode, password: value.password };
}

/** DELETE body: {operationId}. Undoing a scheduled closure keeps the company, so no password is asked. */
export function parseClosureCancel(value: unknown): { operationId: string } | null {
  if (!exactKeys(value, ['operationId']) || typeof value.operationId !== 'string' || !UUID.test(value.operationId)) return null;
  return { operationId: value.operationId.toLowerCase() };
}

/** POST /owner/team/{id}/owner body: {operationId, expectedVersion, password}. */
export function parseOwnerTransfer(value: unknown): { operationId: string; expectedVersion: string; password: string } | null {
  if (!exactKeys(value, ['operationId', 'expectedVersion', 'password'])) return null;
  const { operationId, expectedVersion } = value;
  if (typeof operationId !== 'string' || !UUID.test(operationId) || typeof expectedVersion !== 'string'
    || !expectedVersion || expectedVersion.length > 100 || !password(value.password)) return null;
  return { operationId: operationId.toLowerCase(), expectedVersion, password: value.password };
}

export type NativeReply = { status: number; body: Record<string, unknown> };
const reply = (status: number, body: Record<string, unknown>): NativeReply => ({ status, body });

/** wrong_password is 422, never 401: a 401 means the session ended, and the app would sign out over a typo. */
export function closureReply(result: RequestResult): NativeReply {
  switch (result.outcome) {
    case 'closed': return reply(200, { state: 'closed', closure: result.closure, deletion: result.deletionReference ? { reference: result.deletionReference } : null });
    case 'scheduled': return reply(200, { state: 'scheduled', closure: result.closure });
    case 'wrong_password': return reply(422, { state: 'wrong_password' });
    case 'refused': return reply(409, { state: 'refused', reason: result.reason });
    case 'billing_unavailable': return reply(503, { state: 'billing_unavailable' });
    case 'unavailable': return reply(503, { state: 'unavailable' });
    default: return reply(202, { state: 'unknown' });
  }
}

export function cancelReply(result: CancelResult): NativeReply {
  switch (result.outcome) {
    case 'cancelled': return reply(200, { state: 'cancelled' });
    case 'refused': return reply(409, { state: 'refused', reason: result.reason });
    case 'billing_unavailable': return reply(503, { state: 'billing_unavailable' });
    case 'unavailable': return reply(503, { state: 'unavailable' });
    default: return reply(202, { state: 'unknown' });
  }
}
