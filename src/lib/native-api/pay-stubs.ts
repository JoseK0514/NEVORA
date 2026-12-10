import type { IssuedStatement } from '@/lib/payroll/issued-statements';
import { isoInstant } from './projections';

/**
 * My pay for the Employee's iPhone (Dec 10, 2026): the pay stub PDFs the Owner uploaded on the web
 * (issued_pay_statements), listed for the signed-in Employee and returned one at a time. NEVORA doesn't run payroll or
 * calculate pay: a stub is the payroll provider's document, kept byte for byte. The list carries what identifies a
 * stub (period, payday, who issued it) and never an amount. Notifications, widgets and the Lock Screen get none of it.
 */

export type PayStub = {
  id: string; issuer: string | null; reference: string | null;
  startDate: string; endDate: string; payday: string; issuedAt: string; sha256: string;
};

/** Only the person's own stubs, newest payday first. The web's download path stays out: the phone has its own route. */
export function projectPayStubs(statements: IssuedStatement[], employeeId: string): PayStub[] {
  return statements
    .filter(s => s.employeeId === employeeId)
    .map(s => ({
      id: s.id, issuer: s.issuer || null, reference: s.reference || null,
      startDate: s.startDate, endDate: s.endDate, payday: s.payday, issuedAt: isoInstant(s.createdAt), sha256: s.sha256,
    }))
    .sort((a, b) => b.payday.localeCompare(a.payday) || b.issuedAt.localeCompare(a.issuedAt) || a.id.localeCompare(b.id));
}

const CURSOR = /^[A-Za-z0-9_-]{1,512}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The older-page cursor as a path segment, or null when it can't be one (the service then checks its contents). */
export function payStubCursor(segment: string): string | null {
  return CURSOR.test(segment) ? segment : null;
}

export function payStubId(segment: string): string | null {
  return ID.test(segment) ? segment.toLowerCase() : null;
}

/** "pay-stub-2035-12-12.pdf": the payday names the file; no person or amount does. */
export function payStubFilename(payday: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(payday) ? `pay-stub-${payday}.pdf` : 'pay-stub.pdf';
}

export type PayStubFailure = { status: number; body: { state: 'invalid' | 'denied' | 'not_found' | 'unsupported' | 'unavailable' } };

/** The web service's errors in the native vocabulary. Payroll or pay stubs turned off read as unsupported, so the
 * app shows "turned off" rather than an error. */
export function payStubFailure(error: unknown): PayStubFailure {
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : '';
  const status = typeof error === 'object' && error && 'status' in error ? Number((error as { status: unknown }).status) : 0;
  if (code === 'PAYROLL_DISABLED' || code === 'MODULE_OFF') return { status: 404, body: { state: 'unsupported' } };
  if (code === 'INVALID_INPUT') return { status: 400, body: { state: 'invalid' } };
  if (code === 'ACCESS_DENIED' || code === 'payroll_authorization') return { status: 403, body: { state: 'denied' } };
  if (code === 'DOCUMENT_UNAVAILABLE' && status === 404) return { status: 404, body: { state: 'not_found' } };
  return { status: 503, body: { state: 'unavailable' } };
}
