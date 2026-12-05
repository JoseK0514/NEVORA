import type { CheckResult, DeletionRequest, SubmitResult } from '@/lib/account-deletion/requests.server';

/** Native replies for password recovery and account deletion. Pure, so the status mapping is tested on its own; the
 * routes add apiVersion. */
export type NativeReply = { status: number; body: Record<string, unknown> };

const reply = (status: number, body: Record<string, unknown>): NativeReply => ({ status, body });
/** confirmed_at arrives as PostgreSQL text ("2026-12-05 05:32:25.222967+00"); the app reads ISO 8601. */
export function isoInstant(value: string): string {
  const normalized = value.trim().replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}
const request = (r: DeletionRequest) => ({ reference: r.reference, status: r.status, confirmedAt: isoInstant(r.confirmedAt) });

/** POST {employeeId, email} and POST {proof, password}: exact keys and sizes, like the web routes. */
export function recoveryBody(body: unknown): { employeeId: string; email: string } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).sort().join(',') !== 'email,employeeId') return null;
  const { employeeId, email } = body as Record<string, unknown>;
  return typeof employeeId === 'string' && typeof email === 'string' && employeeId.length <= 200 && email.length <= 254 ? { employeeId, email } : null;
}

export function resetBody(body: unknown): { proof: string; password: string } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).sort().join(',') !== 'password,proof') return null;
  const { proof, password } = body as Record<string, unknown>;
  return typeof proof === 'string' && typeof password === 'string' && proof.length <= 512 && password.length <= 1024 ? { proof, password } : null;
}

export function resetReply(result: { state: 'reset' | 'invalid' | 'unavailable'; passwordReason?: string }): NativeReply {
  if (result.state === 'reset') return reply(200, { state: 'reset' });
  if (result.state === 'invalid') return reply(400, { state: 'invalid', ...(result.passwordReason ? { passwordReason: result.passwordReason } : {}) });
  return reply(503, { state: 'unavailable' });
}

/** received and duplicate both mean an open request exists now. wrong_password is 422, never 401: a 401 means the
 * session ended, and the app would sign out over a typo. */
export function deletionReply(result: SubmitResult): NativeReply {
  switch (result.outcome) {
    case 'received': case 'duplicate': return reply(200, { state: 'received', request: request(result.request) });
    case 'wrong_password': return reply(422, { state: 'wrong_password' });
    case 'unavailable': return reply(409, { state: 'unavailable', ...(result.reason ? { reason: result.reason } : {}) });
    default: return reply(202, { state: 'unknown' });
  }
}

export function deletionCheckReply(result: CheckResult): NativeReply {
  switch (result.outcome) {
    case 'found': return reply(200, { state: 'received', request: request(result.request) });
    case 'none': return reply(404, { state: 'none' });
    case 'wrong_password': return reply(422, { state: 'wrong_password' });
    default: return reply(409, { state: 'unavailable' });
  }
}

export function deletionStatus(open: DeletionRequest | null, enabled: boolean): NativeReply {
  return reply(200, { state: 'ready', enabled, request: open ? request(open) : null });
}
