'use client';
import Link from 'next/link';
import {Temporal} from '@js-temporal/polyfill';
import {formatBusinessDateTime} from '@/lib/business-time';
import {dateText, hoursText, ptoCopy, rangeText} from './copy';
import {useEffect, useRef, useState, type FormEvent} from 'react';
import {CalendarDatePicker} from '@/components/employment-date-picker';
import {BBusyLabel} from '@/components/owner-b/b-kit';
import {CorpCard} from '@/components/corp/corp';
import {SettingsPageB} from '@/app/app/settings/settings-b';
import {FieldB} from '@/app/app/settings/settings-b-form';
import {readPolicies, type PtoPolicy} from '@/lib/workforce/pto-client';
import {
  readAccruals,
  sendAccrual,
  type AccrualRead,
  type AccrualResult,
} from '@/lib/workforce/pto-accrual-client';
import {
  parseAccrualSelector,
  accrualBackHref,
  receiptStatus,
  type AccrualCommand,
  type AccrualEntry,
  type AccrualReceipt,
} from '@/lib/workforce/pto-accrual-contract';
import {PAYROLL_REVIEW_REFERENCE_PATTERN, parsePuertoRicoAccrualEvidence} from '@/lib/workforce/puerto-rico-pto';
import {accrualCopy, accrualReasons} from './accrual-copy';
type Lang = 'en' | 'es';
const minuteFields = [
  'regularMinutes',
  'overtimeMinutes',
  'paidBreakMinutes',
  'vacationUsedMinutes',
  'sickUsedMinutes',
  'catastrophicLeaveMinutes',
] as const;
export function AccrualAmounts({entries, lang}: {entries: AccrualEntry[]; lang: Lang}) {
  const t = accrualCopy[lang];
  return (
    <ul className="c-rows">
      {entries.map(e => (
        <li key={e.policyCode} className="c-setb-cardnote">
          <strong>{e.policyCode === 'VACATION' ? t.vacation : t.sick}</strong>
          <dl className="pto-accrual-amounts">
            <div><dt>{t.award}</dt><dd>{hoursText(e.awardMinutes)}</dd></div>
            <div><dt>{t.change}</dt><dd>{hoursText(e.changeMinutes, true)}</dd></div>
            <div><dt>{t.qualifying}</dt><dd>{hoursText(e.qualifyingMinutes)}</dd></div>
          </dl>
          {e.awardMinutes === 0 && <p>{t.zero}</p>}
        </li>
      ))}
    </ul>
  );
}
/** Receipts carry an instant but no business zone. UTC is explicit rather than inferred from the browser. */
export function AccrualRecordedTime({value, lang}: {value: string; lang: Lang}) {
  let iso: string;
  let label: string;
  try {
    iso = Temporal.Instant.from(value).toString({fractionalSecondDigits: 3});
    label = formatBusinessDateTime(iso, 'UTC', lang, {year: true});
  } catch {
    return accrualCopy[lang].unresolved;
  }
  return <time dateTime={iso}>{label} UTC</time>;
}
export function AccrualEvidence({receipts, lang}: {receipts: AccrualReceipt[]; lang: Lang}) {
  const t = accrualCopy[lang];
  return <details className="pto-accrual-evidence">
    <summary>{t.savedEvidence}</summary>
    {receipts.filter(r => r.evidence).map(r => {
      const e = r.evidence!;
      const rows = [
        [t.reference, e.reference],
        [t.coverage, e.coverage === 'STANDARD' ? t.standard : e.coverage === 'SMALL_EMPLOYER' ? t.small : e.coverage === 'PROTECTED_PRE_2017' ? t.protected : t.unresolved],
        [t.window, e.windowMethod === 'HIRE_ANNIVERSARY' ? t.anniversary : e.windowMethod === 'FIXED_30_DAYS' ? t.fixed : t.unresolved],
        [t.vesting, e.vacationVestsOn ? dateText(e.vacationVestsOn, ptoCopy(lang)) : t.unresolved],
        ...minuteFields.map(key => [t[key], `${e[key]} ${t.minutes}`]),
        [t.day, e.day.kind === 'FIXED' ? `${t.fixedDay}: ${e.day.minutes} ${t.minutes}` : e.day.kind === 'VARIABLE' ? `${t.variableDay}: ${e.day.workedDays}` : e.day.kind === 'INDETERMINATE' ? t.indeterminate : t.unresolved],
      ];
      return <div className="pto-accrual-evidence__item" key={r.policyCode}>
        <h3>{r.policyCode === 'SICK' ? t.sick : t.vacation}</h3>
        <p className="pto-accrual-stamp"><AccrualRecordedTime value={r.recordedAt} lang={lang} /></p>
        <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </div>;
    })}
  </details>;
}
export function AccrualNotice({result, lang}: {result: AccrualResult; lang: Lang}) {
  const t = accrualCopy[lang];
  if (result.kind === 'ready' || result.kind === 'saved')
    return (
      <section role="status">
        <h2>{result.kind === 'ready' ? t.previewTitle : t.saved}</h2>
        <AccrualAmounts entries={result.entries} lang={lang} />
        {result.vacationDeferred && (
          <p>
            {t.deferred}{typeof result.deferredVacationMinutes === 'number' ? ` (${hoursText(result.deferredVacationMinutes)})` : ''}
          </p>
        )}
      </section>
    );
  if (result.kind === 'review_required')
    return (
      <section role="alert">
        <h2>{t.review}</h2>
        <ul>
          {result.reasons.map(r => (
            <li key={r}>{accrualReasons[r]?.[lang === 'es' ? 1 : 0] ?? t.next}</li>
          ))}
        </ul>
        <p>{t.next}</p>
      </section>
    );
  return (
    <p role="alert">
      {t[result.kind]}
      {result.kind === 'signed_out' && (
        <>
          {' '}
          <Link href="/login">{t.signed_out}</Link>
        </>
      )}
    </p>
  );
}
function AccrualDate({name, label, onPick}: {name: string; label: string; onPick?: () => void}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="c-field">
      <label id={`accrual-${name}-label`} className="c-field__label" htmlFor={`accrual-${name}`}>
        {label}
      </label>
      <CalendarDatePicker
        id={`accrual-${name}`}
        name={name}
        label={label}
        initial=""
        inputRef={input}
        onPick={onPick}
      />
    </div>
  );
}
function EvidenceFields({lang, onEdit}: {lang: Lang; onEdit: () => void}) {
  const t = accrualCopy[lang];
  const [dayKind, setDayKind] = useState('');
  return (
    <>
      <p>{t.source}</p>
      <FieldB
        id="accrual-reference"
        name="reference"
        label={t.reference}
        help={t.referenceHelp}
        pattern={PAYROLL_REVIEW_REFERENCE_PATTERN}
        title={t.referenceHelp}
        required
        maxLength={100}
      />
      <FieldB
        id="accrual-coverage"
        name="coverage"
        label={t.coverage}
        kind="select"
        required
        defaultValue=""
      >
        <option value="" disabled>
          —
        </option>
        <option value="STANDARD">{t.standard}</option>
        <option value="SMALL_EMPLOYER">{t.small}</option>
        <option value="PROTECTED_PRE_2017">{t.protected}</option>
        <option value="UNRESOLVED">{t.unresolved}</option>
      </FieldB>
      <FieldB
        id="accrual-window"
        name="windowMethod"
        label={t.window}
        kind="select"
        required
        defaultValue=""
      >
        <option value="" disabled>
          —
        </option>
        <option value="HIRE_ANNIVERSARY">{t.anniversary}</option>
        <option value="FIXED_30_DAYS">{t.fixed}</option>
        <option value="UNRESOLVED">{t.unresolved}</option>
      </FieldB>
      <AccrualDate name="vacationVestsOn" label={t.vesting} onPick={onEdit} />
      <p>{t.vestingHelp}</p>
      {minuteFields.map(key => (
        <FieldB
          key={key}
          id={`accrual-${key}`}
          name={key}
          label={t[key]}
          type="number"
          min={0}
          max={44640}
          step={1}
          required
        />
      ))}
      <FieldB
        id="accrual-day"
        name="dayKind"
        label={t.day}
        kind="select"
        required
        value={dayKind}
        onChange={e => setDayKind(e.target.value)}
      >
        <option value="" disabled>
          —
        </option>
        <option value="FIXED">{t.fixedDay}</option>
        <option value="VARIABLE">{t.variableDay}</option>
        <option value="INDETERMINATE">{t.indeterminate}</option>
        <option value="UNRESOLVED">{t.unresolved}</option>
      </FieldB>
      {dayKind === 'FIXED' && (
        <FieldB
          id="accrual-day-minutes"
          name="dayMinutes"
          label={t.dayMinutes}
          type="number"
          min={1}
          max={1440}
          step={1}
          required
        />
      )}
      {dayKind === 'VARIABLE' && (
        <FieldB
          id="accrual-worked-days"
          name="workedDays"
          label={t.workedDays}
          type="number"
          min={1}
          max={31}
          step={1}
          required
        />
      )}
      <label className="c-setb-cardnote">
        <input type="checkbox" name="opening" /> {t.opening}
      </label>
      <label className="c-setb-cardnote">
        <input type="checkbox" name="classified" /> {t.time}
      </label>
    </>
  );
}
export function commandFromForm(data: FormData, operationId: string): AccrualCommand | null {
  const dayKind = String(data.get('dayKind'));
  const evidence = parsePuertoRicoAccrualEvidence({
    reference: data.get('reference'),
    coverage: data.get('coverage'),
    windowMethod: data.get('windowMethod') === 'UNRESOLVED' ? null : data.get('windowMethod'),
    vacationVestsOn: data.get('vacationVestsOn') || null,
    openingBalancesReconciled: data.get('opening') === 'on',
    unresolvedTime: data.get('classified') !== 'on',
    ...Object.fromEntries(
      minuteFields.map(k => [
        k,
        data.get(k) === '' || data.get(k) === null ? NaN : Number(data.get(k)),
      ]),
    ),
    day:
      dayKind === 'FIXED'
        ? {kind: dayKind, minutes: Number(data.get('dayMinutes'))}
        : dayKind === 'VARIABLE'
          ? {kind: dayKind, workedDays: Number(data.get('workedDays'))}
          : {kind: dayKind},
  });
  const vacation = String(data.get('vacation')),
    sick = String(data.get('sick'));
  return evidence && vacation && sick
    ? {timecardOperationId: operationId, policyIds: {vacation, sick}, evidence}
    : null;
}
export function AccrualScreen({
  lang = 'en',
  operationId,
  from,
}: {
  lang?: Lang;
  operationId?: string;
  from?: 'timecards';
}) {
  const t = accrualCopy[lang];
  const [load, setLoad] = useState<AccrualRead | null>(null),
    [policies, setPolicies] = useState<PtoPolicy[]>([]),
    [selected, setSelected] = useState(operationId ?? '');
  const [result, setResult] = useState<AccrualResult | null>(null),
    [command, setCommand] = useState<AccrualCommand | null>(null),
    [busy, setBusy] = useState(false),
    [missing, setMissing] = useState(false);
  const [expected, setExpected] = useState<AccrualEntry[]>([]);
  const [policyFailure, setPolicyFailure] = useState<string | null>(null);
  const latch = useRef(false),
    epoch = useRef(0);
  const locked = busy || result?.kind === 'unknown';
  const op =
    load?.kind === 'ready' ? load.operations.find(o => o.operationId === selected) : undefined;
  const status = op ? receiptStatus(op.receipts) : null;
  const generic = op?.receipts.some(r => !r.evidence) ?? false;
  async function refresh(selector: Parameters<typeof readAccruals>[0], recovery = false) {
    if (latch.current) return;
    latch.current = true;
    setBusy(true);
    setMissing(false);
    const generation = ++epoch.current;
    try {
      const [read, policyRead] = await Promise.all([readAccruals(selector), readPolicies()]);
      if (generation !== epoch.current) return;
      if (read.kind !== 'ready' && result?.kind !== 'unknown') {
        setResult(null);
        setCommand(null);
      }
      const accessFailure =
        read.kind === 'signed_out' || read.kind === 'denied'
          ? read.kind
          : policyRead.kind === 'signed_out' || policyRead.kind === 'denied'
            ? policyRead.kind
            : null;
      if (accessFailure) {
        setLoad({kind: accessFailure});
        setPolicies([]);
        setResult({kind: accessFailure});
        setCommand(null);
        setExpected([]);
        return;
      }
      setLoad(read);
      setPolicies(policyRead.kind === 'ready' ? policyRead.policies : []);
      setPolicyFailure(policyRead.kind === 'ready' ? null : policyRead.kind);
      if (recovery && read.kind === 'ready') {
        const found = read.operations.find(o => o.operationId === selected);
        // A receipt is read evidence, never a claim that an interrupted command succeeded.
        const confirmed =
          found &&
          expected.length > 0 &&
          expected.every(e =>
            found.receipts.some(
              r =>
                r.policyCode === e.policyCode &&
                r.policyId === e.policyId &&
                r.awardMinutes === e.awardMinutes &&
                r.changeMinutes === e.changeMinutes &&
                r.qualifyingMinutes === e.qualifyingMinutes,
            ),
          );
        if (result?.kind !== 'unknown' || confirmed) {
          setResult(null);
          setCommand(null);
        } else setMissing(true);
      }
    } finally {
      if (generation === epoch.current) {
        latch.current = false;
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    if (result?.kind !== 'unknown') return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [result]);
  useEffect(() => {
    const generation = ++epoch.current;
    let active = true;
    latch.current = !!operationId;
    void Promise.resolve().then(() => {
      if (!active || generation !== epoch.current) return;
      setSelected(operationId ?? '');
      setLoad(null);
      setResult(null);
      setCommand(null);
      setExpected([]);
      setMissing(false);
      setPolicies([]);
      setBusy(!!operationId);
    });
    if (!operationId)
      return () => {
        active = false;
      };
    void Promise.all([readAccruals({operationId}), readPolicies()])
      .then(([read, policyRead]) => {
        if (!active || generation !== epoch.current) return;
        const failure =
          read.kind === 'signed_out' || read.kind === 'denied'
            ? read.kind
            : policyRead.kind === 'signed_out' || policyRead.kind === 'denied'
              ? policyRead.kind
              : null;
        setLoad(failure ? {kind: failure} : read);
        setPolicies(!failure && policyRead.kind === 'ready' ? policyRead.policies : []);
        setPolicyFailure(policyRead.kind === 'ready' ? null : policyRead.kind);
      })
      .finally(() => {
        if (active && generation === epoch.current) {
          latch.current = false;
          setBusy(false);
        }
      });
    return () => {
      active = false;
    };
  }, [operationId]);
  function selectOperation(id: string) {
    setSelected(id);
    setResult(null);
    setCommand(null);
    setExpected([]);
    setMissing(false);
    const query = new URLSearchParams();
    if (id) query.set('operation', id);
    if (from === 'timecards') query.set('from', from);
    const route = '/app/settings/time-off/accrual' + (query.size ? '?' + query : '');
    window.history.replaceState(window.history.state, '', route);
  }
  async function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || latch.current) return;
    const data = new FormData(event.currentTarget);
    const selector = parseAccrualSelector({
      startDate: data.get('startDate'),
      endDate: data.get('endDate'),
    });
    selectOperation('');
    if (!selector) {
      setLoad({kind: 'invalid'});
      return;
    }
    await refresh(selector);
  }
  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!op || locked || latch.current) return;
    const next = commandFromForm(new FormData(event.currentTarget), op.operationId);
    if (!next) {
      setResult({kind: 'invalid'});
      return;
    }
    latch.current = true;
    setBusy(true);
    setCommand(null);
    setResult(null);
    const generation = epoch.current;
    try {
      const response = await sendAccrual(next, 'preview');
      if (generation !== epoch.current) return;
      setResult(response);
      if (response.kind === 'signed_out' || response.kind === 'denied') {
        setLoad({kind: response.kind});
        setPolicies([]);
        setExpected([]);
      }
      if (response.kind === 'ready') {
        setCommand(next);
        setExpected(response.entries);
      }
    } finally {
      if (generation === epoch.current) {
        latch.current = false;
        setBusy(false);
      }
    }
  }
  async function post() {
    if (!op?.current || !command || command.timecardOperationId !== op.operationId || result?.kind !== 'ready' || latch.current) return;
    latch.current = true;
    setBusy(true);
    const generation = epoch.current;
    try {
      const posted = await sendAccrual(command, 'post', result);
      if (generation !== epoch.current) return;
      setResult(posted);
      if (posted.kind === 'signed_out' || posted.kind === 'denied') {
        setLoad({kind: posted.kind});
        setPolicies([]);
        setCommand(null);
        setExpected([]);
      }
      if (posted.kind === 'saved') {
        setLoad(null);
        const read = await readAccruals({operationId: command.timecardOperationId});
        if (generation !== epoch.current) return;
        setLoad(read);
        if (read.kind === 'signed_out' || read.kind === 'denied') {
          setResult({kind: read.kind});
          setPolicies([]);
          setCommand(null);
          setExpected([]);
        }
      }
    } finally {
      if (generation === epoch.current) {
        latch.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <SettingsPageB
      title={t.title}
      titleId="accrual-title"
      back={{
        href: accrualBackHref(from, op),
        label: from === 'timecards' && op ? t.timecards : t.back,
      }}
      lang={lang}
      className="pto pto-accrual"
    >
      <p className="c-setb-cardnote">{t.intro}</p>
      <CorpCard label={t.find}>
        <form onSubmit={find}>
          <fieldset disabled={locked} className="pto-accrual-fields">
            <AccrualDate name="startDate" label={t.start} />
            <AccrualDate name="endDate" label={t.end} />
            <div className="pto-accrual-actions">
              <button className="c-btn" type="submit">
                {busy ? t.pending : t.find}
              </button>
            </div>
          </fieldset>
        </form>
        {load?.kind === 'ready' && selected && !op && <p role="status">{t.missingLinked}</p>}
        {load?.kind === 'ready' && (
          <div className="pto-accrual-selection">
            <FieldB
              id="accrual-operation"
              label={t.choose}
              kind="select"
              value={selected}
              disabled={locked}
              onChange={e => selectOperation(e.target.value)}
            >
              <option value="">{t.select}</option>
              {load.operations.map(o => (
                <option key={o.operationId} value={o.operationId}>
                  {o.employeeName} · {rangeText(o.startDate, o.endDate, ptoCopy(lang))} · {o.revision} ·{' '}
                  {t[receiptStatus(o.receipts)]}
                </option>
              ))}
            </FieldB>
            {!load.operations.length && <p role="status">{t.empty}</p>}
          </div>
        )}
        {load && load.kind !== 'ready' && (
          <p role="alert">
            {t[load.kind]}
            {load.kind === 'signed_out' && <Link href="/login">{t.signed_out}</Link>}
          </p>
        )}
      </CorpCard>
      {op && (
        <CorpCard label={t.receipt}>
          <p className="c-setb-cardnote">
            {op.employeeName} · {rangeText(op.startDate, op.endDate, ptoCopy(lang))} · {t[status!]}
          </p>
          {!op.current && <p>{t.historical}</p>}
          <AccrualAmounts entries={op.receipts} lang={lang} />
          {status === 'partial' && <p>{t.remaining}</p>}
          {op.receipts.some(receipt => receipt.evidence) && <AccrualEvidence receipts={op.receipts} lang={lang} />}
          <p className="pto-accrual-links">
            <Link
              href={`/app/employees/${encodeURIComponent(op.employeeId)}/time-off#pto-balances`}
            >
              {t.account}
            </Link>
            <Link
              href={`/app/settings/time-off/accrual?operation=${encodeURIComponent(op.operationId)}${from === 'timecards' ? '&from=timecards' : ''}`}
            >
              {t.receiptLink}
            </Link>
          </p>
        </CorpCard>
      )}
      {op && op.current && status !== 'recorded' && !generic && (
        <CorpCard label={t.evidence}>
          {policyFailure ? (
            <p role="alert">{t[policyFailure as 'unavailable' | 'signed_out' | 'denied']}</p>
          ) : !['VACATION', 'SICK'].every(code =>
              policies.some(p => p.code === code && p.enabled),
            ) ? (
            <p>
              <Link href="/app/settings/time-off">{t.policies}</Link>
            </p>
          ) : (
            <form
              key={op.operationId}
              onSubmit={preview}
              onChange={() => {
                if (!locked) {
                  setResult(null);
                  setCommand(null);
                }
              }}
            >
              <fieldset
                disabled={locked || result?.kind === 'saved'}
                className="pto-accrual-fields"
              >
                {status === 'partial' && <p>{t.verifyAgain}</p>}
                {(['VACATION', 'SICK'] as const).map(code => {
                  const stored = op.receipts.find(r => r.policyCode === code);
                  const policy =
                    policies.find(p => p.id === stored?.policyId) ??
                    policies.find(p => p.code === code && p.enabled);
                  const id = stored?.policyId ?? policy?.id;
                  return (
                    <div key={code}>
                      <input
                        type="hidden"
                        name={code === 'VACATION' ? 'vacation' : 'sick'}
                        value={id ?? ''}
                      />
                      <p>
                        {stored?.policyLabel ??
                          policy?.label ??
                          (code === 'VACATION' ? t.vacation : t.sick)}{' '}
                        · {t.policyRevision} {stored?.policyRevision ?? policy?.revision}
                      </p>
                    </div>
                  );
                })}
                <EvidenceFields
                  lang={lang}
                  onEdit={() => {
                    if (!locked) {
                      setResult(null);
                      setCommand(null);
                    }
                  }}
                />
                <div className="pto-accrual-actions">
                  <button type="submit" className="c-btn c-btn--secondary">
                    {busy ? t.pending : t.preview}
                  </button>
                </div>
              </fieldset>
            </form>
          )}
        </CorpCard>
      )}
      {generic && <p role="alert">{t.generic}</p>}
      {result && (
        <CorpCard>
          <AccrualNotice result={result} lang={lang} />
          {result.kind === 'ready' && op?.current && command?.timecardOperationId === op.operationId && (
            <><p>{op.employeeName} · {dateText(op.startDate, ptoCopy(lang))} – {dateText(op.endDate, ptoCopy(lang))}</p>
            <button
              type="button"
              className="c-btn"
              onClick={() => void post()}
              disabled={busy}
              aria-busy={busy}
            >
              <BBusyLabel busy={busy} busyLabel={t.posting} indicator="dots">
                {t.post}
              </BBusyLabel>
            </button></>
          )}
        </CorpCard>
      )}
      {(selected || command) && (
        <CorpCard>
          <button
            type="button"
            className="c-btn c-btn--secondary"
            disabled={busy}
            onClick={() =>
              void refresh({operationId: command?.timecardOperationId ?? selected}, true)
            }
          >
            {busy ? t.pending : t.recover}
          </button>
          {missing && <p role="status">{t.notFound}</p>}
        </CorpCard>
      )}
    </SettingsPageB>
  );
}
