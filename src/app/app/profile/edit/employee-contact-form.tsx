'use client';

import {useEffect,useRef,useState,useTransition,type FormEvent,type ReactNode,type RefObject} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {CorpBody,CorpCard,CorpField} from '@/components/corp/corp';
import {BBusyLabel,BButtonLink,BCallout,BState} from '@/components/owner-b/b-kit';
import {FieldErrorLine} from '@/components/form-validation';
import {profileContactCopy} from '@/components/employee-mobile/profile-contact-copy';
import {usePrivateDocumentHold} from '@/components/employee-mobile/private-document';
import {DiscardGuard} from '@/components/kit/discard-dialog';
import {normalizePhoneNumber} from '@/lib/phone';
import {
  CONTACT_EMAIL_SAVE_TIMEOUT_MS,CONTACT_SAVE_TIMEOUT_MS,EMPLOYEE_CONTACT_API,EMPLOYEE_CONTACT_INTENT,EMPLOYEE_CONTACT_PATH,
  cleanContactEmail,cleanContactPhone,contactPhoneToStore,contactSaveOutcome,parseEmployeeContactState,validEmployeeContactEmail,
  type EmployeeContactFieldProblem,type EmployeeContactState,
} from '@/lib/employee-contact';

type Lang = 'en' | 'es';
type Field = 'phone' | 'email';
type Busy = 'save' | 'resend' | 'cancel' | null;
/** A message about the whole form rather than one field: what happened, with its one way on. */
type Notice = {kind: 'conflict' | 'session_ended' | 'problem' | 'done'; text: string} | null;
type Target = RefObject<HTMLElement | null> | Field | null;

const ids = {phone: 'employee-contact-phone', email: 'employee-contact-email'} as const;
const errorId = (field: Field) => `${ids[field]}-error`;
const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const signIn = `/login?ended=1&returnTo=${encodeURIComponent(EMPLOYEE_CONTACT_PATH)}`;

/** "Wed, Dec 2" and "4:10 PM" in the workspace's time zone, so the server and the browser write the same words. */
function deadline(iso: string, lang: Lang, timeZone: string) {
  const at = new Date(iso), locale = lang === 'es' ? 'es-PR' : 'en-US', plain = (text: string) => text.replace(/\s+/gu, ' ');
  try {
    const day = new Intl.DateTimeFormat(locale, lang === 'es'
      ? {weekday: 'long', day: 'numeric', month: 'long', timeZone} : {weekday: 'short', month: 'short', day: 'numeric', timeZone});
    const clock = new Intl.DateTimeFormat(locale, {hour: 'numeric', minute: '2-digit', timeZone});
    const hour = Number(clock.formatToParts(at).find(part => part.type === 'hour')?.value);
    return {date: plain(day.format(at)), time: plain(clock.format(at)), hour};
  } catch {
    return {date: at.toISOString().slice(0, 10), time: at.toISOString().slice(11, 16), hour: 0};
  }
}

async function readJson(response: Response): Promise<unknown> {
  try { return await response.json(); } catch { return null; }
}

/** Employee Profile, Edit contact details (Jose, Nov 30, 2026). The phone saves at once. A new contact email changes
 * only after its owner opens the link sent to it; until then the card says where the link went, with Resend and Cancel
 * change. Every request has a time limit, a busy control keeps focus (aria-disabled, presses ignored), Cancel always
 * works, and a problem with one value is said under its field. */
