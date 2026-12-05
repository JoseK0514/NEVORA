import { describe, expect, it } from '@rstest/core';
import { deletionCheckReply, deletionReply, deletionStatus, recoveryBody, resetBody, resetReply } from './account';
import { isoInstant } from './projections';

const open = { reference: 'DEL-ABCDEFGH', status: 'received' as const, confirmedAt: '2026-12-05T05:00:00.000Z' };

describe('native account replies', () => {
  it('accepts only the exact recovery and reset shapes', () => {
    expect(recoveryBody({ employeeId: 'AUDIT-E', email: 'a@b.co' })).toEqual({ employeeId: 'AUDIT-E', email: 'a@b.co' });
    expect(recoveryBody({ employeeId: 'AUDIT-E', email: 'a@b.co', extra: 1 })).toBeNull();
    expect(recoveryBody({ employeeId: 'AUDIT-E', email: 'x'.repeat(255) })).toBeNull();
    expect(resetBody({ proof: 'p', password: 'secret-secret' })).toEqual({ proof: 'p', password: 'secret-secret' });
    expect(resetBody({ proof: 'p' })).toBeNull();
  });

  it('maps reset outcomes, keeping the password reason', () => {
    expect(resetReply({ state: 'reset' })).toEqual({ status: 200, body: { state: 'reset' } });
    expect(resetReply({ state: 'invalid', passwordReason: 'too_short' })).toEqual({ status: 400, body: { state: 'invalid', passwordReason: 'too_short' } });
    expect(resetReply({ state: 'unavailable' }).status).toBe(503);
  });

  it('never answers a wrong password with 401, which would sign the app out', () => {
    expect(deletionReply({ outcome: 'wrong_password' })).toEqual({ status: 422, body: { state: 'wrong_password' } });
    expect(deletionCheckReply({ outcome: 'wrong_password' }).status).toBe(422);
  });

  it('treats received and duplicate as one open request, and a failure as unknown', () => {
    expect(deletionReply({ outcome: 'received', request: open })).toEqual({ status: 200, body: { state: 'received', request: open } });
    expect(deletionReply({ outcome: 'duplicate', request: open }).body.state).toBe('received');
    expect(deletionReply({ outcome: 'failed' })).toEqual({ status: 202, body: { state: 'unknown' } });
    expect(deletionReply({ outcome: 'unavailable', reason: 'LAST_OWNER' })).toEqual({ status: 409, body: { state: 'unavailable', reason: 'LAST_OWNER' } });
    expect(deletionCheckReply({ outcome: 'found', request: open }).body.request).toEqual(open);
    expect(deletionCheckReply({ outcome: 'none' }).status).toBe(404);
    expect(deletionStatus(null, true)).toEqual({ status: 200, body: { state: 'ready', enabled: true, request: null } });
  });

  it('turns PostgreSQL timestamp text into ISO 8601 for the app', () => {
    expect(isoInstant('2026-12-05 05:32:25.222967+00')).toBe('2026-12-05T05:32:25.222Z');
    expect(isoInstant('2026-12-05 01:32:25-04')).toBe('2026-12-05T05:32:25.000Z');
    expect(isoInstant('2026-12-05T05:00:00.000Z')).toBe('2026-12-05T05:00:00.000Z');
    expect(deletionReply({ outcome: 'received', request: { ...open, confirmedAt: '2026-12-05 05:32:25.222967+00' } }).body.request).toEqual({ ...open, confirmedAt: '2026-12-05T05:32:25.222Z' });
  });
});
