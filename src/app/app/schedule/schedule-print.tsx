import type { ReactNode } from "react";
import { formatTimeRange } from "@/lib/date-utils";
import { dateRange } from "@/lib/duration-format";
import type { RosterEmployee, RosterShift } from "@/lib/scheduling/manager-roster-presentation";
import { scheduleWords, shortDay, times, type ScheduleLang } from "./schedule-copy";
import type { ShiftBoard } from "./shift-board-model";

type PrintedShift = Pick<RosterShift, "id" | "date" | "startTime" | "endTime">;
type PrintProps = {
  workspaceName: string;
  timeZone: string;
  locationName: string;
  dates: readonly string[];
  lang: ScheduleLang;
  roster: readonly RosterEmployee[];
  board?: ShiftBoard;
  shifts: readonly PrintedShift[];
  openShifts: readonly (PrintedShift & {location: string})[];
  changedShiftIds: readonly string[];
};

const copy = {
  en: {
    person: "Person", shift: "Shift", other: "Other shifts", coverage: "Open shifts",
    empty: "No shifts this week.", changed: "Changed · not yet published",
    seats: (n: number, ended?: boolean) => `${n} ${n === 1 ? "seat" : "seats"} ${ended ? "unfilled" : "open"}`,
  },
  es: {
    person: "Persona", shift: "Turno", other: "Otros turnos", coverage: "Turnos libres",
    empty: "No hay turnos esta semana.", changed: "Cambio sin publicar",
    seats: (n: number, ended?: boolean) => `${n} ${n === 1 ? "puesto" : "puestos"} ${ended ? "sin cubrir" : n === 1 ? "libre" : "libres"}`,
  },
};

function PrintTable({ heading, caption, dates, lang, children }: {
  heading: string; caption?: string; dates: readonly string[]; lang: ScheduleLang; children: ReactNode;
}) {
  return <table>
    {caption ? <caption>{caption}</caption> : null}
    <thead><tr><th scope="col">{heading}</th>{dates.map(date => <th scope="col" key={date}>{shortDay(date, lang)}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table>;
}

export function SchedulePrint({ workspaceName, timeZone, locationName, dates, lang, roster, board, shifts, openShifts, changedShiftIds }: PrintProps) {
  const labels = copy[lang];
  const schedule = scheduleWords(lang).page;
  const rows = roster.filter(person => person.shifts.length);
  const locations = board?.locations.filter(location => location.rows.length || location.other.some(cell => cell.people.length));
  const timesByShift = new Map(shifts.map(shift => [shift.id, shift]));
  const changed = new Set(changedShiftIds);
  const range = ({startTime, endTime}: Pick<PrintedShift, "startTime" | "endTime">) =>
    times(formatTimeRange(startTime, endTime), lang);
  const status = (id: string, draft: boolean) => draft ? schedule.draft : changed.has(id) ? labels.changed : "";
  const separator = <span aria-hidden="true"> · </span>;
  const detail = (value: string | undefined) => value ? <span>{value}</span> : null;
  const week = dateRange(dates[0], dates[dates.length - 1], {year: "end", locale: lang === "es" ? "es-PR" : "en-US"});

  return <section className="schedule-print" lang={lang} aria-labelledby="schedule-print-heading">
    <h1 id="schedule-print-heading">{schedule.title}{separator}{week}</h1>
    <p>{workspaceName}{separator}{locationName}{separator}{schedule.timesIn(timeZone.replaceAll("_", " "))}</p>
    {locations?.map(location => <PrintTable key={location.id} heading={labels.shift} caption={location.name} dates={dates} lang={lang}>
      {[...location.rows.map(row => ({key: `${row.startTime}|${row.endTime}`, label: range(row), cells: row.cells})),
        ...(location.other.some(cell => cell.people.length) ? [{key: "other", label: labels.other, cells: location.other}] : []),
      ].map(row => <tr key={row.key}>
        <th scope="row">{row.label}</th>
        {row.cells.map(cell => <td key={cell.date}>
          {cell.people.map(person => {
            const shift = timesByShift.get(person.shiftId);
            const actual = shift ? range(shift) : "";
            return <div key={person.shiftId}>
              <strong>{person.name}</strong>
              {actual !== row.label ? detail(actual) : null}
              {detail(status(person.shiftId, person.draft))}
            </div>;
          })}
          {cell.open ? <div>{labels.seats(cell.open, cell.ended)}</div> : null}
        </td>)}
      </tr>)}
    </PrintTable>)}
    {!board && (rows.length > 0 || openShifts.length > 0) ? <PrintTable heading={labels.person} dates={dates} lang={lang}>
      {rows.map(person => <tr key={person.id}>
        <th scope="row">{person.name}</th>
        {dates.map(date => <td key={date}>{person.shifts.filter(shift => shift.date === date).map(shift => <div key={shift.id}>
          <strong>{range(shift)}</strong>
          {detail(shift.location)}
          {detail(shift.position ?? undefined)}
          {detail(status(shift.id, shift.status === "DRAFT"))}
        </div>)}</td>)}
      </tr>)}
      {openShifts.length ? <tr>
        <th scope="row">{labels.coverage}</th>
        {dates.map(date => <td key={date}>{openShifts.filter(shift => shift.date === date).map(shift => <div key={shift.id}>
          <strong>{range(shift)}</strong>
          {detail(shift.location)}
        </div>)}</td>)}
      </tr> : null}
    </PrintTable> : null}
    {(board ? !locations?.length : !rows.length && !openShifts.length) ? <p>{labels.empty}</p> : null}
  </section>;
}
