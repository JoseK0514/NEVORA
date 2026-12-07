'use client';

import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {isPublicAccountProof} from '@/lib/auth/public-proof';
import {CONTACT_SAVE_TIMEOUT_MS,EMPLOYEE_CONTACT_CONFIRM_API,EMPLOYEE_CONTACT_CONFIRM_INTENT} from '@/lib/employee-contact';
import {OWNER_EMAIL_CONFIRM_API} from '@/lib/owner-account';
import type {AuthLang} from '@/lib/auth-copy';
import {BCallout} from './owner-b/b-kit';
import {AuthDoneTick} from './auth-premium/done-tick';

/** Employee contact email confirmation (Jose, Nov 30, 2026), in English and Puerto Rico Spanish. */
export const contactConfirmCopy = {
  en: {
    title: 'Confirm your contact email', doneTitle: 'Contact email confirmed',
    sub: 'Select Confirm email to start using this address as your contact email.',
    confirm: 'Confirm email', preparing: 'Checking your link…', confirming: 'Confirming…', confirmingStatus: 'Confirming your contact email',
    done: (email: string) => `Your contact email is now ${email}.`, profile: 'Go to Profile',
    missing: 'This page needs the link from the email. Open the email again and select Confirm email.',
    expired: 'This link expired. Go to Profile and send a new one. Your contact email hasn’t changed.',
    invalid: 'This link no longer works. It was already used or replaced by a newer one. Your contact email hasn’t changed.',
    taken: 'Someone else at your workplace already uses this address. Your contact email hasn’t changed.',
    unavailable: 'We couldn’t confirm the change. Try again. Your contact email hasn’t changed yet.',
    unknown: 'We couldn’t tell if the change went through. Sign in and check Profile before you try again.',
  },
  es: {
    title: 'Confirma tu correo de contacto', doneTitle: 'Correo de contacto confirmado',
    sub: 'Selecciona Confirmar correo para empezar a usar esta dirección como tu correo de contacto.',
    confirm: 'Confirmar correo', preparing: 'Revisando tu enlace…', confirming: 'Confirmando…', confirmingStatus: 'Confirmando tu correo de contacto',
    done: (email: string) => `Tu correo de contacto ahora es ${email}.`, profile: 'Ir a Perfil',
    missing: 'Esta página necesita el enlace del correo. Abre el correo otra vez y selecciona Confirmar correo.',
    expired: 'Este enlace venció. Ve a Perfil y envía uno nuevo. Tu correo de contacto no ha cambiado.',
    invalid: 'Este enlace ya no funciona. Ya se usó o se reemplazó por uno más nuevo. Tu correo de contacto no ha cambiado.',
    taken: 'Otra persona de tu trabajo ya usa esta dirección. Tu correo de contacto no ha cambiado.',
    unavailable: 'No pudimos confirmar el cambio. Inténtalo de nuevo. Tu correo de contacto todavía no ha cambiado.',
    unknown: 'No pudimos saber si el cambio se hizo. Inicia sesión y revisa tu perfil antes de intentarlo otra vez.',
  },
} as const;

/** Owner sign-in email confirmation (Jose, Dec 6, 2026, option A), in English and Puerto Rico Spanish. */
export const signInEmailConfirmCopy = {
  en: {
    title: 'Confirm your new sign-in email', doneTitle: 'Sign-in email changed',
    sub: 'Select Confirm email to sign in with this address from now on.',
    confirm: 'Confirm email', preparing: 'Checking your link…', confirming: 'Confirming…', confirmingStatus: 'Confirming your sign-in email',
    done: (email: string) => `You now sign in with ${email}. Password reset emails go there too.`, profile: 'Sign in',
    missing: 'This page needs the link from the email. Open the email again and select Confirm email.',
    expired: 'This link expired. In the NEVORA app, go to More and send a new one. Your sign-in email hasn’t changed.',
    invalid: 'This link no longer works. It was already used or replaced by a newer one. Your sign-in email hasn’t changed.',
    taken: 'Someone else already uses this address in NEVORA. Your sign-in email hasn’t changed.',
    unavailable: 'We couldn’t confirm the change. Try again. Your sign-in email hasn’t changed yet.',
    unknown: 'We couldn’t tell if the change went through. Sign in and check More before you try again.',
  },
  es: {
    title: 'Confirma tu nuevo correo para iniciar sesión', doneTitle: 'Cambió tu correo para iniciar sesión',
    sub: 'Selecciona Confirmar correo para iniciar sesión con esta dirección de ahora en adelante.',
    confirm: 'Confirmar correo', preparing: 'Revisando tu enlace…', confirming: 'Confirmando…', confirmingStatus: 'Confirmando tu correo para iniciar sesión',
    done: (email: string) => `Ahora inicias sesión con ${email}. Los correos para restablecer tu contraseña también llegan ahí.`, profile: 'Iniciar sesión',
    missing: 'Esta página necesita el enlace del correo. Abre el correo otra vez y selecciona Confirmar correo.',
    expired: 'Este enlace venció. En la app de NEVORA, ve a Más y envía uno nuevo. Tu correo para iniciar sesión no ha cambiado.',
    invalid: 'Este enlace ya no funciona. Ya se usó o se reemplazó por uno más nuevo. Tu correo para iniciar sesión no ha cambiado.',
    taken: 'Otra persona ya usa esta dirección en NEVORA. Tu correo para iniciar sesión no ha cambiado.',
    unavailable: 'No pudimos confirmar el cambio. Inténtalo de nuevo. Tu correo para iniciar sesión todavía no ha cambiado.',
    unknown: 'No pudimos saber si el cambio se hizo. Inicia sesión y revisa Más antes de intentarlo otra vez.',
  },
} as const;
type ConfirmCopy = (typeof contactConfirmCopy)['en'] | (typeof contactConfirmCopy)['es'] | (typeof signInEmailConfirmCopy)['en'] | (typeof signInEmailConfirmCopy)['es'];
type Problem = 'missing' | 'expired' | 'invalid' | 'taken' | 'unavailable' | 'unknown';
const profile = '/app/profile#profile-email';

