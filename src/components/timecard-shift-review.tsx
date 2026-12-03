'use client';

import {useEffect, useRef, useState} from 'react';
import {absenceStatusText, scheduledAbsenceDuration, shiftAbsenceCopy} from '@/lib/timecards/shift-absence-copy';
import {TimecardAbsenceDecision} from './timecard-absence-decision';
import type {AbsenceDecision} from '@/lib/timecards/shift-absence';
import type {Timecard, TimecardShiftOutcome} from '@/lib/timecards/project';
import {DelegatedTimeCorrectionLink} from './delegated-time-correction-link';
import {TimecardAbsenceCheck} from './timecard-absence-check';
import {TIMECARDS_COPY, type TimecardsLang} from './timecards-copy';
import {formatClockTime} from '@/lib/date-utils';
import styles from './timecard-shift-review.module.css';

type Props = {
  card: Timecard;
  actorId: string;
  locations: readonly {id: string; name: string}[];
  initialShiftId?: string | null;
  locked: boolean;
  finalized: boolean;
  viewerIsOwner?: boolean;
  revision: number;
  sourceHash: string;
  onRefresh: () => Promise<void>;
  lang: TimecardsLang;
};

export function TimecardShiftReview({card, actorId, locations, initialShiftId, locked, finalized, viewerIsOwner, revision, sourceHash, onRefresh, lang}: Props) {
  const t = TIMECARDS_COPY[lang];
  const a = shiftAbsenceCopy[lang];
  const [choice, setChoice] = useState(initialShiftId);
  const [decision, setDecision] = useState<string|null>(null);
  const [receipt, setReceipt] = useState('');
  const receiptFocus = useRef<HTMLParagraphElement>(null);
  const trigger = useRef<HTMLButtonElement|null>(null);
  useEffect(() => {
    if (receipt) receiptFocus.current?.focus();
  },[receipt]);
  const outcomes = card.shiftOutcomes ?? [];
  const missing = outcomes.filter(shift => shift.status === 'UNRESOLVED');
  const excused = outcomes.filter(shift => shift.status === 'APPROVED_CALLOUT');
  const selected = missing.find(shift => shift.assignmentId === choice) ?? missing[0];
  const own = actorId === card.employeeId;
  const hasPending = card.issues.includes('pending_correction');
  const showActions = !locked && !finalized && !own;
  const showAbsenceAction = viewerIsOwner && showActions;
  const recorded = outcomes.filter(shift => shift.attendance && shift.status !== 'UNRESOLVED');
  const names = new Map(card.entries.map(entry => [entry.locationId, entry.locationName]));
  for (const location of locations) names.set(location.id, location.name);
  const day = new Intl.DateTimeFormat(t.locale, {weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'});
  const dateLabel = (shift: TimecardShiftOutcome) => day.format(new Date(shift.date + 'T12:00:00Z'));
  const siteLabel = (shift: TimecardShiftOutcome) => names.get(shift.locationId) ?? t.locationUnavailable;
  const shiftHours = (shift: TimecardShiftOutcome) => {
    const scheduled=shift.scheduled;
    if (!scheduled) return null;
    return `${formatClockTime(scheduled.startAt,scheduled.timeZone,t.locale)} – ${formatClockTime(scheduled.endAt,scheduled.timeZone,t.locale)}`;
  };
  const selectedSchedule = selected?.scheduled;
  const selectedHours = selected ? shiftHours(selected) : null;
  const inProgress = selectedSchedule && Date.parse(selectedSchedule.endAt)>Date.parse(card.observedAt);
  const dayCounts = new Map<string,number>();
  for (const shift of missing) dayCounts.set(shift.date,(dayCounts.get(shift.date) ?? 0) + 1);
  const dayIndexes = new Map<string,number>();
  const openDecision = (id: string, button: HTMLButtonElement) => {
    trigger.current = button;
    setReceipt('');
    setDecision(id);
  };
  const closeDecision = () => {
    setDecision(null);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const saved = async (action: AbsenceDecision['action']) => {
    setDecision(null);
    setReceipt(action === 'UNDO' ? a.undone : action === 'CONVERT' ? a.linked : a.saved);
    await onRefresh();
  };
  const form = (shift: TimecardShiftOutcome) => <TimecardAbsenceDecision key={shift.assignmentId}
    actorId={actorId} selection={{employeeId:card.employeeId, startDate:card.startDate, endDate:card.endDate,
      locationId:shift.locationId, assignmentId:shift.assignmentId}} shift={shift}
    expectedRevision={revision} expectedSourceHash={sourceHash} lang={lang} disabled={!showActions} readOnly={finalized}
    onClose={closeDecision} onRefresh={onRefresh} onSaved={saved}/>;
  return <>
    <p ref={receiptFocus} className={styles.receipt} role="status" tabIndex={-1}>{receipt}</p>
    {selected && <section className={styles.review} aria-labelledby="timecard-missing-heading">
      <div className={styles.intro}>
        <h3 id="timecard-missing-heading">{t.shiftsToCheck(missing.length)}</h3>
        <p>{finalized ? t.finalizedShiftReview : inProgress ? t.shiftInProgress(formatClockTime(selectedSchedule.endAt,selectedSchedule.timeZone,t.locale))
          : own ? t.ownShiftReview : t.checkShiftHours(card.employeeName, !card.entries.length)}</p>
      </div>
      <div className={styles.shift}>
        {missing.length > 1 ? <label className={styles.picker}>
          <span>{t.shiftToReview}</span>
          <select value={selected.assignmentId} onChange={event => {setChoice(event.target.value);setDecision(null);}}>
            {missing.map(shift => {
              const index = (dayIndexes.get(shift.date) ?? 0) + 1;
              dayIndexes.set(shift.date,index);
              const date = dateLabel(shift);
              const hours = shiftHours(shift);
              return <option key={shift.assignmentId} value={shift.assignmentId}>
                {hours ? `${date} · ${hours} · ${siteLabel(shift)}` : dayCounts.get(shift.date) === 1 ? date : t.sameDayShift(date,index,siteLabel(shift))}
              </option>;
            })}
          </select>
        </label> : <strong className={styles.shiftWhen}>
          <time dateTime={selected.date}>{dateLabel(selected)}</time>
          {selectedHours && <span>{selectedHours}</span>}
        </strong>}
        <span className={styles.site}>{siteLabel(selected)}</span>
      </div>
      {showActions && !inProgress && <div className={styles.actions} hidden={decision === selected.assignmentId}>
        <DelegatedTimeCorrectionLink className={styles.worked} employeeId={card.employeeId} period={card}
          origin="timecards" assignmentId={selected.assignmentId}>
          {hasPending ? t.checkWorkedHours : t.enterWorkedHours}
        </DelegatedTimeCorrectionLink>
        <TimecardAbsenceCheck key={selected.assignmentId} actorId={actorId} employeeId={card.employeeId} startDate={card.startDate} endDate={card.endDate}
          assignmentId={selected.assignmentId} locationId={selected.locationId} lang={lang}/>
        {selected.attendance?.conflict && <p>{selected.attendance.conflict === 'WORKED' ? a.workConflict : a.leaveConflict}</p>}
        {showAbsenceAction && <button type="button" className="b-btn b-btn--quiet" hidden={decision === selected.assignmentId}
          onClick={event => openDecision(selected.assignmentId,event.currentTarget)}>{selected.attendance?a.review:a.open}</button>}
      </div>}
      {viewerIsOwner && !finalized && !inProgress && decision === selected.assignmentId && form(selected)}
    </section>}
    {recorded.length > 0 && <section className={styles.review} aria-label={a.attendance}>
      <div className={styles.intro}><h3>{a.attendance}</h3></div>
      {recorded.map(shift => {
        const attendance = shift.attendance!;
        return <div className={styles.shift} key={shift.assignmentId}>
          <strong>{absenceStatusText(shift,lang,true)}</strong>
          <p>{dateLabel(shift)} · {formatClockTime(attendance.startAt,card.timeZone,t.locale)} – {formatClockTime(attendance.endAt,card.timeZone,t.locale)} · {siteLabel(shift)}</p>
          <p>{a.recorded(scheduledAbsenceDuration(attendance.startAt,attendance.endAt))}</p>
          {viewerIsOwner && !own && !locked && <button type="button" className="b-btn b-btn--quiet" hidden={decision === shift.assignmentId}
            onClick={event => openDecision(shift.assignmentId,event.currentTarget)}>{finalized?a.view:a.review}</button>}
          {viewerIsOwner && !own && decision === shift.assignmentId && form(shift)}
        </div>;
      })}
    </section>}
    {excused.length > 0 && <details className={styles.history}>
      <summary>{t.approvedCallouts(excused.length)}</summary>
      <ul>{excused.map(shift => <li key={shift.assignmentId}><time dateTime={shift.date}>{dateLabel(shift)}</time><span>{siteLabel(shift)}</span></li>)}</ul>
    </details>}
  </>;
}
