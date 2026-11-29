"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { PhoneIcon } from "@phosphor-icons/react/dist/ssr/Phone";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { QuietSheet } from "./quiet/quiet-sheet";
import { BAvatar } from "./owner-b/b-kit";
import { readCoverPeopleAction, type CoverPerson, type CoverRead, type CoverSeat } from "@/app/app/schedule/cover-actions";
import { createShiftAction } from "@/app/app/schedule/actions";
import "./cover-sheet.css";

const words = {
  en: {
    close: "Close", available: "Available", loading: "Finding who can work…", none: "Nobody is available for these hours.",
    failed: "Couldn’t load who can work.", more: "Open Find cover", assign: (name: string) => `Assign ${name}`, assigning: "Assigning…",
    hours: (n: number) => `${n} h this week`, over: (over: number, limit: number) => `${over} h over ${limit} h`,
    call: (name: string) => `Call ${name}`, choose: "Choose who works this shift", notSaved: "Not saved.",
  },
  es: {
    close: "Cerrar", available: "Disponibles", loading: "Buscando quién puede trabajar…", none: "Nadie está disponible en este horario.",
    failed: "No se pudo cargar quién puede trabajar.", more: "Abrir Buscar cobertura", assign: (name: string) => `Asignar a ${name}`, assigning: "Asignando…",
    hours: (n: number) => `${n} h esta semana`, over: (over: number, limit: number) => `${over} h sobre ${limit} h`,
    call: (name: string) => `Llamar a ${name}`, choose: "Elige quién trabaja este turno", notSaved: "No se guardó.",
  },
} as const;
const round = (n: number) => Math.round(n * 10) / 10;

/** Who can cover (Jose, Nov 29, 2026): tap an open seat, see who is available (the same people and order as Find cover),
 * and assign one with one tap through the same save as Add shift and its rule checks. A rule that refuses the save says
 * so here and offers the full Find cover page. Calling uses the phone number on file. */
export function CoverSheet({ seat, title, subtitle, returnTo, findHref, onClose }: {
  seat: CoverSeat; title: string; subtitle: string; returnTo: string; findHref: string; onClose: () => void;
}) {
  const t = words[usePortalLang() === "es" ? "es" : "en"];
  const [read, setRead] = useState<CoverRead | null>(null);
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState("");
  const [saving, startSave] = useTransition();
  useEffect(() => {
    let live = true;
    readCoverPeopleAction(seat).then(result => { if (live) { setRead(result); if (result.state === "ready") setChosen(result.people[0]?.employeeId ?? ""); } },
      () => { if (live) setRead({ state: "unavailable", reason: "failed" }); });
    return () => { live = false; };
  }, [seat]);
  const people: CoverPerson[] = read?.state === "ready" ? read.people : [];
  const person = people.find(item => item.employeeId === chosen);
  const first = (name: string) => name.split(/\s+/)[0] ?? name;
  function assign() {
    if (!person || saving) return;
    setError("");
    const form = new FormData();
    for (const [key, value] of Object.entries({ weekStart: seat.weekStart, employeeId: person.employeeId, locationId: seat.locationId, date: seat.date,
      startTime: seat.startTime, endTime: seat.endTime, rosterReturn: returnTo })) form.set(key, value);
    startSave(async () => {
      const result = await createShiftAction(form) as { error?: string } | undefined;
      if (result?.error) setError(result.error);
    });
  }
  const headingId = `cover-${seat.date}-${seat.startTime}`;
  return <QuietSheet open onClose={onClose} labelledBy={headingId}>
    <div className="cv">
      <header className="cv__head"><div><h2 id={headingId}>{title}</h2><p>{subtitle}</p></div>
        <button type="button" className="cv__x" onClick={onClose} aria-label={t.close}><XIcon weight="bold" aria-hidden="true" /></button></header>
      {!read ? <p className="cv__state" role="status">{t.loading}</p>
        : read.state !== "ready" ? <div className="cv__state" role="alert">{t.failed} <Link href={findHref}>{t.more}</Link></div>
        : !people.length ? <div className="cv__state" role="status">{t.none} <Link href={findHref}>{t.more}</Link></div>
        : <fieldset className="cv__list"><legend className="cv__cap">{t.available}</legend>
          {people.map(item => {
            const over = round(item.afterHours - item.limit);
            return <div key={item.employeeId} className="cv__row" data-chosen={item.employeeId === chosen || undefined}>
              <label className="cv__pick">
                <input type="radio" name={headingId} value={item.employeeId} checked={item.employeeId === chosen} onChange={() => setChosen(item.employeeId)} />
                <BAvatar name={item.name} />
                <span className="cv__tx"><b>{item.name}</b><span>{[t.hours(round(item.weekHours)), item.home].filter(Boolean).join(" · ")}</span>
                  {over > 0 ? <span className="cv__over"><WarningIcon weight="bold" aria-hidden="true" />{t.over(over, item.limit)}</span> : null}</span>
              </label>
              {item.phone ? <a className="cv__call" href={`tel:${item.phone.replace(/[^\d+]/g, "")}`} aria-label={t.call(item.name)}><PhoneIcon weight="bold" aria-hidden="true" /></a> : null}
            </div>;
          })}
        </fieldset>}
      {error ? <p className="cv__error" role="alert">{t.notSaved} {error} <Link href={findHref}>{t.more}</Link></p> : null}
      {person ? <button type="button" className="b-btn b-btn--teal b-btn--full" onClick={assign} disabled={saving} aria-busy={saving || undefined}>
        {saving ? t.assigning : t.assign(first(person.name))}</button> : null}
    </div>
  </QuietSheet>;
}
