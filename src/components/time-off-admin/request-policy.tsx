'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { requestPolicyCopy, requestedPaidMinutes } from './request-policy-model';
import { readOwnPaidTime, type PtoAccount, type PtoPolicy } from '@/lib/workforce/pto-client';
import { hoursText } from './copy';
import { dateText } from '../employee-mobile/mobile-format';


type Load = { state: 'loading' } | { state: 'failed' } | { state: 'signed_out' } | { state: 'denied' } | { state: 'ready'; policies: PtoPolicy[]; account: PtoAccount };
export function RequestPolicy({ value, onChange, dates, lang, disabled = false }: {
  value: string; onChange: (value: string) => void; dates: Parameters<typeof requestedPaidMinutes>[0]; lang: 'en' | 'es'; disabled?: boolean;
}) {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    readOwnPaidTime(controller.signal).then(result => {
      if (!controller.signal.aborted) setLoad(result.kind === 'ready'
        ? { state: 'ready', policies: result.policies, account: result.account }
        : { state: result.kind === 'unavailable' ? 'failed' : result.kind });
    }).catch(() => { if (!controller.signal.aborted) setLoad({ state: 'failed' }); });
    return () => controller.abort();
  }, [attempt]);
  return <RequestPolicyFields value={value} onChange={onChange} dates={dates} lang={lang} disabled={disabled} load={load} retry={() => { setLoad({ state: 'loading' }); setAttempt(n => n + 1); }} />;
}

export function RequestPolicyFields({ value, onChange, dates, lang, disabled, load, retry }: {
  value: string; onChange: (value: string) => void; dates: Parameters<typeof requestedPaidMinutes>[0]; lang: 'en' | 'es'; disabled?: boolean; load: Load; retry: () => void;
}) {
  const t = requestPolicyCopy[lang];
  const policy = load.state === 'ready' ? load.policies.find(p => p.id === value) : undefined;
  const balance = policy && load.state === 'ready' ? load.account.balances.find(b => b.code === policy.code)?.balanceMinutes : undefined;
  const charge = policy ? requestedPaidMinutes(dates, policy.fullDayMinutes) : null;
  // W1-G (Dec 2, 2026): with no paid-time option in NEVORA (a new company's normal state), one sentence replaces the
  // menu and its lines; the request still sends no paid policy. The help line stays the same live node.
  const none = load.state === 'ready' && !load.policies.length && !value;
  return <div className="c-field" lang={lang}>
    {none ? <input type="hidden" name="ptoPolicyId" value="" /> : <label className="c-field__label" htmlFor="timeoff-policy">{t.label}</label>}
    {none ? null : <select id="timeoff-policy" className="c-in" name="ptoPolicyId" value={value} disabled={disabled} aria-describedby="timeoff-policy-help" onChange={event => onChange(event.target.value)}>
      <option value="">{t.unpaid}</option>
      {load.state === 'ready' ? load.policies.map(p => <option key={p.id} value={p.id}>{p.label}</option>) : null}
      {value && !policy ? <option value={value} disabled>{load.state === 'ready' ? t.changed : t.unchecked}</option> : null}
    </select>}
    <div id="timeoff-policy-help" className="c-field__help" aria-live="polite">
      {load.state === 'signed_out' ? <><p>{t.signedOut}</p><Link className="c-btn c-btn--secondary" href="/login">{t.signIn}</Link></> : load.state === 'denied' ? <p role="alert">{t.denied}</p> : load.state === 'loading' ? <p role="status">{t.loading}</p> : load.state === 'failed' ? <><p>{t.failed}</p><button className="c-btn c-btn--secondary" type="button" disabled={disabled} onClick={retry}>{t.retry}</button></> : none ? <p>{t.none}</p> : !load.policies.length ? <p>{t.empty}</p> : null}
      {policy ? <>
        <p>{t.available}: {balance === undefined ? '—' : hoursText(balance)} · {t.charge}: {charge === null ? '—' : hoursText(charge)}</p>
        {charge === null ? <p>{t.chooseDates}</p> : balance !== undefined && balance >= charge ? <p>{t.after}: {hoursText(balance - charge)}</p> : balance !== undefined ? <p>{t.insufficient}</p> : null}
        {!dates.partial ? <p>{t.calendar} {hoursText(policy.fullDayMinutes)} / {lang === 'es' ? 'día' : 'day'}.</p> : null}
        <p>{load.state === 'ready' && load.account.checkedOn ? <>{t.checkedOn} <time dateTime={load.account.checkedOn}>{dateText(load.account.checkedOn,lang,{month:'short',day:'numeric',year:'numeric'})}</time>. </> : null}{t.pending}</p>
      </> : !value && !none ? <p>{t.noCharge}</p> : null}
    </div>
  </div>;
}
