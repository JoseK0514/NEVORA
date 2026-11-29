"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ClockIcon } from "@phosphor-icons/react/dist/ssr/Clock";
import { MinusIcon } from "@phosphor-icons/react/dist/ssr/Minus";
import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import { CorpButton, CorpCard, CorpRow, CorpRows } from "@/components/corp/corp";
import { QuietSheet } from "@/components/quiet/quiet-sheet";
import { toast } from "@/components/toaster";
import { saveShiftTimeAction, type ShiftTimeResult } from "./actions";
import { shiftTimesCopy, type ShiftTimesLang } from "./shift-times-copy";
import { daysText, partOfShift, timeChoices, WEEK_ORDER, type ShiftTime } from "./shift-times-model";

type Draft = { previous: { startTime: string; endTime: string } | null; startTime: string; endTime: string; people: number; days: number[] };

/** One location's shift times (Jose, Nov 29, 2026): the list, and one sheet to add, edit or remove a shift time. */
export function ShiftTimesCard({ locationId, locationName, shifts, copyFrom, lang, labels }: {
  locationId: string; locationName: string; shifts: ShiftTime[]; lang: ShiftTimesLang;
  copyFrom?: { name: string; shifts: ShiftTime[] };
  /** "6:00 AM – 2:30 PM" for each shift time, formatted on the server in the page's language. */
  labels: Record<string, string>;
}) {
  const t = shiftTimesCopy[lang];
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"save" | "remove" | "copy" | null>(null);
  const [, startRefresh] = useTransition();
  const opener = useRef<HTMLElement | null>(null);
  const time = (start: string, end: string) => labels[`${start}|${end}`] ?? `${start} – ${end}`;
  const reasonText = (result: Extract<ShiftTimeResult, { ok: false }>) => result.reason === "duplicate" ? t.duplicate : result.reason === "access" ? t.access : t.failed;

  function open(shift: ShiftTime | null, from: HTMLElement | null) {
    opener.current = from;
    setError("");
    setDraft(shift ? { previous: { startTime: shift.startTime, endTime: shift.endTime }, startTime: shift.startTime, endTime: shift.endTime, people: shift.people, days: [...shift.days] }
      : { previous: null, startTime: "09:00", endTime: "17:00", people: 1, days: [...WEEK_ORDER] });
  }
  function close() { setDraft(null); setError(""); opener.current?.focus(); }

  async function submit(remove = false) {
    if (!draft || busy) return;
    if (!remove && !draft.days.length) return setError(t.chooseDay);
    if (!remove && draft.endTime !== "24:00" && draft.endTime <= draft.startTime) return setError(t.order);
    setBusy(remove ? "remove" : "save"); setError("");
    const result = await saveShiftTimeAction({ locationId, previous: draft.previous, startTime: draft.startTime, endTime: draft.endTime, people: draft.people, days: remove ? [] : draft.days })
      .catch((): ShiftTimeResult => ({ ok: false, reason: "failed" }));
    setBusy(null);
    if (!result.ok) return setError(reasonText(result));
    setDraft(null);
    toast(remove ? t.removed : t.saved);
    startRefresh(() => router.refresh());
  }

  async function copy() {
    if (!copyFrom || busy) return;
    setBusy("copy");
    for (const shift of copyFrom.shifts) {
      const result = await saveShiftTimeAction({ locationId, previous: null, startTime: shift.startTime, endTime: shift.endTime, people: shift.people, days: shift.days })
        .catch((): ShiftTimeResult => ({ ok: false, reason: "failed" }));
      if (!result.ok) { setBusy(null); toast(reasonText(result), "info"); startRefresh(() => router.refresh()); return; }
    }
    setBusy(null);
    toast(t.copied);
    startRefresh(() => router.refresh());
  }

  const toggleDay = (day: number) => setDraft(current => current && ({ ...current, days: current.days.includes(day) ? current.days.filter(d => d !== day) : WEEK_ORDER.filter(d => d === day || current.days.includes(d)) }));
  const headingId = `st-${locationId}-sheet`;
  return <CorpCard label={locationName} id={`st-${locationId}`} lang={lang === "es" ? "es" : undefined}
    aside={copyFrom && copyFrom.shifts.length ? <button type="button" className="c-st__copy" onClick={copy} disabled={!!busy} aria-busy={busy === "copy" || undefined}>{busy === "copy" ? t.copying : t.sameAs(copyFrom.name)}</button> : undefined}>
    {shifts.length ? <CorpRows label={t.title}>{shifts.map(shift => {
      const label = time(shift.startTime, shift.endTime);
      return <li key={`${shift.startTime}|${shift.endTime}`}><CorpRow icon={<ClockIcon weight="bold" aria-hidden="true" />}
        title={shift.startTime === "00:00" && shift.endTime === "24:00" ? label : `${t.names[partOfShift(shift.startTime)]} · ${label}`}
        detail={`${t.person(shift.people)}${shift.mixedPeople ? ` (${t.mixed})` : ""} · ${daysText(shift.days, t.dayShort)}`}
        label={t.edit(label)} onClick={() => open(shift, document.activeElement as HTMLElement | null)} /></li>;
    })}</CorpRows> : <p className="c-st__empty">{t.empty}</p>}
    <div className="c-st__add"><button type="button" className="c-st__addbtn" onClick={event => open(null, event.currentTarget)}><PlusIcon weight="bold" aria-hidden="true" />{t.add}</button></div>
    {draft ? <QuietSheet open onClose={close} labelledBy={headingId}>
      <form className="c-st__sheet" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <header className="c-st__head"><div><h2 id={headingId}>{draft.previous ? t.editTitle : t.addTitle}</h2><p>{locationName}</p></div>
          <button type="button" className="c-st__x" onClick={close} aria-label={t.close}><XIcon weight="bold" aria-hidden="true" /></button></header>
        <div className="c-st__pair">
          <label className="c-field"><span className="c-field__label">{t.starts}</span><select className="c-in" value={draft.startTime} onChange={e => setDraft({ ...draft, startTime: e.target.value })}>
            {timeChoices().map(value => <option key={value} value={value}>{labels[`opt|${value}`] ?? value}</option>)}</select></label>
          <label className="c-field"><span className="c-field__label">{t.ends}</span><select className="c-in" value={draft.endTime} onChange={e => setDraft({ ...draft, endTime: e.target.value })}>
            {timeChoices(true).map(value => <option key={value} value={value}>{labels[`opt|${value}`] ?? value}</option>)}</select></label>
        </div>
        <div className="c-field"><span className="c-field__label" id={`${headingId}-people`}>{t.people}</span>
          <div className="c-st__stepper" role="group" aria-labelledby={`${headingId}-people`}>
            <button type="button" aria-label={t.fewer} disabled={draft.people <= 1} onClick={() => setDraft({ ...draft, people: Math.max(1, draft.people - 1) })}><MinusIcon weight="bold" aria-hidden="true" /></button>
            <output aria-live="polite">{draft.people}</output>
            <button type="button" aria-label={t.more} disabled={draft.people >= 100} onClick={() => setDraft({ ...draft, people: Math.min(100, draft.people + 1) })}><PlusIcon weight="bold" aria-hidden="true" /></button>
          </div></div>
        <fieldset className="c-st__days"><legend className="c-field__label">{t.days}</legend>
          <div>{WEEK_ORDER.map(day => <button key={day} type="button" aria-pressed={draft.days.includes(day)} aria-label={t.dayLong[day]} onClick={() => toggleDay(day)}>{t.dayLetter[day]}</button>)}</div></fieldset>
        {error ? <p className="c-st__error" role="alert">{error}</p> : null}
        <div className="c-st__actions">
          {draft.previous ? <CorpButton type="button" kind="secondary" size="lg" onClick={() => void submit(true)} disabled={!!busy} aria-busy={busy === "remove" || undefined}>{busy === "remove" ? t.removing : t.remove}</CorpButton> : null}
          <CorpButton type="submit" kind="primary" size="lg" disabled={!!busy} aria-busy={busy === "save" || undefined}>{busy === "save" ? t.saving : t.save}</CorpButton>
        </div>
      </form>
    </QuietSheet> : null}
  </CorpCard>;
}
