import {describe,expect,it} from '@rstest/core';
import {normalizePhoneNumber} from './phone';
import {contactEmailConfirmEmail} from './auth/account-email-copy';
import {
  cleanContactEmail,cleanContactPhone,contactPhoneToStore,contactSaveOutcome,internationalEmail,parseEmployeeContact,
  parseEmployeeContactState,validEmployeeContactEmail,
} from './employee-contact';

const contact = {phone: '787-555-0142', email: 'ana@example.com', version: '2026-12-01 10:00:00+00', pending: null};

describe('employee contact input', () => {
  it('cleans a pasted phone: format characters, Unicode spaces and dashes, full-width digits', () => {
    expect(cleanContactPhone('‎(787) 555‑0142‏')).toBe('(787) 555-0142');
    expect(cleanContactPhone('﻿787–555— 0142 ')).toBe('787-555- 0142');
    expect(cleanContactPhone('７８７−555−0142')).toBe('787-555-0142');
    expect(cleanContactPhone('⁠ ')).toBe('');
    for (const pasted of ['‎(787) 555‑0142', '787 555 0142', '+1 787‒555‒0142']) {
      expect(contactPhoneToStore(cleanContactPhone(pasted), normalizePhoneNumber)).toBe('787-555-0142');
    }
  });

  it('stores ten digits, keeps an empty phone empty and refuses anything else', () => {
    expect(contactPhoneToStore('', normalizePhoneNumber)).toBe('');
    for (const bad of ['555-0142', 'call me', '787-555-01422', '787 555 0142 ext 4']) expect(contactPhoneToStore(bad, normalizePhoneNumber)).toBeNull();
  });

  it('cleans an address to its composed form without invisible characters', () => {
    expect(cleanContactEmail(' ​josé@correo.mx‍ ')).toBe('josé@correo.mx');
  });

  it('accepts internationalised addresses and refuses lists, spaces, markup and broken domains', () => {
    for (const good of ['', 'ana@example.com', 'ana.rivera+work@example.co', 'josé@correo.mx', 'maría.núñez@correo.pr', 'ana@correo.méxico', '用户@例子.广告']) {
      expect(validEmployeeContactEmail(good)).toBe(true);
    }
    for (const bad of ['ana', 'ana@example', 'a b@example.com', 'a@example.com, b@example.com', '<a@example.com>', 'name@example..invalid',
      '.ana@example.com', 'ana.@example.com', 'ana@-example.com', 'ana@1.2.3.4', `${'a'.repeat(65)}@example.com`, 'ana@exa mple.com', 'ana\u0007@example.com']) {
      expect(validEmployeeContactEmail(bad)).toBe(false);
    }
    expect(internationalEmail('josé@correo.mx')).toBe(true);
    expect(internationalEmail('jose@correo.mx')).toBe(false);
  });

  it('parses the request body after cleaning, refusing only its shape', () => {
    expect(parseEmployeeContact({phone: '‎787‑555‑0142', email: ' ana@example.com​', version: 'v1'}))
      .toEqual({phone: '787-555-0142', email: 'ana@example.com', version: 'v1'});
    // A value that is not a phone or an address still parses: the save answers with the field that is wrong.
    expect(parseEmployeeContact({phone: 'call me', email: 'nope', version: 'v1'})).toEqual({phone: 'call me', email: 'nope', version: 'v1'});
    for (const bad of [null, {phone: '1', email: '', version: ''}, {phone: 1, email: '', version: 'v'}, {...contact}, {phone: '', email: '', version: 'v​'}]) {
      expect(parseEmployeeContact(bad)).toBeNull();
    }
  });

  it('reads the server view with or without a pending email', () => {
    expect(parseEmployeeContactState(contact)).toEqual(contact);
    const waiting = {...contact, pending: {email: 'new@example.com', expiresAt: '2026-12-02T14:00:00.000Z'}};
    expect(parseEmployeeContactState(waiting)).toEqual(waiting);
    expect(parseEmployeeContactState({...contact, pending: {email: 'new@example.com', expiresAt: 'soon'}})).toBeNull();
    expect(parseEmployeeContactState({...contact, version: ''})).toBeNull();
  });
});

describe('the screen for a save answer', () => {
  it('puts a refused value under its field whatever the status, never "couldn’t confirm"', () => {
    expect(contactSaveOutcome(422, {state: 'invalid_phone'})).toEqual({kind: 'field', field: 'phone', problem: 'invalid_phone', contact: null});
    expect(contactSaveOutcome(400, {state: 'invalid_email'})).toMatchObject({kind: 'field', field: 'email'});
    expect(contactSaveOutcome(422, {state: 'email_taken'})).toMatchObject({kind: 'field', field: 'email', problem: 'email_taken'});
    expect(contactSaveOutcome(429, {state: 'email_limited'})).toMatchObject({kind: 'field', field: 'email', problem: 'email_limited'});
    expect(contactSaveOutcome(422, {state: 'email_unsupported', contact})).toEqual({kind: 'field', field: 'email', problem: 'email_unsupported', contact});
  });

  it('keeps a saved answer, its link and the latest details of a conflict', () => {
    expect(contactSaveOutcome(200, {state: 'saved', contact, sentTo: 'new@example.com'})).toEqual({kind: 'saved', contact, sentTo: 'new@example.com'});
    expect(contactSaveOutcome(200, {state: 'saved', contact})).toEqual({kind: 'saved', contact, sentTo: null});
    expect(contactSaveOutcome(409, {state: 'conflict', contact})).toEqual({kind: 'conflict', contact});
    expect(contactSaveOutcome(409, {state: 'conflict'})).toEqual({kind: 'conflict', contact: null});
  });

  it('says the session ended on 401 and that the save is unconfirmed otherwise', () => {
    expect(contactSaveOutcome(401, {state: 'unavailable'})).toEqual({kind: 'session_ended'});
    expect(contactSaveOutcome(401, null)).toEqual({kind: 'session_ended'});
    expect(contactSaveOutcome(503, {state: 'email_unavailable'})).toEqual({kind: 'email_unavailable'});
    for (const [status, body] of [[503, {state: 'unavailable'}], [502, null], [200, {state: 'saved'}], [500, {state: 'saved', contact}], [400, {state: 'unavailable'}]] as const) {
      expect(contactSaveOutcome(status, body)).toEqual({kind: 'unavailable'});
    }
  });
});

describe('the confirmation email', () => {
  it('goes to the new address with its link, its deadline and the recovery line, in both languages', () => {
    const message = contactEmailConfirmEmail('https://nevora.example/confirm-email#proof=abc', {
      companyName: 'Isla Verde Cafés', firstName: 'Ana', expiresAt: '2026-12-02T16:00:00Z', timeZone: 'America/Puerto_Rico',
    });
    expect(message.subject).toBe('Isla Verde Cafés: Confirm your contact email for NEVORA / Confirma tu correo de contacto para NEVORA');
    expect(message.html).toContain('https://nevora.example/confirm-email#proof=abc');
    expect(message.text).toContain('Until you do, your contact email stays the same.');
    expect(message.text).toContain('Password reset emails still go to the email your account was set up with.');
    expect(message.text).toContain('Los correos para restablecer tu contraseña siguen llegando al correo con el que se creó tu cuenta.');
    expect(message.text).toMatch(/Use it before Dec 2, 2026/);
  });
});
