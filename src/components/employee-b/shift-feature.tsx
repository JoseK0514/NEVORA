'use client';

import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import Link from 'next/link';
import {CalendarPlusIcon} from '@phosphor-icons/react/dist/ssr/CalendarPlus';
import {CaretRightIcon} from '@phosphor-icons/react/dist/ssr/CaretRight';
import {BFeatureCard, BLiveNow} from '../owner-b/b-feature';
import {BNote, compactRange} from '../owner-b/b-kit';
import type {HomeSnapshot, PublishedAssignment} from '../../lib/employee-home/types';
import type {ShiftCoworkersRead} from '../../lib/data/employee-shift-coworkers.server';
import {keepWhole} from '../../lib/keep-whole';
import {businessDate, dayWord} from '../employee-home-quiet';
import {AssignmentAddress} from './assignment-address';
import {LOCALE, type FormatLang} from './es-format';
import {wallTime} from './parts';
import {featureCopy} from './feature-copy';
import {ShiftDial, DialCountdown, DialDay, countdown, durationText, nowOnDial, wallClock} from './shift-dial';
import {downloadIcs, shiftIcs} from './shift-ics';
import {loadShiftCoworkers} from './coworkers-action';
import './shift-feature.css';

/* Employee Home's one feature card (Jose, Dec 8, 2026: the green dashboard replaces the white dial card; the iPhone's
 * NextShiftCard). Top to bottom: the header with the relative day or "Now"; the dial beside Starts, Ends, the day and
 * length, the role and place; a hairline; who works with you; the not-yet-published note; the clock-in line; and the
 * card's foot, Add to calendar and Shift details. */

const utcDay = (date: string) => new Date(`${date}T12:00:00Z`);
const day = (date: string, lang: FormatLang, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALE[lang], {timeZone: 'UTC', ...options}).format(utcDay(date));
const hours = (minutes: number) => { const h = Math.round(minutes / 6) / 10; return Number.isInteger(h) ? String(h) : h.toFixed(1); };
const upper = (word: string) => word.charAt(0).toLocaleUpperCase() + word.slice(1);

/** Now, starting at the read's own time (so the server's markup and the first paint agree), then the device clock every
 * 30 seconds. */
function useNow(observedAt: string) {
  const [now, setNow] = useState(() => Date.parse(observedAt));
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0), timer = window.setInterval(tick, 30_000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, []);
  return now;
}

type Coworkers = {shiftId: string | null; read: Extract<ShiftCoworkersRead, {state: 'ready'}> | null; failed: false | 'offline' | 'failed'; loading: boolean};
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
async function readCoworkers(shiftId: string): Promise<ShiftCoworkersRead | null> {
  if (offline()) return null;
  try { return await loadShiftCoworkers(shiftId); } catch { return null; }
}

/** Who else works there during the shift, read once per shift; a failed refresh keeps what was shown. */
function useCoworkers(shiftId: string) {
  const [state, setState] = useState<Coworkers>({shiftId: null, read: null, failed: false, loading: true});
  const asked = useRef(shiftId);
  const settle = useCallback((id: string, read: ShiftCoworkersRead | null) => {
    if (asked.current !== id) return;
    setState(previous => {
      const kept = previous.shiftId === id ? previous.read : null;
      return read?.state === 'ready' ? {shiftId: id, read, failed: false, loading: false} : {shiftId: id, read: kept, failed: offline() ? 'offline' : 'failed', loading: false};
    });
  }, []);
  useEffect(() => {
    asked.current = shiftId;
    void readCoworkers(shiftId).then(read => settle(shiftId, read));
  }, [shiftId, settle]);
  const retry = useCallback(async () => {
    setState(previous => ({...previous, shiftId, loading: true}));
    settle(shiftId, await readCoworkers(shiftId));
  }, [shiftId, settle]);
  const view = state.shiftId === shiftId ? state : {shiftId, read: null, failed: false as const, loading: true};
  return {...view, retry};
}

function CoworkersList({shift, lang}: {shift: PublishedAssignment; lang: FormatLang}) {
  const t = featureCopy(lang);
  const {read, failed, loading, retry} = useCoworkers(shift.shiftId);
  const retryLine = (words: string) => <div className="eb-fe__retry" role="status">
    <span>{words}</span>
    <button type="button" className="b-btn b-btn--quiet eb-fe__again" onClick={() => void retry()} aria-label={t.tryAgainCoworkers} aria-busy={loading || undefined} disabled={loading}>{t.tryAgain}</button>
  </div>;
  return <div className="eb-fe__people" role="group" aria-labelledby={`eb-fe-people-${shift.shiftId}`}>
    <h3 className="eb-fe__cap" id={`eb-fe-people-${shift.shiftId}`}>{t.workingWithYou}</h3>
    {read ? <>
      {read.coworkers.length ? <ul className="eb-fe__list">{read.coworkers.map((person, index) => <li key={index}>
        <span className="eb-fe__who"><span className="eb-fe__name">{person.name}</span>{person.positionName ? <span className="eb-fe__role">{person.positionName}</span> : null}</span>
        <span className="eb-fe__hours">{keepWhole(compactRange(`${wallTime(person.startTime, lang)} – ${wallTime(person.endTime, lang)}`))}</span>
      </li>)}</ul> : <p className="eb-fe__line">{t.nobodyElse(shift.locationLabel)}</p>}
      {read.more ? <p className="eb-fe__more">{t.moreCoworkers}</p> : null}
      {failed ? retryLine(t.coworkersStale) : null}
    </> : failed ? retryLine(failed === 'offline' ? t.coworkersOffline : t.coworkersFailed)
      : <div className="eb-fe__bones" role="status"><span className="b-sr">{t.coworkersLoading}</span><span className="b-feature__bone" aria-hidden="true"/><span className="b-feature__bone" aria-hidden="true"/></div>}
  </div>;
}

