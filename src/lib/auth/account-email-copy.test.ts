import { expect, it } from '@rstest/core';
import { invitationEmail, maskedEmail, ownerEmailConfirmEmail, passwordChangedEmail, recoveryEmail, signInEmailChangedEmail } from './account-email-copy';

const inviteLink = 'https://portal.test/activate#proof=FICTIONAL_PROOF';
const resetLink = 'https://portal.test/reset-access#proof=FICTIONAL_PROOF';
const signInLink = 'https://portal.test/login';

it('renders company-specific reset mail and keeps the proof inside one button and the plain text fallback', async () => {
  const context = {
    companyName: 'North & <Harbor>',
    firstName: 'Avery <img src=x>',
    expiresAt: '2030-01-02T12:15:00.000Z',
    timeZone: 'America/Puerto_Rico',
  };
  const mail = await recoveryEmail(resetLink, context);
  expect(mail.subject).toBe('North & <Harbor>: Reset your NEVORA password');
  expect(mail.text).toContain('North & <Harbor>');
  expect(mail.html).toContain('North &amp; &lt;Harbor&gt;');
  expect(mail.html).not.toContain('<img src=x>');
  expect(mail.html.split(resetLink)).toHaveLength(2);
  expect(mail.html).toContain(`href="${resetLink}"`);
  expect(mail.text.split('\n').filter(line => line === resetLink)).toHaveLength(1);
  expect(mail.text).toContain('Use it by Jan 2, 2030, 7:15 AM ET.');
  expect(mail.text).not.toContain('Can’t use this email?');
});

it('names the company and Employee ID without inventing an inviting Owner', async () => {
  const mail = await invitationEmail(inviteLink, '10482', {
    companyName: 'Fictional Market',
    firstName: 'Avery',
    expiresAt: '2030-07-02T12:15:00.000Z',
    timeZone: 'Pacific/Honolulu',
  });
  expect(mail.subject).toBe('Fictional Market invited you to NEVORA');
  expect(mail.html).toContain('Set up my account');
  expect(mail.text).toContain('Avery');
  expect(mail.text).toContain('Employee ID: 10482');
  expect(mail.text).not.toContain('Your Owner invited');
  expect(mail.text).toContain('Use it by Jul 2, 2030, 8:15 AM ET.');
  expect(mail.html).toContain(`href="${inviteLink}"`);
  expect(mail.html.split(inviteLink)).toHaveLength(2);
});

it('refuses header injection and untrusted link schemes in account email construction', () => {
  expect(() => recoveryEmail('javascript:alert(1)', {companyName: 'Fictional Market'})).toThrow();
  expect(() => invitationEmail(inviteLink, '10482', {companyName: 'Market\r\nBcc: other@example.invalid'})).toThrow();
});

it.each([
  ['invitation', () => invitationEmail(inviteLink), 'Activate your NEVORA account', 'expires in 7 days', inviteLink],
  ['recovery', () => recoveryEmail(resetLink), 'Reset your NEVORA password', 'expires 15 minutes', resetLink],
  ['password changed', () => passwordChangedEmail('https://portal.test'), 'Your NEVORA password was changed', 'every device was signed out', signInLink],
] as const)('%s contains one English section and one usable action', async (_name, createEmail, subject, detail, link) => {
  const email = await createEmail();
  expect(email.subject).toBe(subject);
  expect(email.html).toContain('lang="en"');
  expect(email.html).not.toContain('lang="es"');
  expect(email.html.split('<h1')).toHaveLength(2);
  expect(email.text).not.toMatch(/[áéíóúñ¿¡]/);
  expect(email.text).toContain(detail);
  expect(email.text.split('\n').filter(line => line === link)).toHaveLength(1);
  expect(email.subject).not.toMatch(/[\r\n]/);
});

it('keeps the one-time reset action and security warning', async () => {
  const mail = await recoveryEmail(resetLink);
  expect(mail.text).toContain('This link works once and expires 15 minutes after it was requested.');
  expect(mail.text).toContain('If you did not request this, keep your existing password and contact your manager.');
});

it('accepts valid long supplementary-plane profile names in every account email', async () => {
  const context = {companyName: '𐐀'.repeat(110), firstName: '𐐁'.repeat(110)};
  const emails = await Promise.all([
    invitationEmail(inviteLink, '10482', context),
    recoveryEmail(resetLink, context),
    passwordChangedEmail('https://portal.test', context),
  ]);
  for (const email of emails) expect(email.text).toContain(context.firstName);
});

it('Owner sign-in email change (option A): a single-use link to the new address, and a notice to the old one that masks the new',()=>{
 const context={companyName:'Costa Café',firstName:'Ana',expiresAt:'2030-01-02T12:15:00.000Z',timeZone:'America/Puerto_Rico'};
 const link=ownerEmailConfirmEmail('https://portal.test/confirm-sign-in-email#proof=FICTIONAL_PROOF',context);
 expect(link.subject).toBe('Costa Café: Confirm your new sign-in email for NEVORA / Confirma tu nuevo correo para iniciar sesión en NEVORA');
 expect(link.text).toContain('This link works once.');expect(link.text).toContain('Este enlace funciona una sola vez.');
 expect(link.text).toContain('you keep signing in with your current email');
 expect(link.html).toContain('href="https://portal.test/confirm-sign-in-email#proof=FICTIONAL_PROOF"');
 const notice=signInEmailChangedEmail('https://portal.test/anything',{...context,newEmail:'ana.nueva@example.invalid'});
 expect(notice.subject).toBe('Costa Café: Your NEVORA sign-in email changed / Cambió tu correo para iniciar sesión en NEVORA');
 expect(notice.text).toContain('changed to a•••@example.invalid');expect(notice.text).toContain('cambió a a•••@example.invalid');
 expect(notice.text).not.toContain('ana.nueva');expect(notice.html).not.toContain('ana.nueva');
 expect(notice.html).toContain('href="https://portal.test/support"');
 expect(maskedEmail('josé@correo.pr')).toBe('j•••@correo.pr');
 expect(maskedEmail('nobody')).toBe('•••');
});
