import { describe, expect, it } from '@rstest/core';
import { contactCancelReply, contactReadReply, contactSaveReply, ownerAccountReadReply, ownerEmailCancelReply, ownerEmailReply, ownerPhoneReply, passwordBody, passwordReply } from './profile';
import { parseOwnerEmail, parseOwnerPhone } from '../owner-account';

const contact = { phone: '787-555-0142', email: 'ana@example.invalid', version: '2030-10-07 08:00:00+00', pending: null };
const pending = { ...contact, pending: { email: 'new@example.invalid', expiresAt: '2030-10-08T12:00:00.000Z' } };

describe('native contact replies', () => {
  it('reads the details with the time zone, and says unavailable when the read failed', () => {
    expect(contactReadReply({ contact: pending, timeZone: 'America/Puerto_Rico' })).toEqual({
      status: 200, body: { state: 'ready', contact: pending, timeZone: 'America/Puerto_Rico' },
    });
    expect(contactReadReply(null)).toEqual({ status: 503, body: { state: 'unavailable' } });
  });

  it('maps every save answer to the web route status, and never answers 401', () => {
    expect(contactSaveReply({ state: 'saved', contact })).toEqual({ status: 200, body: { state: 'saved', contact } });
    expect(contactSaveReply({ state: 'saved', contact: pending, sentTo: 'new@example.invalid' }))
      .toEqual({ status: 200, body: { state: 'saved', contact: pending, sentTo: 'new@example.invalid' } });
    expect(contactSaveReply({ state: 'conflict', contact })).toEqual({ status: 409, body: { state: 'conflict', contact } });
    expect(contactSaveReply({ state: 'conflict' })).toEqual({ status: 409, body: { state: 'conflict' } });
    for (const state of ['invalid_phone', 'invalid_email', 'email_taken'] as const) {
      expect(contactSaveReply({ state })).toEqual({ status: 422, body: { state } });
    }
    expect(contactSaveReply({ state: 'email_limited' }).status).toBe(429);
    // The phone saved with them stays saved, so the details come back.
    expect(contactSaveReply({ state: 'email_not_sent', contact })).toEqual({ status: 503, body: { state: 'email_not_sent', contact } });
    expect(contactSaveReply({ state: 'email_unsupported', contact })).toEqual({ status: 422, body: { state: 'email_unsupported', contact } });
    expect(contactSaveReply({ state: 'email_unavailable' }).status).toBe(503);
    expect(contactSaveReply({ state: 'unavailable' }).status).toBe(503);
  });

  it('confirms a cancelled change with the details, or says unavailable', () => {
    expect(contactCancelReply({ state: 'cancelled', contact })).toEqual({ status: 200, body: { state: 'cancelled', contact } });
    expect(contactCancelReply({ state: 'unavailable' })).toEqual({ status: 503, body: { state: 'unavailable' } });
  });
});

describe('native password change', () => {
  it('accepts only the exact body, with bounded strings', () => {
    const body = { currentPassword: 'fictional current', newPassword: 'fictional new phrase', confirmation: 'fictional new phrase' };
    expect(passwordBody(body)).toEqual(body);
    expect(passwordBody({ ...body, extra: true })).toBeNull();
    expect(passwordBody({ currentPassword: 'a', newPassword: 'b' })).toBeNull();
    expect(passwordBody({ ...body, newPassword: 1 })).toBeNull();
    expect(passwordBody({ ...body, currentPassword: 'x'.repeat(4097) })).toBeNull();
    expect(passwordBody([body])).toBeNull();
    expect(passwordBody(null)).toBeNull();
  });

  it('answers a wrong password with 422 so the app keeps the session, and only an ended session with 401', () => {
    expect(passwordReply({ state: 'changed' })).toEqual({ status: 200, body: { state: 'changed' } });
    expect(passwordReply({ state: 'wrong_password' })).toEqual({ status: 422, body: { state: 'wrong_password' } });
    expect(passwordReply({ state: 'same_password' }).status).toBe(422);
    expect(passwordReply({ state: 'mismatch' }).status).toBe(422);
    expect(passwordReply({ state: 'policy', reason: 'breached' })).toEqual({ status: 422, body: { state: 'policy', reason: 'breached' } });
    expect(passwordReply({ state: 'limited' })).toEqual({ status: 429, body: { state: 'limited' } });
    expect(passwordReply({ state: 'invalid' }).status).toBe(400);
    expect(passwordReply({ state: 'session_ended' })).toEqual({ status: 401, body: { state: 'session_ended' } });
    expect(passwordReply({ state: 'unavailable' })).toEqual({ status: 503, body: { state: 'unavailable' } });
  });
});