export function ShiftFeature({snapshot, lang, clockLine, note, unchecked, clockText, detailsLabel, detailsFor}: {
  snapshot: HomeSnapshot; lang: FormatLang;
  /** The clock-in line (Time's live state), built by Home with Time's words. */
  clockLine: ReactNode;
  /** "Not published yet at …", when some of the person's places haven't published. */
  note?: string | null;
  /** The schedule couldn't be checked. */
  unchecked: string;
  /** An instant as Home's one clock format ("7:02 AM", "7:02 a. m."). */
  clockText: (at: string) => string;
  detailsLabel: string; detailsFor: (day: string) => string;
}) {
  const t = featureCopy(lang), zone = snapshot.timeZone;
  const live = snapshot.currentShift, shift = live ?? snapshot.nextShift;
  const now = useNow(snapshot.observedAt);
  const notePart = note ? <BNote>{note}</BNote> : null;
  if (snapshot.publicationState === 'unavailable') return <BFeatureCard id="b-home-shift" title={t.nextShift}>
    <p className="b-state" role="status">{unchecked}</p>
  </BFeatureCard>;
  if (!shift) return <BFeatureCard id="b-home-shift" title={t.nextShift}>
    <div className="eb-fe__empty"><p className="eb-fe__empty-t">{t.noUpcomingTitle}</p><p className="eb-fe__line">{t.noUpcomingLine}</p>{notePart}</div>
    <div className="b-feature__foot"><Link href="/app/schedule">{t.viewSchedule}<CaretRightIcon size={16} weight="bold" aria-hidden="true"/></Link></div>
  </BFeatureCard>;

  const start = wallClock(shift.startAt, zone), end = wallClock(shift.endAt, zone);
  const left = countdown(live ? shift.endAt : shift.startAt, now);
  const spoken = left ? (live ? t.endsInSpoken : t.startsInSpoken)(durationText(left)) : null;
  const centre = left ? <DialCountdown caption={live ? t.endsIn : t.startsIn} left={left}/>
    : <DialDay weekday={day(shift.date, lang, {weekday: 'short'}).replace(/\.$/, '')} day={String(Number(shift.date.slice(8)))}/>;
  const endsLater = businessDate(shift.endAt, zone) !== shift.date;
  const minutes = Math.round((Date.parse(shift.endAt) - Date.parse(shift.startAt)) / 60_000);
  const dayLine = [day(shift.date, lang, {weekday: 'short', month: 'short', day: 'numeric'}), minutes > 0 ? `${hours(minutes)} h` : null].filter(Boolean).join(' · ');
  const where = [shift.positionLabel, shift.locationLabel].filter(Boolean).join(' · ');
  const href = `/app/schedule?week=${encodeURIComponent(shift.weekStart)}&day=${encodeURIComponent(shift.date)}&shift=${encodeURIComponent(shift.shiftId)}`;
  const shortDay = day(shift.date, lang, {weekday: 'short', month: 'short', day: 'numeric'});
  const addToCalendar = () => downloadIcs(shiftIcs({startAt: shift.startAt, endAt: shift.endAt, title: t.calendarTitle(shift.locationLabel),
    location: shift.locationAddress?.trim() || shift.locationLabel, uid: `${shift.shiftId}-${shift.assignmentEpisodeId}`}), `nevora-shift-${shift.date}.ics`);

  return <BFeatureCard id="b-home-shift" title={live ? t.onShiftNow : t.nextShift}
    trailing={live ? <BLiveNow>{t.now}</BLiveNow> : <span className="eb-fe__when">{upper(dayWord(shift, snapshot, lang))}</span>}>
    <div className="eb-fe__top">
      <ShiftDial start={start} end={end} now={nowOnDial(shift.startAt, shift.endAt, now, zone)} centre={centre}/>
      <div className="eb-fe__facts">
        {spoken ? <p className="b-sr">{spoken}</p> : null}
        <p className="eb-fe__time"><span className="eb-fe__cap">{t.starts}</span><time dateTime={shift.startAt}>{keepWhole(clockText(shift.startAt))}</time></p>
        <p className="eb-fe__time"><span className="eb-fe__cap">{t.ends}</span><span><time dateTime={shift.endAt}>{keepWhole(clockText(shift.endAt))}</time>{endsLater ? <span className="eb-fe__next"> · {t.nextDay}</span> : null}</span></p>
        <p className="eb-fe__day">{dayLine}</p>
        {where ? <p className="eb-fe__where">{where}</p> : null}
        <AssignmentAddress address={shift.locationAddress}/>
        {shift.designatedLead ? <p className="eb-fe__lead">{t.leadForShift}</p> : null}
      </div>
    </div>
    <hr className="b-feature__rule"/>
    <div className="eb-fe__mid">
      <CoworkersList shift={shift} lang={lang}/>
      {notePart}
      {clockLine}
    </div>
    <div className="b-feature__foot">
      <button type="button" onClick={addToCalendar} aria-label={t.addToCalendarFor(shortDay)}><CalendarPlusIcon size={18} weight="bold" aria-hidden="true"/>{t.addToCalendar}</button>
      <Link href={href} aria-label={detailsFor(shortDay)}>{detailsLabel}<CaretRightIcon size={16} weight="bold" aria-hidden="true"/></Link>
    </div>
  </BFeatureCard>;
}
