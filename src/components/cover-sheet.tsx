"use client";

import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { isAllDayRange } from "@/lib/date-utils";
import { coverDraftShiftUrl } from "@/lib/scheduling/coverage-repair";
import { withRosterReturn } from "@/lib/scheduling/roster-return";
import { useEffect, useRef, useState, useTransition } from "react";
import { PhoneIcon } from "@phosphor-icons/react/dist/ssr/Phone";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { QuietSheet, useSheetClose } from "./quiet/quiet-sheet";
import { BAvatar, BState } from "./owner-b/b-kit";
import { coverageCopy } from "./coverage-copy";
import { accessCopy, type AccessLang } from "./company-access/access-copy";
import { schedulingIssueMessage } from "@/lib/scheduling/validate-shift";
import { readCoverPeopleAction, type CoverPerson, type CoverRead, type CoverSeat } from "@/app/app/schedule/cover-actions";
import { assignCoverSeatAction } from "@/app/app/schedule/actions";
import "./cover-sheet.css";

const words = {
  en: {
    close: "Close", available: "Available", loading: "Finding who can work…", none: "Nobody is available for these hours.",
    failed: "Couldn’t load who can work.", more: "Open Find cover", assign: (name: string) => `Assign ${name}`, assigning: "Assigning…",
    wholeDayEmpty: "No one is free for the whole day.", setHours: "Set shift hours", unconfirmed: "We couldn’t confirm the assignment.", check: "Check the schedule",
    hours: (n: number) => `${n} h this week`, over: (over: number, limit: number) => `${over} h over ${limit} h`,
    call: (name: string) => `Call ${name}`, choose: "Choose who works this shift", notSaved: "Not saved.",
  },
  es: {
    close: "Cerrar", available: "Disponibles", loading: "Buscando quién puede trabajar…", none: "Nadie está disponible en este horario.",
    failed: "No se pudo cargar quién puede trabajar.", more: "Abrir Buscar cobertura", assign: (name: string) => `Asignar a ${name}`, assigning: "Asignando…",
    wholeDayEmpty: "Nadie está disponible todo el día.", setHours: "Definir horas del turno", unconfirmed: "No pudimos confirmar la asignación.", check: "Revisar el horario",
    hours: (n: number) => `${n} h esta semana`, over: (over: number, limit: number) => `${over} h sobre ${limit} h`,
    call: (name: string) => `Llamar a ${name}`, choose: "Elige quién trabaja este turno", notSaved: "No se guardó.",
  },
} as const;
const round = (n: number) => Math.round(n * 10) / 10;

function CoverClose({ label }: { label: string }) {
  const close = useSheetClose();
  return <button type="button" className="cv__x" onClick={close ?? undefined} aria-label={label}><XIcon weight="bold" aria-hidden="true" /></button>;
}

type Assignment = { name: string; shiftId: string; warning?: string };

function AssignmentResult({ result, lang }: { result: Assignment; lang: AccessLang }) {
  const title = useRef<HTMLElement>(null);
  const close = useSheetClose();
  const copy = coverageCopy(lang);
  const t = copy.assignment;
  const warnings = accessCopy(lang).route;
  const warning = result.warning === "AVAILABILITY_NOT_SUBMITTED" ? warnings.companyWarnings.AVAILABILITY_NOT_SUBMITTED
    : result.warning && (warnings.scopedWarnings[result.warning] || copy.review.warnings[result.warning] ||
      (lang === "en" && schedulingIssueMessage(result.warning)) || warnings.scopedWarning);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  return <BState kind="done" heading titleRef={title} title={t.assigned(result.name)} line={t.publish}
    action={close ? { label: t.done, onClick: close } : undefined}>
    {warning ? <p className="cv__state">{warning}</p> : null}
  </BState>;
}

/** Who can cover (Jose, Nov 29, 2026): tap an open seat, see who is available (the same people and order as Find cover),
 * and assign one for configured shift hours. A whole-day vacancy opens the hours editor. A rule that refuses the save says
 * so here and offers the full Find cover page. Calling uses the phone number on file. */
export function CoverSheet({ seat, title, subtitle, returnTo, findHref, onClose }: {
  seat: CoverSeat; title: string; subtitle: string; returnTo: string; findHref: string; onClose: (shiftId?: string) => void;
}) {
  const assignedShift = useRef<string | undefined>(undefined);
  const headingId = coverHeadingId(seat);
  return <QuietSheet open onClose={() => onClose(assignedShift.current)} labelledBy={headingId}>
    <CoverPanel seat={seat} title={title} subtitle={subtitle} returnTo={returnTo} findHref={findHref} onAssigned={shiftId => { assignedShift.current = shiftId; }} />
  </QuietSheet>;
}

const coverHeadingId = (seat: CoverSeat) => `cover-${seat.date}-${seat.startTime}`;

/** The who-can-cover list itself, inside a sheet: CoverSheet's for an open seat, and the not-clocked-in person's sheet
 * for the rest of their shift (Dec 2, 2026, finding 14), which has its own Back and Close (`closeButton` false) and a
 * line under the title (`note`). With `followScoped`, a location-limited Manager, whom this read refuses, goes on to the
 * Find cover page, which reads within their locations. */
