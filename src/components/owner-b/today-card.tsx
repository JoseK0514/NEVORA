"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import {useState, useTransition} from "react";
import {CaretRightIcon} from "@phosphor-icons/react/dist/ssr/CaretRight";
import type {Today} from "@/lib/today/project";
import type {ClockMonitorEmployee} from "@/lib/time-clock";
import {BFeatureCard, BLiveNow} from "./b-feature";
import {StaffingInspection, type StaffSelection} from "./staffing-inspection";
import {TODAY_COPY, facesNote, initials, needingLook, nextShiftsText, nextStart, orderedToday, problemText, spokenToday, todayState, unscheduledCount, whenText, working, type TodayLang} from "./today-words";
import "./today-card.css";

/* Owner Home's Today card (Jose, Dec 8, 2026: mock v2, Direction B; the iPhone's OwnerTodayCard). One verdict in large
 * type ("2 / 4 clocked in"), the faces of who's on today ringed by where they stand, then only the one problem worth a
 * look, which opens that person's sheet (Find someone to cover, then Call). The full list is one tap away on Schedule's
 * day view. Same deep teal as Employee's Next shift card. Replaces On now and the two-hour chart (plan D2). */

const SHOWN = 4;

function Skeleton({lang}: {lang: TodayLang}) {
  return <BFeatureCard id="b-home-on" label={TODAY_COPY[lang].loading} busy>
    <div className="ow-today__bones" aria-hidden="true">
      <span className="b-feature__bone" style={{width: 70, height: 16}}/>
      <div className="ow-today__verdict"><span className="ow-today__fig"><span className="b-feature__bone" style={{width: 96, height: 40}}/><span className="b-feature__bone" style={{width: 120, height: 13}}/></span>
        <span className="ow-today__faces">{[0, 1, 2, 3].map(index => <span key={index} className="ow-face ow-face--bone"/>)}</span></div>
      <span className="b-feature__bone" style={{width: 220, height: 14}}/>
    </div>
    <span className="b-sr" role="status">{TODAY_COPY[lang].loading}</span>
  </BFeatureCard>;
}

function Problem({offline, onRetry, lang}: {offline: boolean; onRetry?: () => unknown; lang: TodayLang}) {
  const c = TODAY_COPY[lang], router = useRouter();
  const [pending, start] = useTransition();
  return <BFeatureCard id="b-home-on" title={c.today}>
    <div className="ow-today__quiet" role="status"><p className="ow-today__qt">{offline ? c.offline : c.failed}</p><p className="ow-today__ql">{offline ? c.offlineLine : c.failedLine}</p></div>
    <div className="b-feature__foot"><button type="button" aria-busy={pending || undefined} disabled={pending}
      onClick={() => start(async () => { await (onRetry ? onRetry() : router.refresh()); })}>{pending ? c.tryingAgain : c.tryAgain}</button></div>
  </BFeatureCard>;
}

export function TodayCard({today, open, offline, lang, dayHref, nextShiftDay, onRetry, listedElsewhere}: {
  /** Home's Today read; null or undefined while it loads. */
  today: Today | null | undefined;
  /** The clock-in monitor, for the person's sheet (who is on the clock without a shift). */
  open: ClockMonitorEmployee[] | null;
  offline: boolean; lang: TodayLang;
  /** Today on Schedule's day view. */
  dayHref: string;
  /** The next day with shifts, for a day with none. */
  nextShiftDay?: string | null;
  onRetry?: () => unknown;
  /** Shift IDs Things to do already lists (who hasn't clocked in), so the alert doesn't say them again. */
  listedElsewhere?: readonly string[];
}) {
  const c = TODAY_COPY[lang];
  const [selection, setSelection] = useState<StaffSelection | null>(null);
  if (!today) return offline ? <Problem offline onRetry={onRetry} lang={lang}/> : <Skeleton lang={lang}/>;
  if (today.state !== "ready") return <Problem offline={offline} onRetry={onRetry} lang={lang}/>;

  const zone = today.timeZone;
  // Who is on the clock: Today's count, or the clock-in monitor's people when it sees more (a punch with no shift).
  const onClock = Math.max(today.counts.clockedIn, new Set((open ?? []).map(person => person.employeeId)).size);
  // No shifts today: the quiet line, never a row of zeros; someone on the clock anyway is said in words (review, Dec 9).
  const empty = !today.shifts.length;
  const list = orderedToday(today.shifts), on = today.shifts.filter(working).length;
  const next = nextStart(today, lang), note = facesNote(today, lang);
  const look = needingLook(today, new Set(listedElsewhere)), first = look[0], others = look.length - 1, extra = unscheduledCount(today, onClock);
  return <BFeatureCard id="b-home-on" title={c.today} trailing={onClock > 0 ? <BLiveNow>{c.now}</BLiveNow> : undefined}>
    {empty ? <div className="ow-today__quiet"><p className="ow-today__qt">{c.noShifts}</p><p className="ow-today__ql">{onClock ? c.onClockNoShifts(onClock) : nextShiftDay ? nextShiftsText(nextShiftDay, lang) : c.publishHint}</p></div>
      : <Link className="ow-today__verdict ow-today__hit" href={dayHref} aria-label={`${spokenToday(today, lang)} ${c.opensToday}.`}>
        <span className="ow-today__fig" aria-hidden="true">
          <span className="ow-today__n"><b>{on}</b><span>{` / ${today.shifts.length}`}</span></span>
          <span className="ow-today__l">{c.clockedIn}</span>
          {next ? <span className="ow-today__next">{next}</span> : null}
        </span>
        <span className="ow-today__who" aria-hidden="true">
          <span className="ow-today__faces">{list.slice(0, SHOWN).map(shift => <span key={shift.id} className="ow-face" data-state={todayState(shift)}>{initials(shift.employeeName)}</span>)}
            {list.length > SHOWN ? <span className="ow-today__plus">+{list.length - SHOWN}</span> : null}</span>
          {note ? <span className="ow-today__note">{note}</span> : null}
        </span>
      </Link>}
    {!empty && first ? <><hr className="b-feature__rule"/>
      <button type="button" className="ow-today__alert ow-today__hit" onClick={() => setSelection({employeeId: first.employeeId})}>
        <span className="ow-today__dot" aria-hidden="true"/>
        <span className="ow-today__at"><span className="ow-today__pt">{problemText(first, lang)}</span>
          <span className="ow-today__pl">{[whenText(first, zone, lang), others > 0 ? c.moreNeedLook(others) : null].filter(Boolean).join(" · ")}</span></span>
      </button></> : null}
    {!empty && extra ? <p className="ow-today__extra">{c.unscheduled(extra)}</p> : null}
    <div className="b-feature__foot"><Link href={dayHref}>{empty ? c.openSchedule : c.seeToday}<CaretRightIcon size={16} weight="bold" aria-hidden="true"/></Link></div>
    <StaffingInspection selection={selection} onSelect={setSelection} onClose={() => setSelection(null)} shifts={[...today.shifts, ...today.missed.filter(shift => !today.shifts.some(listed => listed.id === shift.id))]} open={open ?? []} timeZone={zone} lang={lang}/>
  </BFeatureCard>;
}
