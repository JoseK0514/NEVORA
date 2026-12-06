"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { BookmarkSimpleIcon } from "@phosphor-icons/react/dist/ssr/BookmarkSimple";
import { CopyIcon } from "@phosphor-icons/react/dist/ssr/Copy";
import { MagicWandIcon } from "@phosphor-icons/react/dist/ssr/MagicWand";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { QuietSheet } from "./quiet/quiet-sheet";
import { ScheduleCopyForm } from "./schedule-copy-form";
import { GenerationFeedback } from "./schedule-generation-controls";
import { generateWeekAction } from "@/app/app/schedule/generation-actions";
import { withRosterReturn } from "@/lib/scheduling/roster-return";
import type { GenerationActionState } from "@/app/app/schedule/generation-actions";
import "./fill-week-sheet.css";

const words = {
  en: {
    open: "Fill the week", title: (week: string) => `Fill ${week}`, close: "Close", fill: "Fill the week", filling: "Filling…", done: "Done",
    times: "Use shift times", timesLine: "NEVORA picks people who are available for each shift time.", timesUnset: "Set your shift times first.", setTimes: "Set shift times",
    copy: "Copy last week", copyLine: (week: string) => `Copies ${week}.`,
    saved: "Use a saved week", savedLine: "Choose a saved week.", which: "Saved week",
    after: "Your team sees it after you publish.",
  },
  es: {
    open: "Llenar la semana", title: (week: string) => `Llenar ${week}`, close: "Cerrar", fill: "Llenar la semana", filling: "Llenando…", done: "Listo",
    times: "Usar horarios de turno", timesLine: "NEVORA elige personas disponibles para cada horario de turno.", timesUnset: "Primero fija tus horarios de turno.", setTimes: "Fijar horarios de turno",
    copy: "Copiar la semana pasada", copyLine: (week: string) => `Copia ${week}.`,
    saved: "Usar una semana guardada", savedLine: "Elige una semana guardada.", which: "Semana guardada",
    after: "Tu equipo la ve cuando publiques.",
  },
} as const;

type Choice = "times" | "copy" | "saved";

/** A "Fill the week" row in a Schedule options menu (Dec 2, 2026: on a published phone week the week has no Fill button of
 * its own). It closes its menu and asks the sheet that listens to that menu to open. */
const OPEN_EVENT = "nv-fill-week-open";
/** What opens the sheet and takes focus back: its own button, or the menu's button when it opens from a menu. */
const openerOf = (menuId: string | undefined, own: HTMLElement | null) =>
  menuId ? document.querySelector<HTMLElement>(`[popovertarget="${CSS.escape(menuId)}"]`) : own;
export function FillWeekMenuItem() {
  const t = words[usePortalLang() === "es" ? "es" : "en"];
  return <button type="button" className="nevora-action-menu-item" aria-haspopup="dialog" onClick={event => {
    const menu = event.currentTarget.closest<HTMLElement>("[popover]");
    menu?.hidePopover();
    window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { menu: menu?.id } }));
  }}><strong>{t.open}</strong></button>;
}
const idle: GenerationActionState = { status: "idle", message: "" };

/** Fill the week (Jose, Nov 29, 2026): one sheet with the three ways to fill a week, each through its existing action:
 * Build draft from shift times, Copy previous week, or a saved week. Nothing reaches the team until Publish. */
