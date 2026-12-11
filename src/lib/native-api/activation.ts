import type { ActivationResult } from '@/lib/auth/invitations/model';

/** POST /auth/activation body: exactly {proof, password}. The proof is the code after `#proof=` in the invitation link. */
export function parseActivation(value: unknown): { proof: string; password: string } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).sort().join(',') !== 'password,proof' || typeof v.proof !== 'string' || typeof v.password !== 'string') return null;
  if (v.proof.length > 4096 || v.password.length > 1024) return null;
  return { proof: v.proof.trim(), password: v.password };
}

/** The claim in the app's vocabulary. The Employee ID is returned only after the password is known to be saved. */
export function activationReply(result: ActivationResult): { status: number; body: Record<string, unknown> } {
  switch (result.state) {
    case 'activated': return { status: 200, body: { state: 'activated', employeeId: result.employeeId } };
    case 'invalid': return { status: 400, body: { state: 'invalid', ...(result.passwordReason ? { passwordReason: result.passwordReason } : {}) } };
    case 'outcome_unknown': return { status: 202, body: { state: 'unknown' } };
    default: return { status: 503, body: { state: 'unavailable' } };
  }
}
