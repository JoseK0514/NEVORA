import { afterEach, expect, it } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { PASSWORD_PROFILE_RETURN, PasswordChangeForm, sessionStillValid } from './password-change-form';
import { passwordChangeCopy } from './copy';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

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

it.each(['en', 'es'] as const)('leaves passkeys out of the effect line when they are switched off (%s)', lang => {
 const html=renderToStaticMarkup(<PasswordChangeForm actorId="FICTIONAL-EMPLOYEE" lang={lang} passkeys={false} />);
 expect(html).toContain(passwordChangeCopy[lang].effectNoPasskeys);
 expect(html).not.toContain(passwordChangeCopy[lang].effect);
});

it('draws the Direction B sub-page frame with the way back to the Profile row', () => {
 const html=renderToStaticMarkup(<PasswordChangeForm actorId="FICTIONAL-EMPLOYEE" lang="en" />);
 expect(html).toContain('class="b-screen b-screen--back"');
 expect(html).toMatch(/<h1 id="b-password-title" tabindex="-1">Change password<\/h1>/);
 expect(html).toContain('class="b-keep eb-keep password-change__keep"');
 expect(html.match(new RegExp(`href="${PASSWORD_PROFILE_RETURN}"`, 'g'))?.length).toBeGreaterThanOrEqual(2);
 expect(html).toMatch(/<a class="password-change__forgot" href="\/forgot-access">Forgot password\?<\/a>/);
});

it('keeps the submit button focusable: no disabled fieldset once the page can submit', () => {
 const html=renderToStaticMarkup(<PasswordChangeForm actorId="FICTIONAL-EMPLOYEE" lang="en" />);
 // Before hydration the fieldset is disabled (a press would post the page); the button itself never is.
 expect(html).toMatch(/<button class="b-btn b-btn--teal b-btn--full" type="submit"/);
 expect(html).not.toMatch(/type="submit"[^>]*disabled/);
});

it.each([
 ['es', 'Usa al menos 15 caracteres. Funcionan bien 3 o 4 palabras que recuerdes.'],
 ['en', 'Use at least 15 characters. 3 or 4 words you’ll remember work well.'],
] as const)('suggests a few words for the 15-character rule (%s)', (lang, hint) => {
 expect(passwordChangeCopy[lang].length).toBe(hint);
});

it.each([
 [400, true],
 [401, false],
 [403, null],
 [503, null],
] as const)('reads the session probe: HTTP %i means %s', async (status, expected) => {
 const calls: RequestInit[] = [];
 globalThis.fetch = (async (_url: string, init: RequestInit) => { calls.push(init); return new Response('{}', {status}); }) as typeof fetch;
 expect(await sessionStillValid('FICTIONAL-EMPLOYEE')).toBe(expected);
 expect(calls).toHaveLength(1);
 expect(calls[0].body).toBe('{}');
 expect((calls[0].headers as Record<string, string>)['x-nevora-actor']).toBe('FICTIONAL-EMPLOYEE');
});

it('reads a probe that cannot reach the server as unknown', async () => {
 globalThis.fetch = (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch;
 expect(await sessionStillValid('FICTIONAL-EMPLOYEE')).toBeNull();
});

it('says the password did not change only for the reachable-session case', () => {
 expect(passwordChangeCopy.en.unreachable).toBe('Couldn’t reach NEVORA. Your password hasn’t changed. Try again.');
 expect(passwordChangeCopy.en.unreachable_unknown).not.toContain('hasn’t changed');
 expect(passwordChangeCopy.es.unreachable_unknown).not.toContain('no cambió');
});
