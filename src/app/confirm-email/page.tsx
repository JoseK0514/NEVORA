import {QuietAuthShell} from '@/components/auth-premium/auth-shell';
import {EmployeeContactConfirm,contactConfirmCopy} from '@/components/employee-contact-confirm';
import {AUTH_COPY} from '@/lib/auth-copy';
import {readAuthLang} from '@/lib/auth-lang.server';
import '../login/auth-premium.css';
import '../login/auth-signature.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {title: contactConfirmCopy[await readAuthLang()].title, robots: {index: false, follow: false}, referrer: 'no-referrer' as const};
}

/** Employee contact email confirmation (Jose, Nov 30, 2026): where the link sent to a new contact address lands.
 * Public; the link's code is the proof. */
export default async function ConfirmEmailPage() {
  const lang = await readAuthLang();
  return <QuietAuthShell lang={lang} t={AUTH_COPY[lang]} back="/login" footerHelp={false}><EmployeeContactConfirm lang={lang}/></QuietAuthShell>;
}
