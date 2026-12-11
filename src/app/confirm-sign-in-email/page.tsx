import {QuietAuthShell} from '@/components/auth-premium/auth-shell';
import {OwnerSignInEmailConfirm,signInEmailConfirmCopy} from '@/components/employee-contact-confirm';
import {AUTH_COPY} from '@/lib/auth-copy';
import {readAuthLang} from '@/lib/auth-lang.server';
import '../login/auth-premium.css';
import '../login/auth-signature.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {title: signInEmailConfirmCopy[await readAuthLang()].title, robots: {index: false, follow: false}, referrer: 'no-referrer' as const};
}

/** Owner sign-in email confirmation (Jose, Dec 6, 2026, option A): where the link sent to the new address lands.
 * Public; the link's code is the proof. */
export default async function ConfirmSignInEmailPage() {
  const lang = await readAuthLang();
  return <QuietAuthShell lang={lang} t={AUTH_COPY[lang]} back="/login" footerHelp={false}><OwnerSignInEmailConfirm lang={lang}/></QuietAuthShell>;
}
