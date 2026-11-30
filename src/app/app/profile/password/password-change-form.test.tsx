import { expect, it } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { PasswordChangeForm } from './password-change-form';

it('mounts the password error announcer empty before the Owner can submit', () => {
 const html=renderToStaticMarkup(<PasswordChangeForm actorId="FICTIONAL-OWNER" lang="en" />);
 expect(html).toMatch(/<p id="password-change-announcement"[^>]*role="alert"[^>]*aria-atomic="true"[^>]*><\/p>/);
 expect(html).not.toContain('id="password-change-result"');
});
