'use client';

import {useEffect, useId, useRef, useState, type FormEvent} from 'react';
import Link from 'next/link';
import {Temporal} from '@js-temporal/polyfill';
import {clockRange} from './employee-mobile/hours-model';
import {shiftAbsenceCopy} from '@/lib/timecards/shift-absence-copy';
import {parseShiftAbsenceDetail, parseShiftAbsenceResult, noticeChoices, type AbsenceDecision,
  type ShiftAbsenceDetail, type ShiftAbsenceCommand, type ShiftNotice, type ShiftAbsenceStatus} from '@/lib/timecards/shift-absence';
import type {AbsenceSelection} from '@/lib/timecards/absence-check';
import type {TimecardShiftOutcome} from '@/lib/timecards/project';
import styles from './timecard-shift-review.module.css';

const endpoint = '/api/timecards/shift-absence';

type Props = {
  actorId: string;
  selection: AbsenceSelection;
  shift: TimecardShiftOutcome;
  expectedRevision: number;
  expectedSourceHash: string;
  lang: 'en'|'es';
  disabled: boolean;
  readOnly?: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onSaved: (action: AbsenceDecision['action']) => Promise<void>;
};

export function TimecardAbsenceDecision({actorId, selection, shift, expectedRevision, expectedSourceHash, lang,
  disabled, readOnly = false, onClose, onRefresh, onSaved}: Props) {
  const t = shiftAbsenceCopy[lang];
  const noteId = useId();
  const errorId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const pending = useRef(false);
  const [detail,setDetail] = useState<ShiftAbsenceDetail|null>(null);
  const [failed,setFailed] = useState(false);
  const [notice,setNotice] = useState<ShiftNotice|''>('');
  const [noticeAt,setNoticeAt] = useState('');
  const [reason,setReason] = useState('');
  const [linking,setLinking] = useState(false);
  const [leaveId,setLeaveId] = useState('');
  const [saving,setSaving] = useState(false);
  const [attempt,setAttempt] = useState<ShiftAbsenceCommand|null>(null);
  const [error,setError] = useState<Exclude<ShiftAbsenceStatus,'saved'|'unavailable'>|'badTime'|null>(null);
  const query = new URLSearchParams(selection).toString();
  const requestHeaders = {'x-nevora-timecards':'1','x-nevora-actor':actorId};
  const active = !!shift.attendance;
  const isReadOnly = readOnly || detail?.readOnly === true;
  const canRecord = shift.status !== 'APPROVED_LEAVE' && shift.attendance?.conflict !== 'WORKED';
  const refreshNeeded = failed || error === 'conflict' || error === 'finalized' || error === 'leave_changed';

  useEffect(() => {
    heading.current?.focus();
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(endpoint+'?'+query,{cache:'no-store',credentials:'same-origin',signal:controller.signal,
          headers:{'x-nevora-timecards':'1','x-nevora-actor':actorId}});
        if (!response.ok) throw Error('Shift detail unavailable');
        const current = parseShiftAbsenceDetail(await response.json());
        if (controller.signal.aborted) return;
        setDetail(current);
        setNotice(current.notice ?? '');
        setReason(current.reason ?? '');
        if (current.noticeAt) {
          setNoticeAt(Temporal.Instant.from(current.noticeAt).toZonedDateTimeISO(current.timeZone)
            .toPlainDateTime().toString({smallestUnit:'minute'}));
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  },[actorId,query]);

  async function send(command: ShiftAbsenceCommand) {
    if (pending.current || disabled || isReadOnly) return;
    pending.current = true;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(endpoint,{method:'POST',cache:'no-store',credentials:'same-origin',
        headers:{...requestHeaders,'content-type':'application/json'},body:JSON.stringify(command)});
      const receipt = parseShiftAbsenceResult(await response.json(),command.operationId);
      if (response.ok && receipt.status === 'saved') {
        setAttempt(null);
        await onSaved(command.decision.action);
      } else if (response.status === 409 && receipt.status !== 'saved' && receipt.status !== 'unavailable') {
        setAttempt(null);
        setError(receipt.status);
      } else {
        setAttempt(command);
      }
    } catch {
      setAttempt(command);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  function begin(decision: AbsenceDecision) {
    if (attempt || refreshNeeded) return;
    void send({...selection,expectedRevision,expectedSourceHash,operationId:crypto.randomUUID(),decision});
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (linking) {
      if (leaveId) begin({action:'CONVERT',leaveId});
      return;
    }
    if (!notice || !reason.trim() || !detail || !canRecord) return;
    let date: string|null = null;
    if (notice === 'RECEIVED' && noticeAt) {
      try {
        const value = Temporal.PlainDateTime.from(noticeAt).toZonedDateTime(detail.timeZone,{disambiguation:'reject'}).toInstant();
        if (Temporal.Instant.compare(value,Temporal.Now.instant()) > 0) throw Error('Notice cannot be in the future');
        date = value.toString();
      } catch {
        setError('badTime');
        return;
      }
    }
    begin({action:'RECORD',notice,noticeAt:date,reason:reason.trim()});
  }

  const title = isReadOnly ? t.view : active ? t.review : t.open;
  const locked = saving || disabled || !!attempt || refreshNeeded;
  return <section className={styles.decision} aria-label={title} onKeyDown={event => {
    if (event.key === 'Escape' && !saving && !(event.target instanceof HTMLSelectElement)) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  }}>
    <h4 ref={heading} tabIndex={-1}>{title}</h4>
    {!detail && !failed && <p role="status">{t.load}</p>}
    {detail && <p>{clockRange(detail.startAt,detail.endAt,detail.timeZone,lang)}</p>}
    {isReadOnly ? <>
      {detail && <AbsenceRecord detail={detail} lang={lang}/>}
      {failed && <p role="alert">{t.unavailable}</p>}
      <button type="button" className="b-btn b-btn--quiet" onClick={onClose}>{t.close}</button>
    </> : <form onSubmit={submit}>
      {detail && (active || detail.leave.length>0) && <div className={styles.decisionActions}>
        {active && <button type="button" className="b-btn b-btn--quiet" disabled={locked} onClick={() => begin({action:'UNDO'})}>{t.undo}</button>}
        {shift.attendance?.conflict !== 'WORKED' && <button type="button" className="b-btn b-btn--quiet" disabled={locked}
          aria-expanded={linking} onClick={() => setLinking(value => !value)}>{t.link}</button>}
      </div>}
      {detail && (linking ? <>
        {detail.leave.length ? <label><span>{t.approved}</span>
          <select required value={leaveId} disabled={locked} onChange={event => setLeaveId(event.target.value)}>
            <option value="">{t.selectLeave}</option>
            {detail.leave.map(leave => <option key={leave.id} value={leave.id}>{t[leave.kind]}</option>)}
          </select></label> : <p>{t.noLeave} <Link href="/app/requests/hub">{t.requests}</Link></p>}
      </> : canRecord && <>
        <label><span>{t.notice}</span><select required value={notice} disabled={locked}
          onChange={event => setNotice(event.target.value as ShiftNotice|'')}>
          <option value="">{t.choose}</option>
          {noticeChoices.map(choice => <option key={choice} value={choice}>{t[choice]}</option>)}
        </select></label>
        {notice === 'RECEIVED' && <label><span>{t.noticeAt}</span><input type="datetime-local" value={noticeAt} disabled={locked} autoComplete="off"
          aria-invalid={error === 'badTime' || undefined} aria-describedby={error === 'badTime' ? errorId : undefined}
          onChange={event => {setNoticeAt(event.target.value);setError(null);}}/></label>}
        <label><span>{t.reason}</span><input required type="text" value={reason} maxLength={500} disabled={locked}
          autoComplete="off" autoCapitalize="sentences" aria-describedby={noteId}
          onChange={event => setReason(event.target.value)}/></label>
        <p id={noteId}>{t.privateNote}</p>
      </>)}
      {saving && <p role="status">{t.saving}</p>}
      {error && <p id={errorId} role="alert">{t[error]}</p>}
      {failed && <p role="alert">{t.unavailable}</p>}
      {attempt && !saving && <p role="alert">{t.uncertain}</p>}
      <div className={styles.decisionActions}>
        {attempt && <button type="button" className="b-btn b-btn--teal" disabled={saving||disabled} onClick={() => void send(attempt)}>{t.retry}</button>}
        {refreshNeeded && <button type="button" className="b-btn b-btn--quiet" onClick={() => {onClose();void onRefresh();}}>{t.refresh}</button>}
        {detail && !attempt && !refreshNeeded && (linking ? detail.leave.length > 0 : canRecord) &&
          <button className="b-btn b-btn--teal" type="submit" disabled={locked || (linking ? !leaveId : !notice || !reason.trim())}>
            {linking?t.saveLinked:active?t.edit:t.save}
          </button>}
        <button type="button" className="b-btn b-btn--quiet" disabled={saving} onClick={onClose}>{t.cancel}</button>
      </div>
    </form>}
  </section>;
}

export function AbsenceRecord({detail,lang}:{detail:ShiftAbsenceDetail;lang:'en'|'es'}) {
  const t=shiftAbsenceCopy[lang];
  return <dl className={styles.record}>
    <dt>{t.notice}</dt><dd>{detail.notice ? t[detail.notice] : '—'}</dd>
    {detail.noticeAt && <><dt>{t.recordedNoticeAt}</dt><dd><time dateTime={detail.noticeAt}>{new Intl.DateTimeFormat(lang==='es'?'es-PR':'en-US',
      {dateStyle:'medium',timeStyle:'short',timeZone:detail.timeZone}).format(new Date(detail.noticeAt))}</time></dd></>}
    <dt>{t.reason}</dt><dd>{detail.reason ?? '—'}</dd>
  </dl>;
}
