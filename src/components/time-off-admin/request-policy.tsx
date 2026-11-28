'use client';

import { useEffect, useState } from 'react';
import { requestPolicyCopy, requestedPaidMinutes } from './request-policy-model';
import { parseAccount, readPolicies, type PtoAccount, type PtoPolicy } from '@/lib/workforce/pto-client';
import { hoursText } from './copy';


type Load = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; policies: PtoPolicy[]; account: PtoAccount };
export function RequestPolicy({ value, onChange, dates, lang, disabled = false }: {
  value: string; onChange: (value: string) => void; dates: Parameters<typeof requestedPaidMinutes>[0]; lang: 'en' | 'es'; disabled?: boolean;
}) {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      readPolicies(controller.signal),
      fetch('/api/workforce/pto', { headers: { 'x-nevora-workforce': '1' }, cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: controller.signal })
        .then(async response => { if (!response.ok) throw Error('account'); const body = await response.json(); if (typeof body?.data?.employeeId !== 'string') throw Error('account'); return parseAccount(body, body.data.employeeId); }),
    ]).then(([policies, account]) => {
      if (!controller.signal.aborted) setLoad(policies.kind === 'ready' ? { state: 'ready', policies: policies.policies.filter(p => p.enabled), account } : { state: 'failed' });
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
  return <div className="c-field" lang={lang}>
    <label className="c-field__label" htmlFor="timeoff-policy">{t.label}</label>
    <select id="timeoff-policy" className="c-in" name="ptoPolicyId" value={value} disabled={disabled} aria-describedby="timeoff-policy-help" onChange={event => onChange(event.target.value)}>
      <option value="">{t.unpaid}</option>
      {load.state === 'ready' ? load.policies.map(p => <option key={p.id} value={p.id}>{p.label}</option>) : null}
      {value && !policy ? <option value={value} disabled>{t.changed}</option> : null}
    </select>
    <div id="timeoff-policy-help" className="c-field__help" aria-live="polite">
      {load.state === 'loading' ? <p role="status">{t.loading}</p> : load.state === 'failed' ? <><p>{t.failed}</p><button className="c-btn c-btn--secondary" type="button" disabled={disabled} onClick={retry}>{t.retry}</button></> : !load.policies.length ? <p>{t.empty}</p> : null}
      {policy ? <>
        <p>{t.available}: {balance === undefined ? '—' : hoursText(balance)} · {t.charge}: {charge === null ? '—' : hoursText(charge)}</p>
        {charge === null ? <p>{t.chooseDates}</p> : balance !== undefined && balance >= charge ? <p>{t.after}: {hoursText(balance - charge)}</p> : balance !== undefined ? <p>{t.insufficient}</p> : null}
        {!dates.partial ? <p>{t.calendar} {hoursText(policy.fullDayMinutes)} / {lang === 'es' ? 'día' : 'day'}.</p> : null}
        <p>{t.pending}</p>
      </> : !value ? <p>{t.noCharge}</p> : null}
    </div>
  </div>;
}
