"use client";

import Link from "next/link";
import { createContext, useContext, useState, type MouseEvent, type ReactNode } from "react";
import { CoverSheet } from "./cover-sheet";
import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { formatTime, formatTimeRange, isAllDayRange, weekStartFor } from "@/lib/date-utils";
import { withRosterReturn } from "@/lib/scheduling/roster-return";
import { BAvatar } from "./owner-b/b-kit";
import type { BoardCell, BoardPerson, OpenSeat, ShiftBoard } from "@/app/app/schedule/shift-board-model";
import { partOfShift } from "@/app/app/schedule/shift-times/shift-times-model";
import "./shift-week-board.css";

const words = {
  en: {
    shift: "Shift", other: "Other shifts", open: "Open", openSeat: "Open seat", findPeople: "Find people", byPerson: "By person",
    of: (have: number, need: number) => `${have} of ${need}`, person: (n: number) => n === 1 ? "1 person" : `${n} people`,
    chooseShift: "Choose a shift", unfilled: (n: number) => n === 1 ? "1 seat was unfilled" : `${n} seats were unfilled`,
    stillNeed: (n: number) => n === 1 ? "1 shift still needs people" : `${n} shifts still need people`, more: (n: number) => `+${n} more`,
    at: (day: string, time: string, place: string) => `${day} ${time} at ${place}`, nothing: "No shifts this day",
    openAria: (time: string, day: string, place: string, n: number) => `${n === 1 ? "1 open seat" : `${n} open seats`}, ${time}, ${day}, ${place}. Find people`,
    names: { morning: "Morning", afternoon: "Afternoon", evening: "Evening" }, draft: "draft", locale: "en-US", setTimes: "Shift times",
  },
  es: {
    shift: "Turno", other: "Otros turnos", open: "Libre", openSeat: "Puesto libre", findPeople: "Buscar personas", byPerson: "Por persona",
    of: (have: number, need: number) => `${have} de ${need}`, person: (n: number) => n === 1 ? "1 persona" : `${n} personas`,
    chooseShift: "Elegir un turno", unfilled: (n: number) => n === 1 ? "Quedó 1 puesto sin cubrir" : `Quedaron ${n} puestos sin cubrir`,
    stillNeed: (n: number) => n === 1 ? "Falta gente en 1 turno" : `Falta gente en ${n} turnos`, more: (n: number) => `y ${n} más`,
    at: (day: string, time: string, place: string) => `${day} ${time} en ${place}`, nothing: "No hay turnos este día",
    openAria: (time: string, day: string, place: string, n: number) => `${n === 1 ? "1 puesto libre" : `${n} puestos libres`}, ${time}, ${day}, ${place}. Buscar personas`,
    names: { morning: "Mañana", afternoon: "Tarde", evening: "Noche" }, draft: "borrador", locale: "es-PR", setTimes: "Horarios de turno",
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

function Person({ person, returnTo, compact }: { person: BoardPerson; returnTo: string; compact?: boolean }) {
  const { w } = useWords();
  const first = person.name.split(/\s+/)[0] ?? person.name, short = compact ? `${first} ${person.name.split(/\s+/)[1]?.[0] ?? ""}.`.replace(/ \.$/, "") : person.name;
  return <Link prefetch={false} className={`swb-p${person.draft ? " swb-p--draft" : ""}`} href={editHref(person, returnTo)} aria-label={`${person.name}${person.draft ? `, ${w.draft}` : ""}`}>
    <BAvatar name={person.name} /><span>{short}</span></Link>;
}

function Seats({ cell, place, placeName, time, day, returnTo, compact }: { cell: BoardCell; place: string; placeName: string; time: { start: string; end: string; label: string }; day: string; returnTo: string; compact?: boolean }) {
  const { w } = useWords();
  const open = useContext(CoverOpen);
  if (!cell.open) return null;
  if (cell.ended) return <span className="swb-ended">{w.unfilled(cell.open)}</span>;
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!open || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    open({ locationId: place, placeName, date: cell.date, startTime: time.start, endTime: time.end, time: time.label, day });
  };
  return <Link prefetch={false} className="swb-open" onClick={onClick} href={findHref({ locationId: place, date: cell.date, startTime: time.start, endTime: time.end }, returnTo)}
    aria-label={w.openAria(time.label, day, placeName, cell.open)}>
    <PlusIcon weight="bold" aria-hidden="true" />{compact ? (cell.open > 1 ? `${cell.open} ${w.open.toLowerCase()}` : w.open) : `${w.openSeat}${cell.open > 1 ? ` × ${cell.open}` : ""} · ${w.findPeople}`}</Link>;
}

type OpenSeatInput = { locationId: string; placeName: string; date: string; startTime: string; endTime: string; time: string; day: string };
const CoverOpen = createContext<((seat: OpenSeatInput) => void) | null>(null);

/** Who can cover (Nov 29, 2026): an open seat opens the sheet over the week; without script it opens Find cover. */
function CoverHost({ weekStart, returnTo, children }: { weekStart: string; returnTo: string; children: ReactNode }) {
  const [seat, setSeat] = useState<OpenSeatInput | null>(null);
  return <CoverOpen.Provider value={setSeat}>{children}
    {seat ? <CoverSheet seat={{ weekStart, date: seat.date, locationId: seat.locationId, startTime: seat.startTime, endTime: seat.endTime }}
      title={`${seat.day} · ${seat.time}`} subtitle={seat.placeName} returnTo={returnTo} findHref={findHref(seat, returnTo)} onClose={() => setSeat(null)} /> : null}
  </CoverOpen.Provider>;
}

/** A single gap opens directly. When several shifts need people, the Owner chooses the shift first. */
export function BoardWarning({ board, dates, placeName, returnTo }: { board: ShiftBoard; dates: readonly string[]; placeName: (id: string) => string; returnTo: string }) {
  const { w, range, day } = useWords();
  const open = board.open.filter(seat => dates.includes(seat.date));
  if (!open.length) return null;
  const label = (seat: OpenSeat) => w.at(day(seat.date, "long"), range(seat.startTime, seat.endTime), placeName(seat.locationId));
  const first = open[0];
  return <div className="swb-warn">
    <span className="swb-warn__ic" aria-hidden="true"><WarningIcon weight="bold" /></span>
    <span className="swb-warn__tx"><b>{w.stillNeed(open.length)}</b>{open.length === 1 ? <span>{label(first)}</span> : null}</span>
    {open.length === 1 ? <Link prefetch={false} className="swb-warn__go" href={findHref(first, returnTo)}>{w.findPeople}</Link>
      : <details className="swb-warn__choices"><summary>{w.chooseShift}</summary>
        <ul>{open.map(seat => <li key={`${seat.locationId}|${seat.date}|${seat.startTime}|${seat.endTime}`}>
          <Link prefetch={false} href={findHref(seat, returnTo)}>{label(seat)}</Link>
        </li>)}</ul>
      </details>}
  </div>;
}

/** Desktop: shift times as rows per location, days as columns. */
export function ShiftWeekGrid({ board, dates, today, returnTo, byPersonHref, weekStart }: { board: ShiftBoard; dates: readonly string[]; today: string; returnTo: string; byPersonHref: string; weekStart: string }) {
  const { w, range, day, shiftName } = useWords();
  const name = (id: string) => board.locations.find(location => location.id === id)?.name ?? "";
  return <CoverHost weekStart={weekStart} returnTo={returnTo}><div className="swb">
    <div className="swb__scroll"><table className="swb__grid" data-days={dates.length}>
      <thead><tr><th scope="col" className="swb__corner"><Link className="swb__switch" href={byPersonHref}>{w.byPerson}</Link></th>
        {dates.map(date => <th key={date} scope="col" data-today={date === today || undefined}>{day(date)}<b className="c-num">{Number(date.slice(8))}</b>
          {board.open.some(seat => seat.date === date) ? <i className="swb__dot" aria-hidden="true" /> : null}</th>)}</tr></thead>
      {board.locations.map(location => <tbody key={location.id}>
        <tr className="swb__loc"><th scope="colgroup" colSpan={dates.length + 1}>{location.name}</th></tr>
        {location.rows.map(row => {
          const label = range(row.startTime, row.endTime), need = Math.max(...row.cells.map(cell => cell.need));
          return <tr key={`${row.startTime}|${row.endTime}`}>
            <th scope="row" className="swb__lab"><b>{shiftName(row.startTime, row.endTime)}</b>{isAllDayRange(row.startTime, row.endTime) ? null : <span>{label}</span>}<span>{w.person(need)}</span></th>
            {row.cells.filter(cell => dates.includes(cell.date)).map(cell => <td key={cell.date} data-off={!cell.need && !cell.people.length || undefined}>
              <div className="swb__cell">{cell.people.map(person => <Person key={person.shiftId} person={person} returnTo={returnTo} compact />)}
                <Seats cell={cell} place={location.id} placeName={location.name} day={day(cell.date, "long")} time={{ start: row.startTime, end: row.endTime, label }} returnTo={returnTo} compact /></div></td>)}
          </tr>;
        })}
        {location.other.some(cell => cell.people.length) ? <tr className="swb__other"><th scope="row" className="swb__lab"><b>{w.other}</b></th>
          {location.other.filter(cell => dates.includes(cell.date)).map(cell => <td key={cell.date}><div className="swb__cell">{cell.people.map(person => <Person key={person.shiftId} person={person} returnTo={returnTo} compact />)}</div></td>)}</tr> : null}
      </tbody>)}
    </table></div>
    <BoardWarning board={board} dates={dates} placeName={name} returnTo={returnTo} />
  </div></CoverHost>;
}

/** Phone: one day's shift times per location, each with its people and open seats. */
export function ShiftDayBoard({ board, date, returnTo, weekStart }: { board: ShiftBoard; date: string; returnTo: string; weekStart: string }) {
  const { w, range, day, shiftName } = useWords();
  const blocks = board.locations.map(location => {
    const rows = location.rows.map(row => ({ row, cell: row.cells.find(cell => cell.date === date)! })).filter(({ cell }) => cell && (cell.need || cell.people.length));
    const other = location.other.find(cell => cell.date === date);
    return { location, rows, other: other?.people.length ? other : null };
  }).filter(block => block.rows.length || block.other);
  if (!blocks.length) return <p className="b-state">{w.nothing}</p>;
  return <CoverHost weekStart={weekStart} returnTo={returnTo}><div className="swd">{blocks.map(({ location, rows, other }) => <section key={location.id} className="swd__loc" aria-label={location.name}>
    {board.locations.length > 1 ? <h3 className="swd__place">{location.name}</h3> : null}
    {rows.map(({ row, cell }) => { const label = range(row.startTime, row.endTime); return <div key={`${row.startTime}|${row.endTime}`} className="swd__shift">
      <div className="swd__h"><span>{isAllDayRange(row.startTime, row.endTime) ? label : `${shiftName(row.startTime, row.endTime)} · ${label}`}</span><span className="c-num">{w.of(cell.people.length, cell.need)}</span></div>
      <div className="swd__seats">{cell.people.map(person => <Person key={person.shiftId} person={person} returnTo={returnTo} />)}
        <Seats cell={cell} place={location.id} placeName={location.name} day={day(date, "long")} time={{ start: row.startTime, end: row.endTime, label }} returnTo={returnTo} /></div>
    </div>; })}
    {other ? <div className="swd__shift"><div className="swd__h"><span>{w.other}</span></div><div className="swd__seats">{other.people.map(person => <Person key={person.shiftId} person={person} returnTo={returnTo} />)}</div></div> : null}
  </section>)}</div></CoverHost>;
}