/** The page the confirmation link opens. Its code stays in the URL fragment (never sent with the page request), leaves
 * the address bar at once, and is posted only when the person presses Confirm, so a mail scanner that opens the link
 * confirms nothing. */
export function EmployeeContactConfirm({lang}: {lang: AuthLang}) {
  return <EmailChangeConfirm t={contactConfirmCopy[lang]} api={EMPLOYEE_CONTACT_CONFIRM_API} next={profile}/>;
}

/** The same page for an Owner's new sign-in email; afterwards it leads to sign-in. */
export function OwnerSignInEmailConfirm({lang}: {lang: AuthLang}) {
  return <EmailChangeConfirm t={signInEmailConfirmCopy[lang]} api={OWNER_EMAIL_CONFIRM_API} next="/login"/>;
}

function EmailChangeConfirm({t, api, next}: {t: ConfirmCopy; api: string; next: string}) {
  const proof = useRef<string | null>(null);
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null), [confirmed, setConfirmed] = useState<string | null>(null);
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A link opened again in the same tab changes only the fragment: the page takes it as a new start.
    const receive = (fresh: boolean) => {
      const token = new URLSearchParams(window.location.hash.slice(1)).get('proof');
      if (token) {
        proof.current = isPublicAccountProof(token) ? token : null;
        history.replaceState(null, '', window.location.pathname);
      } else if (!fresh) return;
      void Promise.resolve().then(() => { setConfirmed(null); setProblem(proof.current ? null : 'missing'); setReady(true); });
    };
    receive(true);
    const changed = () => receive(false);
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  useEffect(() => { if (problem || confirmed) feedback.current?.focus(); }, [problem, confirmed]);
  async function confirm() {
    if (!proof.current || busy) return;
    setBusy(true); setProblem(null);
    try {
      const response = await fetch(api, {method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(CONTACT_SAVE_TIMEOUT_MS),
        headers: {'Content-Type': 'application/json', [EMPLOYEE_CONTACT_CONFIRM_INTENT]: '1'}, body: JSON.stringify({proof: proof.current})});
      const data = await response.json().catch(() => null) as {state?: string; email?: string} | null;
      if (response.ok && data?.state === 'confirmed' && typeof data.email === 'string') { proof.current = null; setConfirmed(data.email); }
      else setProblem(data?.state === 'expired' || data?.state === 'invalid' || data?.state === 'taken' ? data.state : 'unavailable');
    } catch { setProblem('unknown'); }
    finally { setBusy(false); }
  }
  if (confirmed) return <>
    <div className="q-hd"><span className="q-auth__mark q-auth__mark--done q-auth__mark--head" aria-hidden="true"><AuthDoneTick /></span><h1>{t.doneTitle}</h1></div>
    <div className="q-card q-auth__card ar-done">
      <div className="q-auth__receipt" ref={feedback} role="status" tabIndex={-1}><p>{t.done(confirmed)}</p></div>
      <Link href={next} className="q-btn">{t.profile}</Link>
    </div>
  </>;
  const final = problem === 'missing' || problem === 'expired' || problem === 'invalid' || problem === 'taken';
  const pressable = ready && !busy;
  return <>
    <div className="q-hd"><h1>{t.title}</h1><p>{t.sub}</p></div>
    <div className="q-card q-auth__card">
      {problem ? <div className="ar-note" ref={feedback} role="alert" tabIndex={-1}>
        <BCallout tone={problem === 'unknown' || problem === 'unavailable' ? 'amber' : 'red'} icon={problem === 'unknown' ? 'unknown' : problem === 'unavailable' ? 'check' : 'stop'} title={t[problem]}/>
      </div> : null}
      {final ? <Link href={next} className="q-btn">{t.profile}</Link>
        : <button type="button" className="q-btn" onClick={pressable ? () => void confirm() : undefined} aria-disabled={!pressable || undefined} aria-busy={!pressable || undefined}>
          {!ready ? t.preparing : busy ? t.confirming : t.confirm}</button>}
      <span className="q-sr" role="status">{busy ? t.confirmingStatus : ''}</span>
    </div>
  </>;
}
