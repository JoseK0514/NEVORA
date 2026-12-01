import { expect, it } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { PasswordChangeForm } from './password-change-form';

it('mounts the password error announcer empty before the Owner can submit', () => {
 const html=renderToStaticMarkup(<PasswordChangeForm actorId="FICTIONAL-OWNER" lang="en" />);
 expect(html).toMatch(/<p id="password-change-announcement"[^>]*role="alert"[^>]*aria-atomic="true"[^>]*><\/p>/);
 expect(html).not.toContain('id="password-change-result"');
});

it.each([
 ['en', 'add your passkeys again', 'turn alerts back on'],
 ['es', 'añadir tus llaves de acceso', 'activar las alertas'],
] as const)('discloses the effects of password changes before saving in %s', (lang, passkeys, alerts) => {
 const html=renderToStaticMarkup(<PasswordChangeForm actorId="FICTIONAL-EMPLOYEE" lang={lang} />);
 const form=html.split('type="submit"')[0];
 expect(form).toContain(passkeys);
 expect(form).toContain(alerts);
});