export function CoverPanel({ seat, title, subtitle, returnTo, findHref, onAssigned, closeButton = true, note, followScoped }: {
  seat: CoverSeat; title: string; subtitle: string; returnTo: string; findHref: string; onAssigned?: (shiftId: string) => void;
  closeButton?: boolean; note?: string; followScoped?: boolean;
}) {
  const lang = usePortalLang() === "es" ? "es" : "en";
  const t = words[lang];
  const [read, setRead] = useState<CoverRead | null>(null);
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [assigned, setAssigned] = useState<Assignment | null>(null);
  const inFlight = useRef(false);
  const [saving, startSave] = useTransition();
  const { weekStart, date, locationId, startTime, endTime, positionId } = seat;
  const router = useRouter();
  const scopedFollowed = useRef(false);
  useEffect(() => {
    let live = true;
    readCoverPeopleAction({ weekStart, date, locationId, startTime, endTime, ...(positionId ? { positionId } : {}) }).then(result => { if (live) { setRead(result); if (result.state === "ready") setChosen(result.people[0]?.employeeId ?? ""); } },
      () => { if (live) setRead({ state: "unavailable", reason: "failed" }); });
    return () => { live = false; };
  }, [weekStart, date, locationId, startTime, endTime, positionId]);
  useEffect(() => {
    if (!followScoped || scopedFollowed.current || read?.state !== "unavailable" || read.reason !== "scoped") return;
    scopedFollowed.current = true;
    router.push(findHref);
  }, [followScoped, read, router, findHref]);
  const following = !!followScoped && read?.state === "unavailable" && read.reason === "scoped";
  const people: CoverPerson[] = read?.state === "ready" ? read.people : [];
  const person = people.find(item => item.employeeId === chosen);
  const allDay = isAllDayRange(startTime, endTime);
  const hoursHref = withRosterReturn(coverDraftShiftUrl({ ...seat, endTime: undefined }, false, person?.employeeId), returnTo);
  const first = (name: string) => name.split(/\s+/)[0] ?? name;
  function assign() {
    if (!person || inFlight.current || unconfirmed || assigned) return;
    inFlight.current = true;
    setError("");
    const form = new FormData();
    for (const [key, value] of Object.entries({ weekStart, employeeId: person.employeeId, locationId, date, startTime, endTime, ...(positionId ? { positionId } : {}) })) {
      form.set(key, value);
    }
    startSave(async () => {
      try {
        const result = await assignCoverSeatAction(form);
        if ("saved" in result) {
          onAssigned?.(result.shiftId);
          setAssigned({ name: person.name, shiftId: result.shiftId, warning: result.warning });
        } else {
          const route = accessCopy(lang).route;
          setError(lang === "en" ? result.error : (result.issueCode && (route.editor[result.issueCode] || route.schedule[result.issueCode])) || route.shiftNotUpdated);
        }
      } catch (cause) {
        unstable_rethrow(cause);
        setUnconfirmed(true);
      } finally {
        inFlight.current = false;
      }
    });
  }
  const headingId = coverHeadingId(seat);
  const problemId = headingId + "-problem";
  return <div className="cv">
      <header className="cv__head"><div><h2 id={headingId}>{title}</h2><p>{subtitle}</p>{note ? <p className="cv__note">{note}</p> : null}</div>
        {closeButton ? <CoverClose label={t.close} /> : null}</header>
      {assigned ? <AssignmentResult result={assigned} lang={lang} /> : <>
        {!read || following ? <p className="cv__state" role="status">{t.loading}</p>
          : read.state !== "ready" ? <div className="cv__state" role="alert">{t.failed} <Link href={findHref}>{t.more}</Link></div>
          : !people.length ? <div className="cv__state" role="status">{allDay ? t.wholeDayEmpty : t.none} <Link href={allDay ? hoursHref : findHref}>{allDay ? t.setHours : t.more}</Link></div>
          : <fieldset className="cv__list" disabled={saving || unconfirmed} aria-describedby={error || unconfirmed ? problemId : undefined}><legend className="cv__cap">{t.available}</legend>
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
        {error || unconfirmed ? <p id={problemId} className="cv__error" role="alert">
          {unconfirmed ? <>{t.unconfirmed} <a href={returnTo}>{t.check}</a></>
            : <>{t.notSaved} {error} <Link href={findHref}>{t.more}</Link></>}
        </p> : null}
        {unconfirmed ? null : person && allDay ? <Link className="b-btn b-btn--teal b-btn--full" href={hoursHref}>{t.setHours}</Link> : person ? <button type="button" className="b-btn b-btn--teal b-btn--full" onClick={assign} disabled={saving} aria-busy={saving || undefined} aria-describedby={error ? problemId : undefined}>
          {saving ? t.assigning : t.assign(first(person.name))}</button> : null}
      </>}
    </div>;
}
