import { guessablePin } from '@/lib/clocker/pin-strength';

/**
 * "Help someone sign in" for the Owner's iPhone (Phase 2 Owner, Dec 7, 2026): the web's own two tools, unchanged.
 * - A one-time reset code (the web's assisted recovery): the Owner confirms how they know it's the person, gets a code
 *   for 15 minutes or less, and hands it over in person as a link or QR. Nothing is emailed or texted.
 * - A Clocker PIN: set or replace it. The PIN goes to the server once; replies never contain it.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ClockerPinCommand = { pin: string; expectedVersion: number; operationId: string };

/** {pin, expectedVersion, operationId}; 'too_easy' when the web would refuse it as guessable (1111, 1234, 4321). */
export function parseClockerPin(body: unknown): ClockerPinCommand | 'too_easy' | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const v = body as Record<string, unknown>;
  if (Object.keys(v).sort().join(',') !== 'expectedVersion,operationId,pin') return null;
  if (typeof v.pin !== 'string' || !/^[0-9]{4}$/.test(v.pin)) return null;
  if (!Number.isSafeInteger(v.expectedVersion) || Number(v.expectedVersion) < 0) return null;
  if (typeof v.operationId !== 'string' || !UUID.test(v.operationId)) return null;
  if (guessablePin(v.pin)) return 'too_easy';
  return { pin: v.pin, expectedVersion: Number(v.expectedVersion), operationId: v.operationId.toLowerCase() };
}

/** {attestation}: how the Owner knows it's the person, 10 to 500 characters, as the web asks. */
export function parseRecoveryRequest(body: unknown): { attestation: string } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const v = body as Record<string, unknown>;
  if (Object.keys(v).join(',') !== 'attestation' || typeof v.attestation !== 'string') return null;
  const attestation = v.attestation.trim();
  if (attestation.length < 10 || attestation.length > 500 || /[\u0000-\u001f\u007f]/.test(attestation)) return null;
  return { attestation };
}