export function FillWeekSheet({ weekStart, weekLabel, previousWeekLabel, selectedLocation, actorId, hasShiftTimes, templates, rosterReturn, triggerClassName, iconOnly, openCopy, menuId }: {
  weekStart: string; weekLabel: string; previousWeekLabel: string; selectedLocation: string; actorId: string;
  openCopy?: boolean;
  /** No button of its own: the sheet opens from the FillWeekMenuItem in this menu, and focus returns to the menu's button. */
  menuId?: string;
  rosterReturn?: string; hasShiftTimes: boolean; templates: { id: string; name: string }[]; triggerClassName?: string;
  /** The phone band's round button: the icon, with the name for screen readers. */ iconOnly?: boolean;
}) {
  const t = words[usePortalLang() === "es" ? "es" : "en"];
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>(hasShiftTimes ? "times" : "copy");
  const [state, generate, generating] = useActionState(generateWeekAction, idle);
  const [selectedTemplate, setSelectedTemplate] = useState(templates[0]?.id);
  const template = templates.find(item => item.id === selectedTemplate) ?? templates[0];
  const trigger = useRef<HTMLButtonElement>(null);
  // The roster renders desktop and phone entries; only the visible trigger owns a deep-linked sheet.
  useEffect(() => {
    if (openCopy && openerOf(menuId, trigger.current)?.getClientRects().length) { setChoice("copy"); setOpen(true); }
  }, [openCopy, menuId]);
  useEffect(() => {
    if (!menuId) return;
    const onOpen = (event: Event) => { if ((event as CustomEvent<{ menu?: string }>).detail?.menu === menuId) setOpen(true); };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [menuId]);
  const [operationId] = useState(() => crypto.randomUUID());
  const headingId = `fill-week-${weekStart}`;
  const returnFocus = useRef(false);
  const close = () => { returnFocus.current = true; setOpen(false); };
  // The modal makes the opener inert until React removes it. Restore focus after that commit.
  useEffect(() => {
    if (!open && returnFocus.current) { returnFocus.current = false; openerOf(menuId, trigger.current)?.focus(); }
  }, [open, menuId]);
  const option = (value: Choice, Icon: typeof CopyIcon, title: string, line: string, disabled = false) =>
    <label className="fw-choice" data-disabled={disabled || undefined}>
      <input type="radio" name="fill-choice" value={value} checked={choice === value} disabled={disabled} onChange={() => setChoice(value)} />
      <span className="fw-choice__ic" aria-hidden="true"><Icon weight="bold" /></span>
      <span className="fw-choice__tx"><b>{title}</b><span>{line}</span></span>
    </label>;
  return <>
    {menuId ? null : <button ref={trigger} type="button" className={triggerClassName} onClick={() => setOpen(true)} aria-haspopup="dialog">
      <MagicWandIcon size={iconOnly ? 20 : 18} weight="bold" aria-hidden="true" />{iconOnly ? <span className="sr-only">{t.open}</span> : t.open}</button>}
    {open ? <QuietSheet open onClose={close} labelledBy={headingId}>
      <div className="fw">
        <header className="fw__head"><h2 id={headingId}>{t.title(weekLabel)}</h2>
          <button type="button" className="fw__x" onClick={close} aria-label={t.close}><XIcon weight="bold" aria-hidden="true" /></button></header>
        {state.status === "success" ? <>
          <GenerationFeedback state={state} />
          <button type="button" className="b-btn b-btn--teal b-btn--full" onClick={close}>{t.done}</button>
        </> : <>
          <fieldset className="fw__choices"><legend className="sr-only">{t.title(weekLabel)}</legend>
            {option("times", MagicWandIcon, t.times, hasShiftTimes ? t.timesLine : t.timesUnset, !hasShiftTimes)}
            {!hasShiftTimes ? <Link className="fw__set" href={withRosterReturn(`/app/schedule/shift-times?week=${weekStart}`, rosterReturn)}>{t.setTimes}</Link> : null}
            {option("copy", CopyIcon, t.copy, t.copyLine(previousWeekLabel))}
            {templates.length ? option("saved", BookmarkSimpleIcon, t.saved, t.savedLine) : null}
          </fieldset>
          {state.status === "error" ? <GenerationFeedback state={state} /> : null}
          <p className="fw__after">{t.after}</p>
          {choice === "times" ? <form action={generate}>
            <input type="hidden" name="weekStart" value={weekStart} />
            <input type="hidden" name="mode" value="BUILD_WEEK" />
            <input type="hidden" name="scope" value={selectedLocation === "all" ? "ALL" : "SELECTED"} />
            {selectedLocation === "all" ? null : <input type="hidden" name="locationId" value={selectedLocation} />}
            <button type="submit" className="b-btn b-btn--teal b-btn--full" disabled={generating} aria-busy={generating || undefined}>{generating ? t.filling : t.fill}</button>
          </form> : choice === "copy" ? <ScheduleCopyForm key="previous-week" actorId={actorId} rosterReturn={rosterReturn} className="b-btn b-btn--teal b-btn--full" label={t.fill}
            command={{ operationId, kind: "PREVIOUS_WEEK", weekStart }} />
          : template ? <div className="fw__saved">
            <label className="c-field"><span className="c-field__label">{t.which}</span>
              <select className="c-in" name="templateId" value={template.id} onChange={event => setSelectedTemplate(event.target.value)}>{templates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}</select></label>
            <ScheduleCopyForm key={template.id} actorId={actorId} rosterReturn={rosterReturn} templateName={template.name}
              className="b-btn b-btn--teal b-btn--full" label={t.fill} command={{ operationId, kind: "TEMPLATE", weekStart, templateId: template.id }} />
          </div> : null}
        </>}
      </div>
    </QuietSheet> : null}
  </>;
}