describe('native Owner account replies (option A)', () => {
  it('reads the phone and sign-in email in the contact shape', () => {
    expect(ownerAccountReadReply({ account: pending, timeZone: 'America/Puerto_Rico' })).toEqual({
      status: 200, body: { state: 'ready', contact: pending, timeZone: 'America/Puerto_Rico' },
    });
    expect(ownerAccountReadReply(null)).toEqual({ status: 503, body: { state: 'unavailable' } });
  });

  it('maps the phone save', () => {
    expect(ownerPhoneReply({ state: 'saved', account: contact })).toEqual({ status: 200, body: { state: 'saved', contact } });
    expect(ownerPhoneReply({ state: 'conflict', account: contact })).toEqual({ status: 409, body: { state: 'conflict', contact } });
    expect(ownerPhoneReply({ state: 'conflict' })).toEqual({ status: 409, body: { state: 'conflict' } });
    expect(ownerPhoneReply({ state: 'invalid_phone' }).status).toBe(422);
    expect(ownerPhoneReply({ state: 'unavailable' }).status).toBe(503);
  });

  it('maps every email answer, says where the link went, and answers 401 only for an ended session', () => {
    expect(ownerEmailReply({ state: 'sent', account: pending, sentTo: 'new@example.invalid' })).toEqual({
      status: 200, body: { state: 'sent', contact: pending, sentTo: 'new@example.invalid' },
    });
    expect(ownerEmailReply({ state: 'email_not_sent', account: contact })).toEqual({ status: 503, body: { state: 'email_not_sent', contact } });
    for (const state of ['wrong_password', 'same_email', 'invalid_email', 'email_taken'] as const) {
      expect(ownerEmailReply({ state })).toEqual({ status: 422, body: { state } });
    }
    expect(ownerEmailReply({ state: 'limited' }).status).toBe(429);
    expect(ownerEmailReply({ state: 'email_limited' }).status).toBe(429);
    expect(ownerEmailReply({ state: 'no_request' }).status).toBe(409);
    expect(ownerEmailReply({ state: 'email_unavailable' }).status).toBe(503);
    expect(ownerEmailReply({ state: 'session_ended' }).status).toBe(401);
    expect(ownerEmailCancelReply({ state: 'cancelled', account: contact })).toEqual({ status: 200, body: { state: 'cancelled', contact } });
    expect(ownerEmailCancelReply({ state: 'unavailable' }).status).toBe(503);
  });

  it('takes exact bodies only', () => {
    expect(parseOwnerPhone({ phone: '‎(787) 555‑0142', version: 'v1' })).toEqual({ phone: '(787) 555-0142', version: 'v1' });
    expect(parseOwnerPhone({ phone: '1', version: 'v1', email: 'x' })).toBeNull();
    expect(parseOwnerEmail({ currentPassword: 'pw', email: ' ana@example.invalid ' })).toEqual({ currentPassword: 'pw', email: 'ana@example.invalid' });
    expect(parseOwnerEmail({ resend: true })).toEqual({ resend: true });
    expect(parseOwnerEmail({ resend: 'yes' })).toBeNull();
    expect(parseOwnerEmail({ email: 'ana@example.invalid' })).toBeNull();
    expect(parseOwnerEmail({ currentPassword: '', email: 'ana@example.invalid' })).toBeNull();
    expect(parseOwnerEmail([])).toBeNull();
  });
});
