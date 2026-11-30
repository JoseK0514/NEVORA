'use client';

import {useState} from 'react';
import type {Timecard, TimecardShiftOutcome} from '@/lib/timecards/project';
import {DelegatedTimeCorrectionLink} from './delegated-time-correction-link';
import {TimecardAbsenceCheck} from './timecard-absence-check';
import {TIMECARDS_COPY, type TimecardsLang} from './timecards-copy';
import styles from './timecard-shift-review.module.css';

type Props = {
  card: Timecard;
  actorId: string;
  locations: readonly {id: string; name: string}[];
  initialShiftId?: string | null;
  locked: boolean;
  finalized: boolean;
  lang: TimecardsLang;
};

export function TimecardShiftReview({card, actorId, locations, initialShiftId, locked, finalized, lang}: Props) {
  const t = TIMECARDS_COPY[lang];
  const [choice, setChoice] = useState(initialShiftId);
  const outcomes = card.shiftOutcomes ?? [];
  const missing = outcomes.filter(shift => shift.status === 'UNRESOLVED');
  const excused = outcomes.filter(shift => shift.status === 'APPROVED_CALLOUT');
  const selected = missing.find(shift => shift.assignmentId === choice) ?? missing[0];
  const own = actorId === card.employeeId;
  const hasPending = card.issues.includes('pending_correction');
  const showActions = !locked && !finalized && !own;
  const names = new Map(card.entries.map(entry => [entry.locationId, entry.locationName]));
  for (const location of locations) names.set(location.id, location.name);
  const day = new Intl.DateTimeFormat(t.locale, {weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'});
  const dateLabel = (shift: TimecardShiftOutcome) => day.format(new Date(shift.date + 'T12:00:00Z'));
  const siteLabel = (shift: TimecardShiftOutcome) => names.get(shift.locationId) ?? t.locationUnavailable;
  const dayCounts = new Map<string,number>();
  for (const shift of missing) dayCounts.set(shift.date,(dayCounts.get(shift.date) ?? 0) + 1);
  const dayIndexes = new Map<string,number>();
  return <>
    {selected && <section className={styles.review} aria-labelledby="timecard-missing-heading">
      <div className={styles.intro}>
        <h3 id="timecard-missing-heading">{t.shiftsToCheck(missing.length)}</h3>
        <p>{finalized ? t.finalizedShiftReview : own ? t.ownShiftReview : t.checkShiftHours(card.employeeName, !card.entries.length)}</p>
      </div>
      <div className={styles.shift}>
        {missing.length > 1 ? <label className={styles.picker}>
          <span>{t.shiftToReview}</span>
          <select value={selected.assignmentId} onChange={event => setChoice(event.target.value)}>
            {missing.map(shift => {
              const index = (dayIndexes.get(shift.date) ?? 0) + 1;
              dayIndexes.set(shift.date,index);
              const date = dateLabel(shift);
              return <option key={shift.assignmentId} value={shift.assignmentId}>
                {dayCounts.get(shift.date) === 1 ? date : t.sameDayShift(date,index,siteLabel(shift))}
              </option>;
            })}
          </select>
        </label> : <strong><time dateTime={selected.date}>{dateLabel(selected)}</time></strong>}
        <span className={styles.site}>{siteLabel(selected)}</span>
      </div>
      {showActions && <div className={styles.actions}>
        <DelegatedTimeCorrectionLink className={styles.worked} employeeId={card.employeeId} period={card}
          origin="timecards" assignmentId={selected.assignmentId}>
          {hasPending ? t.checkWorkedHours : t.enterWorkedHours}
        </DelegatedTimeCorrectionLink>
        <TimecardAbsenceCheck key={selected.assignmentId} actorId={actorId} employeeId={card.employeeId} startDate={card.startDate} endDate={card.endDate}
          assignmentId={selected.assignmentId} locationId={selected.locationId} lang={lang}/>
      </div>}
    </section>}
    {excused.length > 0 && <details className={styles.history}>
      <summary>{t.approvedCallouts(excused.length)}</summary>
      <ul>{excused.map(shift => <li key={shift.assignmentId}><time dateTime={shift.date}>{dateLabel(shift)}</time><span>{siteLabel(shift)}</span></li>)}</ul>
    </details>}
  </>;
}
