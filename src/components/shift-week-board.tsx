"use client";

import Link from "next/link";
import { createContext, useContext, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { CoverSheet } from "./cover-sheet";
import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus";
import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/ssr/UsersThree";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { formatTime, formatTimeRange, isAllDayRange, weekStartFor } from "@/lib/date-utils";
import { withRosterReturn } from "@/lib/scheduling/roster-return";
import { keepWhole } from "@/lib/keep-whole";
import { BAvatar, BChip } from "./owner-b/b-kit";
import type { BoardCell, BoardPerson, OpenSeat, ShiftBoard, UncoveredStretch } from "@/app/app/schedule/shift-board-model";
import { partOfShift } from "@/app/app/schedule/shift-times/shift-times-model";
import "./shift-week-board.css";

const words = {
  en: {
    shift: "Shift", other: "Other shifts", open: "Open", openSeat: "Open shift", findPeople: "Find people", byPerson: "By person",
    of: (have: number, need: number) => `${have} of ${need}`, needs: (n: number) => `Needs ${n}`,
    unfilled: (n: number) => n === 1 ? "1 shift went unfilled" : `${n} shifts went unfilled`,
    coverage: "Coverage this week", today: "Today",
    shifts: (n: number) => n === 1 ? "1 shift" : `${n} shifts`,
    openSeats: (n: number) => n === 1 ? "1 open shift" : `${n} open shifts`,
    nothing: "No shifts this day",
    openAria: (time: string, day: string, place: string, n: number) => `${n === 1 ? "1 open shift" : `${n} open shifts`}, ${time}, ${day}, ${place}. Find people`,
    names: { morning: "Morning", afternoon: "Afternoon", evening: "Evening" }, draft: "draft", locale: "en-US", setTimes: "Shift times",
    // Dec 2, 2026 (Jose): minutes inside a filled shift time that nobody works are a note on the day, not an open shift.
    uncovered: { close: (time: string) => `${time} uncovered at close`, open: (time: string) => `${time} uncovered at opening`,
      at: (time: string, range: string) => `${time} uncovered, ${range}`, several: (time: string, n: number) => `${time} uncovered at ${n} times` },
  },
  es: {
    shift: "Turno", other: "Otros turnos", open: "Libre", openSeat: "Turno disponible", findPeople: "Buscar personas", byPerson: "Por persona",
    of: (have: number, need: number) => `${have} de ${need}`, needs: (n: number) => `${n === 1 ? "Se necesita" : "Se necesitan"} ${n}`,
    unfilled: (n: number) => n === 1 ? "Quedó 1 turno sin cubrir" : `Quedaron ${n} turnos sin cubrir`,
    coverage: "Cobertura de esta semana", today: "Hoy",
    shifts: (n: number) => n === 1 ? "1 turno" : `${n} turnos`,
    openSeats: (n: number) => n === 1 ? "1 turno disponible" : `${n} turnos disponibles`,
    nothing: "No hay turnos este día",
    openAria: (time: string, day: string, place: string, n: number) => `${n === 1 ? "1 turno disponible" : `${n} turnos disponibles`}, ${time}, ${day}, ${place}. Buscar personas`,
    names: { morning: "Mañana", afternoon: "Tarde", evening: "Noche" }, draft: "borrador", locale: "es-PR", setTimes: "Horarios de turno",
    uncovered: { close: (time: string) => `${time} sin cubrir al cierre`, open: (time: string) => `${time} sin cubrir al abrir`,
      at: (time: string, range: string) => `${time} sin cubrir, ${range}`, several: (time: string, n: number) => `${time} sin cubrir en ${n} momentos` },
  },
} as const;
type Lang = keyof typeof words;

const esTimes = (text: string) => text.replace(/[   ]*\bAM\b/g, " a. m.").replace(/[   ]*\bPM\b/g, " p. m.");


/** The links each seat and person opens (the existing Find cover page and shift editor), with the roster to come back to. */
export type BoardLinks = { returnTo: string };
export const findHref = (seat: Pick<OpenSeat, "locationId" | "date" | "startTime" | "endTime">, returnTo: string) =>
  withRosterReturn(`/app/schedule/coverage?week=${weekStartFor(seat.date)}&date=${seat.date}&start=${seat.startTime}&end=${seat.endTime}&locationId=${encodeURIComponent(seat.locationId)}`, returnTo);
const editHref = (person: BoardPerson, returnTo: string) => withRosterReturn(`/app/schedule/edit?shiftId=${encodeURIComponent(person.shiftId)}`, returnTo);

function useWords() {
  const lang: Lang = usePortalLang() === "es" ? "es" : "en";
  const w = words[lang];
  const range = (start: string, end: string) => { const text = formatTimeRange(start, end); return lang === "es" ? (text === "All day" ? "Todo el día" : esTimes(text)) : text; };
  const day = (date: string, weekday: "short" | "long" = "short") => new Date(`${date}T12:00:00Z`).toLocaleDateString(w.locale, { weekday, timeZone: "UTC" });
  const shiftName = (start: string, end: string) => isAllDayRange(start, end) ? range(start, end) : w.names[partOfShift(start)];
  return { lang, w, range, day, shiftName, clock: (time: string) => lang === "es" ? esTimes(formatTime(time)) : formatTime(time) };
}

/** "15 min", "2 h", "1 h 15 min": a stretch's length, the same in both languages. */
const minutesText = (minutes: number) => { const h = Math.floor(minutes / 60), m = minutes % 60; return [h ? `${h} h` : "", m ? `${m} min` : ""].filter(Boolean).join(" "); };

/** Dec 2, 2026 (Jose): one quiet line for a filled shift time's uncovered minutes, "15 min uncovered at close". Several
 * stretches in one shift time are one line with their total. */
export function UncoveredNote({ stretches, place }: { stretches: readonly UncoveredStretch[]; place?: string }) {
  const { w, range } = useWords();
  const total = minutesText(stretches.reduce((sum, item) => sum + item.minutes, 0));
  const one = stretches.length === 1 ? stretches[0] : null;
  const text = !one ? w.uncovered.several(total, stretches.length) : one.edge === "close" ? w.uncovered.close(total)
    : one.edge === "open" ? w.uncovered.open(total) : w.uncovered.at(total, range(one.startTime, one.endTime));
  return <span className="swb-note">{place ? `${place}: ${text}` : text}</span>;
}

/** The uncovered-minutes notes on one day, across the board's shift times (phones' full week). */
export function DayUncoveredNotes({ board, date }: { board: ShiftBoard; date: string }) {
  const notes = board.locations.flatMap(location => location.rows.flatMap(row => {
    const cell = row.cells.find(item => item.date === date);
    return cell?.uncovered?.length ? [{ key: `${location.id}|${row.startTime}|${row.endTime}`, place: board.locations.length > 1 ? location.name : undefined, stretches: cell.uncovered }] : [];
  }));
  return notes.length ? <div className="swb-notes">{notes.map(note => <UncoveredNote key={note.key} stretches={note.stretches} place={note.place} />)}</div> : null;
}

/** Whether a tile shows its own hours: always on an "All day" or "Other shifts" row (`row` null or all day), and on a
 * shift-time row only when the person's hours differ from the row's (people are placed by best overlap). */
export function showsOwnHours(person: Pick<BoardPerson, "startTime" | "endTime">, row: { startTime: string; endTime: string } | null) {
  if (!row || isAllDayRange(row.startTime, row.endTime)) return true;
  return person.startTime.slice(0, 5) !== row.startTime.slice(0, 5) || person.endTime.slice(0, 5) !== row.endTime.slice(0, 5);
}

function Person({ person, date, placeName, returnTo, compact, row }: { person: BoardPerson; date: string; placeName: string; returnTo: string; compact?: boolean;
  /** The shift time the tile sits under; null on "Other shifts". Omitted: the tile shows no hours of its own. */ row?: { startTime: string; endTime: string } | null }) {
  const { w, lang, range, day } = useWords();
  const changed = lang === "es" ? "Cambiado" : "Changed";
  const first = person.name.split(/\s+/)[0] ?? person.name, short = compact ? `${first} ${person.name.split(/\s+/)[1]?.[0] ?? ""}.`.replace(/ \.$/, "") : person.name;
  // Finding 13 (Dec 2, 2026, Wave 2): a tile carries its own hours as a second line wherever the row doesn't already say
  // them ("All day", "Other shifts", or a person whose hours differ from the row's shift time).
  const hours = range(person.startTime, person.endTime);
  const ownHours = row !== undefined && showsOwnHours(person, row);
  // WCAG 2.5.3 Label in Name (Dec 2, 2026): the link is named by what it shows ("Ana R.", its hours when shown, then
  // "Changed"), and the full name, day, time, place and draft state follow as hidden words, so voice control can say what
  // it sees.
  const more = [...short === person.name ? [] : [person.name], day(date, "long"), ...ownHours ? [] : [hours], placeName];
  if (person.draft) more.push(w.draft);
  return <Link prefetch={false} className={`swb-p${person.draft ? " swb-p--draft" : ""}`} href={editHref(person, returnTo)} data-cover-shift={person.shiftId}>
    <BAvatar name={person.name} /><span className="swb-p__details"><span className="swb-p__name">{short}</span>
      {ownHours ? <span className="swb-p__time">{hours.split(" – ").map(part => keepWhole(part)).join("\u00a0– ")}</span> : null}
      {person.changed ? <BChip tone="amber">{changed}</BChip> : null}</span>
    <span className="b-sr">{`, ${more.join(", ")}`}</span></Link>;
}

function Seats({ cell, place, placeName, time, day, returnTo, compact }: { cell: BoardCell; place: string; placeName: string; time: { start: string; end: string; label: string }; day: string; returnTo: string; compact?: boolean }) {
  const { w } = useWords();
  const open = useContext(CoverOpen);
  if (!cell.open) return null;
  if (cell.ended) return <span className="swb-ended">{w.unfilled(cell.open)}</span>;
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => openCover(event, open, {
    locationId: place, placeName, date: cell.date, startTime: time.start, endTime: time.end, time: time.label, day,
  });
  return <Link prefetch={false} className="swb-open" onClick={onClick} href={findHref({ locationId: place, date: cell.date, startTime: time.start, endTime: time.end }, returnTo)}
    aria-label={w.openAria(time.label, day, placeName, cell.open)}>
    <PlusIcon weight="bold" aria-hidden="true" />{compact ? (cell.open > 1 ? `${cell.open} ${w.open.toLowerCase()}` : w.open) : `${w.openSeat}${cell.open > 1 ? ` × ${cell.open}` : ""} · ${w.findPeople}`}</Link>;
}

type OpenSeatInput = { locationId: string; placeName: string; date: string; startTime: string; endTime: string; time: string; day: string; returnSummary?: HTMLElement };
const CoverOpen = createContext<((seat: OpenSeatInput) => void) | null>(null);

function openCover(event: MouseEvent<HTMLAnchorElement>, open: ((seat: OpenSeatInput) => void) | null, seat: OpenSeatInput) {
  if (!open || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  event.currentTarget.focus({ preventScroll: true });
  const returnSummary = event.currentTarget.closest("details.swb-coverage")?.querySelector("summary") ?? undefined;
  open({ ...seat, returnSummary });
}

/** Who can cover (Nov 29, 2026): an open seat opens the sheet over the week; without script it opens Find cover. */
export function CoverHost({ weekStart, returnTo, children }: { weekStart: string; returnTo: string; children: ReactNode }) {
  const [seat, setSeat] = useState<OpenSeatInput | null>(null);
  const focusShiftAfterClose = useRef<{ shiftId: string; returnSummary?: HTMLElement; fallback?: Element | null } | null>(null);
  useLayoutEffect(() => {
    const handoff = focusShiftAfterClose.current;
    if (seat || !handoff) return;

    const active = document.activeElement;
    if (handoff.fallback && active !== handoff.fallback && active !== document.body) {
      focusShiftAfterClose.current = null;
      return;
    }

    const assigned = Array.from(document.querySelectorAll<HTMLAnchorElement>(`a[data-cover-shift="${CSS.escape(handoff.shiftId)}"]`))
      .find(link => link.getClientRects().length > 0);
    if (assigned) {
      focusShiftAfterClose.current = null;
      assigned.focus({ preventScroll: true });
      return;
    }

    // A seat in the weekly coverage list can be for a different day. If it
    // disappears, its summary keeps the owner in context while the board updates.
    if (active === document.body) {
      const summary = handoff.returnSummary;
      if (summary?.isConnected && summary.getClientRects().length) summary.focus();
      else document.getElementById("main-content")?.focus({ preventScroll: true });
    }
    handoff.fallback = document.activeElement;
  }, [children, seat]);

  function close(shiftId?: string) {
    focusShiftAfterClose.current = shiftId ? { shiftId, returnSummary: seat?.returnSummary } : null;
    setSeat(null);
  }
  return <CoverOpen.Provider value={setSeat}>{children}
    {seat ? <CoverSheet seat={{ weekStart, date: seat.date, locationId: seat.locationId, startTime: seat.startTime, endTime: seat.endTime }}
      title={`${seat.day} · ${seat.time}`} subtitle={seat.placeName} returnTo={returnTo} findHref={findHref(seat, returnTo)} onClose={close} /> : null}
  </CoverOpen.Provider>;
}

export function BoardCoverage({ board, returnTo, standalone }: { board: ShiftBoard; returnTo: string; standalone?: boolean }) {
  const { w, range } = useWords();
  const showCover = useContext(CoverOpen);
  const seats = board.open;
  if (!seats.length) return null;
  const dateFormat = new Intl.DateTimeFormat(w.locale, { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
  const link = (seat: OpenSeat, placeName: string) => {
    const day = dateFormat.format(new Date(`${seat.date}T12:00:00Z`));
    const time = range(seat.startTime, seat.endTime);
    return {
      day, time, href: findHref(seat, returnTo),
      name: w.openAria(time, day, placeName, seat.open),
      onClick: (event: MouseEvent<HTMLAnchorElement>) => openCover(event, showCover, { ...seat, placeName, day, time }),
    };
  };
  const totalSeats = seats.reduce((total, seat) => total + seat.open, 0);
  const byLocation = new Map<string, OpenSeat[]>();
  for (const seat of seats) {
    const group = byLocation.get(seat.locationId);
    if (group) group.push(seat);
    else byLocation.set(seat.locationId, [seat]);
  }
  return <details className={standalone ? "swb-coverage swb-coverage--card" : "swb-coverage"}>
    <summary className="swb-coverage__head">
      <span className="swb-coverage__icon"><UsersThreeIcon size={20} weight="bold" aria-hidden="true" /></span>
      <span className="swb-coverage__label"><strong>{w.coverage}</strong>
        <span>{w.shifts(seats.length)} · {w.openSeats(totalSeats)}</span></span>
      <CaretDownIcon className="swb-coverage__caret" size={16} weight="bold" aria-hidden="true" />
    </summary>
    <div className="swb-coverage__groups">
      {board.locations.map(location => {
        const group = byLocation.get(location.id);
        if (!group?.length) return null;
        return <div className="swb-coverage__group" key={location.id}>
          <div className="swb-coverage__group-title"><strong>{location.name}</strong><span>{w.shifts(group.length)}</span></div>
          <ul aria-label={location.name}>{group.map(seat => {
            const { day, time, href, name, onClick } = link(seat, location.name);
            return <li key={`${seat.date}|${seat.startTime}|${seat.endTime}`}><Link prefetch={false} className="swb-coverage__row" href={href} onClick={onClick} aria-label={name}>
              <span className="swb-coverage__label"><strong>{day}</strong><span>{time}</span></span>
              <span className="swb-coverage__action"><span>{w.openSeats(seat.open)}</span><CaretRightIcon size={16} weight="bold" aria-hidden="true" /></span>
            </Link></li>;
          })}</ul>
        </div>;
      })}
    </div>
  </details>;
}

/** Desktop: shift times as rows per location, days as columns. */
export function ShiftWeekGrid({ board, dates, today, returnTo, byPersonHref, weekStart }: { board: ShiftBoard; dates: readonly string[]; today: string; returnTo: string; byPersonHref: string; weekStart: string }) {
  const { w, range, day, shiftName } = useWords();
  return <CoverHost weekStart={weekStart} returnTo={returnTo}><div className="swb">
    <div className="swb__scroll"><table className="swb__grid" data-days={dates.length}>
      <thead><tr><th scope="col" className="swb__corner"><Link className="swb__switch" href={byPersonHref}>{w.byPerson}</Link></th>
        {dates.map(date => {
          const open = board.open.reduce((count, seat) => count + (seat.date === date ? seat.open : 0), 0);
          return <th key={date} scope="col" aria-current={date === today ? "date" : undefined}>
            {day(date)}<b className="c-num">{Number(date.slice(8))}</b>
            {date === today ? <span className="swb__today" aria-hidden="true">{w.today}</span> : null}
            {open ? <span className="swb__day-open">{w.openSeats(open)}</span> : null}
          </th>;
        })}</tr></thead>
      {board.locations.map(location => <tbody key={location.id}>
        <tr className="swb__loc"><th scope="rowgroup" colSpan={dates.length + 1}>{location.name}</th></tr>
        {location.rows.map(row => {
          const label = range(row.startTime, row.endTime), need = Math.max(...row.cells.map(cell => cell.need));
          return <tr key={`${row.startTime}|${row.endTime}`}>
            <th scope="row" className="swb__lab"><b>{shiftName(row.startTime, row.endTime)}</b>{isAllDayRange(row.startTime, row.endTime) ? null : <span>{label}</span>}{need ? <span>{w.needs(need)}</span> : null}</th>
            {row.cells.filter(cell => dates.includes(cell.date)).map(cell => <td key={cell.date} data-off={!cell.need && !cell.people.length || undefined}>
              <div className="swb__cell">{cell.people.map(person => <Person key={person.shiftId} person={person} date={cell.date} placeName={location.name} returnTo={returnTo} compact row={row} />)}
                <Seats cell={cell} place={location.id} placeName={location.name} day={day(cell.date, "long")} time={{ start: row.startTime, end: row.endTime, label }} returnTo={returnTo} compact />
                {cell.uncovered?.length ? <UncoveredNote stretches={cell.uncovered} /> : null}</div></td>)}
          </tr>;
        })}
        {location.other.some(cell => cell.people.length) ? <tr className="swb__other"><th scope="row" className="swb__lab"><b>{w.other}</b></th>
          {location.other.filter(cell => dates.includes(cell.date)).map(cell => <td key={cell.date}><div className="swb__cell">{cell.people.map(person => <Person key={person.shiftId} person={person} date={cell.date} placeName={location.name} returnTo={returnTo} compact row={null} />)}</div></td>)}</tr> : null}
      </tbody>)}
    </table></div>
    <BoardCoverage board={board} returnTo={returnTo} />
  </div></CoverHost>;
}

/** Phone: one day's shift times per location, each with its people and open seats. */
export function ShiftDayBoard({ board, date, returnTo }: { board: ShiftBoard; date: string; returnTo: string }) {
  const { w, range, day, shiftName } = useWords();
  const blocks = board.locations.map(location => {
    const rows = location.rows.map(row => ({ row, cell: row.cells.find(cell => cell.date === date)! })).filter(({ cell }) => cell && (cell.need || cell.people.length));
    const other = location.other.find(cell => cell.date === date);
    return { location, rows, other: other?.people.length ? other : null };
  }).filter(block => block.rows.length || block.other);
  if (!blocks.length) return <p className="b-state">{w.nothing}</p>;
  return <div className="swd">{blocks.map(({ location, rows, other }) => <section key={location.id} className="swd__loc" aria-label={location.name}>
    {board.locations.length > 1 ? <h3 className="swd__place">{location.name}</h3> : null}
    {rows.map(({ row, cell }) => { const label = range(row.startTime, row.endTime); return <div key={`${row.startTime}|${row.endTime}`} className="swd__shift">
      <div className="swd__h"><span>{isAllDayRange(row.startTime, row.endTime) ? label : `${shiftName(row.startTime, row.endTime)} · ${label}`}</span><span className="c-num">{w.of(cell.people.length, cell.need)}</span></div>
      <div className="swd__seats">{cell.people.map(person => <Person key={person.shiftId} person={person} date={date} placeName={location.name} returnTo={returnTo} row={row} />)}
        <Seats cell={cell} place={location.id} placeName={location.name} day={day(date, "long")} time={{ start: row.startTime, end: row.endTime, label }} returnTo={returnTo} /></div>
      {cell.uncovered?.length ? <UncoveredNote stretches={cell.uncovered} /> : null}
    </div>; })}
    {other ? <div className="swd__shift"><div className="swd__h"><span>{w.other}</span></div><div className="swd__seats">{other.people.map(person => <Person key={person.shiftId} person={person} date={date} placeName={location.name} returnTo={returnTo} row={null} />)}</div></div> : null}
  </section>)}</div>;
}