export function EmployeeContactForm({initial,timeZone,actorId,lang,field,back}:{
  initial: EmployeeContactState; timeZone: string; actorId: string; lang: Lang; field?: Field; back: string;
}) {
  const t = profileContactCopy[lang], router = useRouter(), hold = usePrivateDocumentHold();
  const [base, setBase] = useState(initial);
  const [seen, setSeen] = useState(initial);
  const [phone, setPhone] = useState(initial.phone);
  const [email, setEmail] = useState(initial.email);
  const [busy, setBusy] = useState<Busy>(null);
  const [problem, setProblem] = useState<{field: Field; text: string} | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [latest, setLatest] = useState<EmployeeContactState | null>(null);
  const [saved, setSaved] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [reloading, startReload] = useTransition();
  const alive = useRef(true), busyRef = useRef(false);
  const releaseBusy = useRef<(() => void) | null>(null), releaseEnded = useRef<(() => void) | null>(null);
  const pendingRef = useRef<HTMLDivElement>(null), noticeRef = useRef<HTMLDivElement>(null), doneRef = useRef<HTMLElement>(null);
  const focusNext = useRef<Target>(null);

  // Load latest without values in the conflict answer reads the page again: show what it brings.
  if (seen !== initial) {
    setSeen(initial);
    if (initial.version !== base.version || initial.pending?.email !== base.pending?.email || initial.pending?.expiresAt !== base.pending?.expiresAt) {
      setBase(initial); setPhone(initial.phone); setEmail(initial.email); setProblem(null); setLatest(null);
      setNotice({kind: 'done', text: t.loaded}); setAnnouncement(t.loaded);
    }
  }

  const sessionEnded = notice?.kind === 'session_ended';
  const dirty = cleanContactPhone(phone) !== base.phone || !sameEmail(cleanContactEmail(email), base.email);
  const canSave = dirty && !busy && notice?.kind !== 'conflict' && !sessionEnded;

  useEffect(() => {
    alive.current = true;
    // Profile's phone and email rows open this page at their field (?field=phone, ?field=email).
    if (field) document.getElementById(ids[field])?.focus();
    return () => {
      alive.current = false;
      releaseBusy.current?.(); releaseEnded.current?.();
    };
  }, [field]);

  // After a result, focus goes where the person reads it: the field with the problem, the link that went out, the
  // message for the whole form, or the saved title. Done after the render that shows it.
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    (typeof target === 'string' ? document.getElementById(ids[target]) : target.current)?.focus();
  });

  // While the session-ended message is up, the typed values stay on screen: the access check may not hide them.
  useEffect(() => {
    if (sessionEnded && !releaseEnded.current) releaseEnded.current = hold();
    if (!sessionEnded && releaseEnded.current) { releaseEnded.current(); releaseEnded.current = null; }
  }, [sessionEnded, hold]);

  function begin(kind: Exclude<Busy, null>) {
    busyRef.current = true;
    releaseBusy.current = hold();
    setBusy(kind); setNotice(null); setAnnouncement('');
  }
  function finish() {
    busyRef.current = false;
    releaseBusy.current?.(); releaseBusy.current = null;
    if (alive.current) setBusy(null);
  }
  /** Shows a form message. Focus lands on it (and reads it), or on `focus` with the message announced. */
  function show(next: NonNullable<Notice>, focus: Target = noticeRef) {
    setNotice(next);
    if (focus !== noticeRef) setAnnouncement(next.text);
    focusNext.current = focus;
  }
  function fieldProblem(target: Field, kind: EmployeeContactFieldProblem) {
    setProblem({field: target, text: t[kind]});
    focusNext.current = target;
  }
  function adopt(contact: EmployeeContactState, keepEmail = false) {
    setBase(contact); setPhone(contact.phone);
    if (!keepEmail) setEmail(contact.email);
  }

  async function post(body: {phone: string; email: string; version: string}, timeout: number) {
    const response = await fetch(EMPLOYEE_CONTACT_API, {
      method: 'POST', cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(timeout),
      headers: {'content-type': 'application/json', [EMPLOYEE_CONTACT_INTENT]: '1', 'x-nevora-actor': actorId},
      body: JSON.stringify(body),
    });
    return contactSaveOutcome(response.status, await readJson(response));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current || !canSave) return;
    const nextPhone = cleanContactPhone(phone), nextEmail = cleanContactEmail(email);
    if (nextPhone !== base.phone && contactPhoneToStore(nextPhone, normalizePhoneNumber) === null) { fieldProblem('phone', 'invalid_phone'); return; }
    const newEmail = !sameEmail(nextEmail, base.email) && nextEmail !== '';
    if (newEmail && !validEmployeeContactEmail(nextEmail)) { fieldProblem('email', 'invalid_email'); return; }
    setProblem(null);
    begin('save');
    try {
      const outcome = await post({phone: nextPhone, email: nextEmail, version: base.version}, newEmail ? CONTACT_EMAIL_SAVE_TIMEOUT_MS : CONTACT_SAVE_TIMEOUT_MS);
      if (!alive.current) return;
      if (outcome.kind === 'saved') {
        const phoneChanged = outcome.contact.phone !== base.phone;
        adopt(outcome.contact);
        if (outcome.sentTo) {
          // The card now says where the link went; focus reads it. A phone saved with it is said once, politely.
          if (phoneChanged) setAnnouncement(t.phoneSaved);
          focusNext.current = pendingRef;
        } else {
          setSaved(true);
          focusNext.current = doneRef;
        }
      } else if (outcome.kind === 'field') {
        if (outcome.contact) adopt(outcome.contact, true);
        fieldProblem(outcome.field, outcome.problem);
      } else if (outcome.kind === 'conflict') {
        setLatest(outcome.contact);
        show({kind: 'conflict', text: t.conflict});
      } else if (outcome.kind === 'session_ended') {
        show({kind: 'session_ended', text: t.sessionEndedSave});
      } else {
        show({kind: 'problem', text: outcome.kind === 'email_unavailable' ? t.email_unavailable : t.unavailable});
      }
    } catch {
      // A timeout or a lost connection: the save may or may not have landed. Saving the same values again is safe.
      if (alive.current) show({kind: 'problem', text: t.unavailable});
    } finally {
      finish();
    }
  }

  async function resend() {
    const pending = base.pending;
    if (busyRef.current || !pending || sessionEnded) return;
    begin('resend');
    try {
      const outcome = await post({phone: base.phone, email: pending.email, version: base.version}, CONTACT_EMAIL_SAVE_TIMEOUT_MS);
      if (!alive.current) return;
      if (outcome.kind === 'saved' && outcome.sentTo) {
        adopt(outcome.contact, true);
        setAnnouncement(t.linkSent(outcome.sentTo));
      } else if (outcome.kind === 'field') {
        if (outcome.contact) adopt(outcome.contact, true);
        show({kind: 'problem', text: t[outcome.problem]}, null);
      } else if (outcome.kind === 'conflict') {
        setLatest(outcome.contact);
        show({kind: 'conflict', text: t.conflict});
      } else if (outcome.kind === 'session_ended') {
        show({kind: 'session_ended', text: t.sessionEndedSave});
      } else {
        show({kind: 'problem', text: t.email_not_sent}, null);
      }
    } catch {
      if (alive.current) show({kind: 'problem', text: t.email_not_sent}, null);
    } finally {
      finish();
    }
  }

  async function cancelChange() {
    if (busyRef.current || !base.pending || sessionEnded) return;
    begin('cancel');
    try {
      const response = await fetch(EMPLOYEE_CONTACT_API, {
        method: 'DELETE', cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(CONTACT_SAVE_TIMEOUT_MS),
        headers: {'content-type': 'application/json', [EMPLOYEE_CONTACT_INTENT]: '1', 'x-nevora-actor': actorId}, body: '{}',
      });
      const body = await readJson(response) as {state?: unknown; contact?: unknown} | null;
      const contact = body?.state === 'cancelled' ? parseEmployeeContactState(body.contact) : null;
      if (!alive.current) return;
      if (response.status === 401) show({kind: 'session_ended', text: t.sessionEndedSave});
      else if (response.ok && contact) {
        setBase(contact);
        // The Cancel change button goes with the card; focus moves to the email field the message is about.
        show({kind: 'done', text: t.cancelled}, 'email');
      } else show({kind: 'problem', text: t.cancelFailed}, null);
    } catch {
      if (alive.current) show({kind: 'problem', text: t.cancelFailed}, null);
    } finally {
      finish();
    }
  }

  function loadLatest() {
    if (latest) {
      setBase(latest); setPhone(latest.phone); setEmail(latest.email); setProblem(null); setLatest(null);
      show({kind: 'done', text: t.loaded}, 'phone');
      return;
    }
    focusNext.current = 'phone';
    startReload(() => router.refresh());
  }

  const edit = (target: Field, value: string) => {
    if (target === 'phone') setPhone(value); else setEmail(value);
    if (problem?.field === target) setProblem(null);
    if (notice?.kind === 'done' || notice?.kind === 'problem') setNotice(null);
  };
  const described = (target: Field, help?: string) => [help, problem?.field === target ? errorId(target) : null].filter(Boolean).join(' ') || undefined;
  const fieldError = (target: Field) => problem?.field === target
    ? <p className="field-error em-contact__error" id={errorId(target)}><FieldErrorLine>{problem.text}</FieldErrorLine></p> : null;
  const until = base.pending ? deadline(base.pending.expiresAt, lang, timeZone) : null;
  const held = !!busy || sessionEnded;

  if (saved) return <div className="b-keep eb-keep em-contact">
    <CorpCard><CorpBody>
      <BState kind="done" heading title={t.savedTitle} titleRef={doneRef} action={{href: back, label: t.done}}/>
    </CorpBody></CorpCard>
  </div>;

  let noticeView: ReactNode = null;
  if (notice?.kind === 'conflict') {
    noticeView = <BCallout tone="amber" icon="check" title={notice.text} action={
      <button type="button" className="b-btn b-btn--ghost em-contact__inline" aria-disabled={reloading || undefined} aria-busy={reloading || undefined}
        onClick={reloading ? undefined : loadLatest}><BBusyLabel busy={reloading}>{t.loadLatest}</BBusyLabel></button>}/>;
  } else if (notice?.kind === 'session_ended') {
    noticeView = <BCallout tone="red" icon="locked" title={notice.text}
      action={<Link className="b-btn b-btn--teal em-contact__inline" href={signIn}>{t.signIn}</Link>}/>;
  } else if (notice) {
    noticeView = <BCallout tone={notice.kind === 'done' ? 'green' : 'red'} icon={notice.kind === 'done' ? 'done' : 'stop'} title={notice.text}/>;
  }

  return <div className="b-keep eb-keep em-contact">
    <CorpCard><CorpBody>
      <form id="employee-contact-form" className="em-contact__form" method="post" action={EMPLOYEE_CONTACT_API} noValidate onSubmit={submit} aria-busy={busy === 'save' || undefined}>
        {base.pending && until ? <div className="em-contact__pending" ref={pendingRef} tabIndex={-1}>
          <BCallout tone="teal" icon="wait" title={t.pendingTitle(base.pending.email)} action={<div className="em-contact__acts">
            <button type="button" className="b-btn b-btn--ghost em-contact__inline" aria-disabled={held || undefined} aria-busy={busy === 'resend' || undefined}
              onClick={held ? undefined : () => void resend()}><BBusyLabel busy={busy === 'resend'} busyLabel={t.resending}>{t.resend}</BBusyLabel></button>
            <button type="button" className="b-btn b-btn--quiet em-contact__inline" aria-disabled={held || undefined} aria-busy={busy === 'cancel' || undefined}
              onClick={held ? undefined : () => void cancelChange()}><BBusyLabel busy={busy === 'cancel'} busyLabel={t.cancelling}>{t.cancelChange}</BBusyLabel></button>
          </div>}>{t.pendingLine(until.date, until.time, until.hour)}</BCallout>
        </div> : null}
        <CorpField htmlFor={ids.phone} label={t.phone}>
          <input id={ids.phone} className="c-in" name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={40}
            value={phone} onChange={event => edit('phone', event.target.value)} readOnly={!!busy}
            aria-invalid={problem?.field === 'phone' || undefined} aria-describedby={described('phone')}/>
          {fieldError('phone')}
        </CorpField>
        <CorpField htmlFor={ids.email} label={t.email}>
          <input id={ids.email} className="c-in" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254}
            value={email} onChange={event => edit('email', event.target.value)} readOnly={!!busy}
            aria-invalid={problem?.field === 'email' || undefined} aria-describedby={described('email', 'employee-contact-email-help')}/>
          {fieldError('email')}
          <span className="c-field__help em-contact__help" id="employee-contact-email-help">{t.emailHelp} {t.recovery}</span>
        </CorpField>
        {noticeView ? <div className="em-contact__notice" ref={noticeRef} tabIndex={-1}>{noticeView}</div> : null}
        <div className="em-contact__actions">
          <button type="submit" className="b-btn b-btn--teal" aria-disabled={!canSave || undefined} aria-busy={busy === 'save' || undefined}>
            <BBusyLabel busy={busy === 'save'} busyLabel={t.saving}>{t.save}</BBusyLabel>
          </button>
          <BButtonLink href={back} kind="quiet">{t.cancel}</BButtonLink>
        </div>
      </form>
      <p className="c-sr" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
    </CorpBody></CorpCard>
    <DiscardGuard dirty={dirty && !busy && !sessionEnded} lang={lang}/>
  </div>;
}
