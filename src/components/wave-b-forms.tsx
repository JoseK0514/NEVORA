"use client";

import { copy } from "./wave-b-forms-copy";
import { usePortalLang, type PortalLang } from "@/lib/i18n/portal-lang";
import { FormDiscardGuard } from "./kit/discard-dialog";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/ssr/WarningCircle";
import { BDoneMark } from "@/components/owner-b/b-kit";
import type { ConfigurationResult } from "@/components/configuration-form";
import type { PolicyWriteResult } from "@/lib/shift-changes/types";

/** IS-B31: keep an Enter-submitting field focused and read-only while the captured command runs. */
function preservePendingFields(form: HTMLFormElement) {
  const before = document.activeElement as HTMLElement | null;
  const controls = [...form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement>("fieldset.configuration-fields :is(input, select, textarea, button)")];
  const held = controls.find(control => control === before && (control instanceof HTMLTextAreaElement || control instanceof HTMLInputElement && !["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"].includes(control.type)));
  const previous = controls.map(control => ({ control, disabled: control.disabled, readOnly: "readOnly" in control ? control.readOnly : undefined }));
  // Controls without a native read-only state hand focus to the still-focusable submit action.
  if (before && controls.some(control => control === before) && !held) form.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus({ preventScroll: true });
  for (const control of controls) {
    if (control === held && "readOnly" in control) control.readOnly = true;
    else control.disabled = true;
  }
  return () => {
    for (const { control, disabled, readOnly } of previous) {
      control.disabled = disabled;
      if (readOnly !== undefined && "readOnly" in control) control.readOnly = readOnly;
    }
    requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body) before?.focus({ preventScroll: true }); });
  };
}

/* Phase 3.5 Wave B forms (Phase 2, Nov 23, 2026: drawn with the Corp kit's buttons and the c-rf classes in
 * src/app/app/schedule/schedule-tools.css, the two pages that use them). Presentation and submit handling only: each form calls the same server
 * action as before, with the same fields. What changes is what the screen does around the call:
 * one request per press, a pending label, an optional confirm step, and a failure shown in place
 * (a dropped connection no longer replaces the page with the error screen). */

/** TC-B-14: the scheduling server actions' messages, said the way these pages say things. Unknown text passes through. */
const plainMessages: Record<string, keyof typeof copy.en> = {
  "Choose an approval option or enter a deadline before saving.": "emptyPolicy",
  'For coverage across midnight, add two periods. End the first at 12:00 AM, then start the second at 12:00 AM on the next day.': "splitOvernightCoverage",
  "Staffing requirements must be whole numbers between 1 and 100. Choose whether a designated Lead is required for each unconfigured location.": "minimumStaffMustBeWholeNumber",
  "Targets and maximums must be between 0 and 168 hours.": "targetsMaximumsMustBeFromHours",
  "Enter a valid day, time range, and optional staffing override.": "enterDayStartEndTimeStaff",
  "Coverage window could not be saved. Check duplicate periods, active positions, and whole-number quantities from 1 to 100.": "couldnAddPeriodMayAlreadyExist",
  "Settings could not be saved. Your entries are preserved.": "couldnSaveChangesTheyStillHere",
  "Coverage window could not be saved. Your entries are preserved.": "couldnAddPeriodEntriesAreStill",
  "Choose active positions and whole-number quantities from 1 to 100. Clear inactive quotas or reactivate their positions.": "useWholeNumbersFromClearQuantities",
  "Review approval mode and whole-number deadlines. Blank is unknown; completion advance must not exceed submission advance.": "checkHowRequestsAreApprovedUse",
  "Only an active Owner can save this policy.": "onlyOwnerCanSavePolicy",
};
function plain(message: string, lang: PortalLang) {
  const key = plainMessages[message];
  return key ? copy[lang][key] : message;
}

/** A saved line carries the app's one done mark (BDoneMark at its 36px row size; the line's layout is in
 * premium-wave-a.css, "Saved lines"). Decorative; the words say what was saved. */
function SavedMark() {
  return <BDoneMark />;
}

type Submit = { label: string; pendingLabel: string; ariaLabel?: string; className: string; kind?: "primary" | "secondary" | "danger"; icon?: ReactNode };

/** A server-action form that keeps its page on failure. With `confirm`, the first press asks first. */
export function ActionForm({ action, submit, failure, confirm, className, children, afterSubmit }: {
  action: (data: FormData) => Promise<unknown> | unknown;
  submit: Submit;
  failure: string;
  confirm?: { prompt: string; keepLabel: string };
  className?: string;
  children?: ReactNode;
  afterSubmit?: ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const busy = useRef(false), asked = useRef(false);
  const askRef = useRef<HTMLButtonElement>(null), openRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!asked.current) return; const target = (asking ? askRef : openRef).current; target?.focus(); if (asking) target?.closest(".c-rf-confirm")?.scrollIntoView({ block: "nearest" }); }, [asking]);
  const errorRef = useRef<HTMLParagraphElement>(null);
  // IS-B26: a failure comes into view above the tab bar.
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: "nearest" }); }, [error]);
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    if (confirm && !asking) { asked.current = true; setAsking(true); return; }
    const data = new FormData(event.currentTarget);
    busy.current = true; setError("");
    startTransition(async () => {
      try { await action(data); }
      catch (failureCause) { unstable_rethrow(failureCause); setError(failure); }
      finally { busy.current = false; }
    });
  }
  const label = pending ? submit.pendingLabel : submit.label;
  return <form className={className} onSubmit={send} data-confirming={asking || undefined} aria-busy={pending || undefined}>
    {children}
    {asking ? <div className="c-rf-confirm" role="group" aria-label={confirm!.prompt}>
      <p className="c-rf-text">{confirm!.prompt}</p>
      <div className="c-rf-actions">
        <button ref={askRef} type="submit" className={submit.kind === "danger" ? "c-btn c-btn--danger" : "c-btn"} aria-disabled={pending || undefined} aria-busy={pending || undefined}>{label}</button>
        <button type="button" className="c-btn c-btn--secondary" disabled={pending} onClick={() => { asked.current = true; setAsking(false); }}>{confirm!.keepLabel}</button>
      </div>
    </div> : <button ref={openRef} type="submit" className={submit.className} data-kind={submit.kind === "danger" ? undefined : submit.kind} aria-label={pending ? submit.pendingLabel : submit.ariaLabel} aria-disabled={pending || undefined} aria-busy={pending || undefined}>
      <span aria-live="polite">{label}</span>{submit.icon}
    </button>}
    {afterSubmit}
    {error ? <p ref={errorRef} className="c-rf-error" role="alert"><WarningCircleIcon size={18} weight="bold" aria-hidden="true" /><span>{error}</span></p> : null}
  </form>;
}

const subscribe = () => () => {};

/** Scheduling rules' long staffing and hours form: its status lives in the save bar beside the button. */
export function RulesSaveForm({ action, children, bar, lang = "en" }: {
  action: (data: FormData) => Promise<ConfigurationResult>;
  children: ReactNode;
  bar: boolean;
  lang?: PortalLang;
}) {
  const t = copy[lang];
  // Edits must reach the client change handler before they can become a draft.
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const [pending, setPending] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [result, setResult] = useState<"saved" | string | null>(null);
  const busy = useRef(false), button = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const editedSectionId = useRef<string>(null);
  const focusAfterSave = useRef(false);
  const [savedCount, setSavedCount] = useState(0);
  useLayoutEffect(() => {
    if (pending || result !== "saved" || !focusAfterSave.current) return;
    const section = editedSectionId.current ? document.getElementById(editedSectionId.current)?.closest("details") : null;
    const target = section?.open ? section : formRef.current?.querySelector(".c-rules__rule[open]") ?? section;
    const summary = target?.querySelector("summary");
    if (!summary) return;
    const active = document.activeElement;
    if (active && active !== summary && active !== document.body && active !== document.documentElement) {
      focusAfterSave.current = false;
      return;
    }
    summary.setAttribute("data-rules-save-focus", "");
    if (active !== summary) summary.focus({ preventScroll: true });
    // The action can refresh the page after the receipt appears and blur its heading.
    // Keep the handoff available across that render until the person moves on.
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    const clearHandoff = () => {
      summary.removeAttribute("data-rules-save-focus");
      listeners.abort();
    };
    function endHandoff() {
      focusAfterSave.current = false;
      clearHandoff();
    }
    document.addEventListener("keydown", endHandoff, options);
    document.addEventListener("pointerdown", endHandoff, options);
    document.addEventListener("focusin", event => {
      if (event.target !== summary && event.target !== document.body && event.target !== document.documentElement) endHandoff();
    }, options);
    return clearHandoff;
  }, [children, pending, result]);
  // Focus captures what this editor saw. Only subsequent edits count, including
  // an unchecked box (absent from FormData). Returning to the start is a no-op.
  const startingValues = useRef(new Map<string, string>());
  const changedNames = useRef(new Set<string>());
  function track(target: EventTarget, editing: boolean) {
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement) || !target.name) return;
    const name = target.name;
    const checkbox = target instanceof HTMLInputElement && target.type === "checkbox";
    const value = checkbox ? (target.checked ? target.value : "") : target.value;
    if (!editing) {
      if (!changedNames.current.has(name)) startingValues.current.set(name, value);
      return;
    }
    if (!startingValues.current.has(name)) {
      const initial = target instanceof HTMLSelectElement
        ? Array.from(target.options).find(option => option.defaultSelected)?.value ?? ""
        : checkbox ? (target.defaultChecked ? target.value : "") : target.defaultValue;
      startingValues.current.set(name, initial);
    }
    if (value === startingValues.current.get(name)) changedNames.current.delete(name);
    else {
      changedNames.current.add(name);
      editedSectionId.current = target.closest<HTMLElement>(".c-rules__body")?.id ?? null;
    }
    setHasChanges(changedNames.current.size > 0);
    setResult(null);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !changedNames.current.size) return;
    busy.current = true;
    let restoreFocus: (() => void) | undefined;
    setPending(true); setResult(null);
    try {
      const form = event.currentTarget;
      const data = new FormData(form);
      const focusedSave = document.activeElement === button.current && (event.nativeEvent as SubmitEvent).submitter === button.current;
      data.set("rulesSaveMode", "changes");
      for (const name of changedNames.current) data.append("changedRule", name);
      restoreFocus = preservePendingFields(form);
      const saved = await action(data);
      setResult(saved.error ? plain(saved.error, lang) : "saved");
      if (!saved.error) {
        for (const name of changedNames.current) startingValues.current.set(name, String(data.get(name) ?? ""));
        changedNames.current.clear();
        setHasChanges(false);
        setSavedCount(count => count + 1);
        focusAfterSave.current = focusedSave;
      }
    } catch (error) {
      unstable_rethrow(error);
      setResult(copy[lang].couldnSaveChangesTheyStillHere);
    } finally {
      busy.current = false; setPending(false); restoreFocus?.();
    }
  }
  return <form ref={formRef} onSubmit={submit} onFocusCapture={event => track(event.target, false)}
    onChange={event => track(event.target, true)} className="c-rf" aria-busy={pending || undefined}>
    {/* Leaving Scheduling rules with entries that are not saved asks first (Nov 21, 2026); a save starts clean. */}
    <FormDiscardGuard resetKey={savedCount} lang={lang} />
    <fieldset disabled={!hydrated} aria-disabled={pending || undefined} className="configuration-fields">{children}</fieldset>
    {bar ? <>
      <p className="c-sr" role="status">{result === "saved" ? t.schedulingRulesSaved : ""}</p>
      {hasChanges && !result ? <p className="c-rf-closed-draft" aria-hidden={pending || undefined} style={pending ? { visibility: "hidden" } : undefined}>{t.unsavedChanges}</p> : null}
      {hasChanges || pending || result ? <div className="c-rf-savebar">
        {result === "saved"
          ? <p className="c-rf-saved" aria-hidden="true"><SavedMark /><span>{t.schedulingRulesSaved}</span></p>
          : result
            ? <p className="c-rf-error" role="alert"><WarningCircleIcon size={18} weight="bold" aria-hidden="true" /><span>{result}</span></p>
            : null}
        {hasChanges || pending ? <button ref={button} className="c-btn" type="submit" aria-disabled={pending || undefined} aria-busy={pending || undefined}>{pending ? t.saving : t.saveStaffingHours}</button> : null}
      </div> : null}
    </> : null}
  </form>;
}

/** A smaller settings form (add a coverage period, position quantities): pending label and status beside its button. */
export function InlineConfigForm({ action, children, submit, successText, className, afterSubmit, lang = "en" }: {
  action: (data: FormData) => Promise<ConfigurationResult>;
  children: ReactNode;
  submit: { label: string; pendingLabel: string; kind: "primary" | "secondary" };
  successText: string;
  className?: string;
  afterSubmit?: (pending: boolean) => ReactNode;
  lang?: PortalLang;
}) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<"saved" | string | null>(null);
  const busy = useRef(false);
  const [savedCount, setSavedCount] = useState(0);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const data = new FormData(event.currentTarget);
    busy.current = true;
    const restoreFocus = preservePendingFields(event.currentTarget);
    setPending(true); setResult(null);
    try { const saved = await action(data); setResult(saved.error ? plain(saved.error, lang) : "saved"); if (!saved.error) setSavedCount(count => count + 1); }
    catch { setResult(copy[lang].couldnSaveChangesTheyStillHere); }
    finally { busy.current = false; setPending(false); restoreFocus(); }
  }
  return <form onSubmit={send} className={className ? `c-rf ${className}` : "c-rf"} aria-busy={pending || undefined}>
    {/* Leaving Scheduling rules with entries that are not saved asks first (Nov 21, 2026); a save starts clean. */}
    <FormDiscardGuard resetKey={savedCount} lang={lang} />
    <fieldset aria-disabled={pending || undefined} className="configuration-fields">{children}</fieldset>
    <div className="c-rf-actions"><button className={submit.kind === "secondary" ? "c-btn c-btn--secondary" : "c-btn"} type="submit" aria-disabled={pending || undefined} aria-busy={pending || undefined}>{pending ? submit.pendingLabel : submit.label}</button></div>
    {afterSubmit?.(pending)}
    <p className={result === "saved" ? "c-rf-saved" : "c-sr"} role="status">{result === "saved" ? <><SavedMark /><span>{successText}</span></> : null}</p>
    {result && result !== "saved" ? <p className="c-rf-error" role="alert"><WarningCircleIcon size={18} weight="bold" aria-hidden="true" /><span>{result}</span></p> : null}
  </form>;
}

type PolicySaveReceipt = {revision: number; incomplete: boolean};
const PolicyReceipts = createContext<{receipts: Record<string, PolicySaveReceipt>; save: (scope: string, receipt: PolicySaveReceipt) => void} | null>(null);
/** A confirmed policy receipt survives the access frame's required workspace-version renewal. */
export function PolicyFeedbackProvider({children}:{children:ReactNode}){
 const [receipts, setReceipts] = useState<Record<string, PolicySaveReceipt>>({});
 return <PolicyReceipts.Provider value={{receipts, save: (scope, receipt) => setReceipts(previous => ({...previous, [scope]: receipt}))}}>{children}</PolicyReceipts.Provider>;
}

const PolicyOrder = createContext<{ error: boolean; id: string }>({ error: false, id: "" });

/** The field and its order message share React state, including any existing help description. */
export function PolicyCompletionInput(props:ComponentProps<'input'>){
 const {error,id}=useContext(PolicyOrder);
 const description=[props['aria-describedby'],error?id:undefined].filter(Boolean).join(' ')||undefined;
 return <input {...props} aria-invalid={error||undefined} aria-describedby={description}/>;
}

/** IS-B28: the trade policy's order message, placed under the finishing-time field it describes. */
export function PolicyOrderError() {
  const { error, id } = useContext(PolicyOrder);
  const t = copy[usePortalLang()];
  return error ? <span className="c-rf-error" id={id} role="alert"><WarningCircleIcon size={18} weight="bold" aria-hidden="true" /><span>{t.finishingTimeCanBeMoreMinutes}</span></span> : null;
}

/** Trade or coverage policy for one workflow (Owner). Same request as the shared PolicySaveForm (expected
 * revision and one server invalidation), plus a pending label and IS-B23's check that finishing can't be
 * asked earlier than asking. */
export function PolicyForm({ scope, revision, initiallyIncomplete, action, saveLabel, children }: {
  scope: "swap" | "coverage";
  revision: number;
  initiallyIncomplete: boolean;
  action: (data: FormData) => Promise<PolicyWriteResult>;
  saveLabel: string;
  children: ReactNode;
}) {
  const receipt=useContext(PolicyReceipts);
  const form=useRef<HTMLFormElement>(null);
  const feedback=useRef<HTMLParagraphElement>(null);
  const warning=useRef<HTMLParagraphElement>(null);
  const submitFocus=useRef<Element|null>(null);
  const lang = usePortalLang();
  const t = copy[lang];
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const [, transition] = useTransition();
  const [currentRevision, setRevision] = useState(revision);
  const [incomplete, setIncomplete] = useState(initiallyIncomplete);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<({tone: "saved"} & PolicySaveReceipt) | {tone: "error" | "conflict"; text: string} | null>(null);
  const [edited,setEdited]=useState(false);
  const [orderError, setOrderError] = useState(false);
  const busy = useRef(false);
  const orderId = useId();
  const savedReceipt=receipt?.receipts[scope];
  const confirmed = !edited && !pending && savedReceipt?.revision === currentRevision ? savedReceipt : null;
  const saved = message?.tone === "saved" ? message : message ? null : confirmed;
  const failure = message?.tone === "saved" ? null : message;
  const showIncomplete = !pending && !failure && !orderError && (saved?.incomplete ?? incomplete);
  const incompleteText = scope === "coverage"
    ? saved ? t.coverageSavedIncomplete : t.coverageIncomplete
    : saved ? t.tradesSavedIncomplete : t.tradesIncomplete;
  useLayoutEffect(()=>{
   if(!saved&&!failure)return;
   const details=form.current?.closest('details');if(saved&&details)details.open=true;
   const active=document.activeElement;
   const saveButton=form.current?.querySelector<HTMLButtonElement>('button[type="submit"]');
   if(active===document.body||active===form.current||active===submitFocus.current||active===saveButton){
    if(saved)saveButton?.focus({preventScroll:true});
    // Feedback follows Save and can sit under the fixed tab bar at large text sizes.
    const tabBar=form.current?.closest('.app-shell')?.querySelector('.mobile-nav')?.getBoundingClientRect();
    const padding=parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom)||0;
    const availableBottom=Math.min(window.innerHeight-padding,tabBar?.height ? tabBar.top : window.innerHeight);
    const notice=saved?feedback.current:warning.current;
    const excess=(notice?.getBoundingClientRect().bottom??0)-availableBottom;
    if(excess>0)window.scrollBy({top:Math.ceil(excess),behavior:'instant'});
   }
   submitFocus.current=null;
  },[saved,failure]);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const data = new FormData(event.currentTarget);
    const ask = String(data.get("submissionAdvanceMinutes") ?? ""), finish = String(data.get("completionAdvanceMinutes") ?? "");
    const finishField = event.currentTarget.elements.namedItem("completionAdvanceMinutes") as HTMLInputElement | null;
    if (ask !== "" && finish !== "" && Number(finish) > Number(ask)) {
      setOrderError(true); setMessage(null);
      finishField?.focus();
      return;
    }
    setOrderError(false);
    data.set("expectedRevision", String(currentRevision));
    busy.current = true;
    submitFocus.current=document.activeElement;
    const restoreFocus = preservePendingFields(event.currentTarget);
    setPending(true); setMessage(null);
    transition(async () => {
    try {
      const next = await action(data);
      if (next.status === "saved") {
        const incomplete = !data.get("mode") || ask === "" || finish === "";
        const saved = {revision: next.revision, incomplete};
        setIncomplete(incomplete);
        setRevision(next.revision);
        setEdited(false);
        receipt?.save(scope, saved);
        setMessage({tone: "saved", ...saved});
      }
      else if (next.status === "invalid") setMessage({ tone: "error", text: next.fieldErrors.map(item => plain(item.message, lang)).join(" ") });
      else setMessage({ tone: "conflict", text: t.policyChangedReloadSeeCurrentValues });
    } catch {
      setMessage({ tone: "conflict", text: t.couldnSavePolicyReloadSeeCurrent });
    } finally { busy.current = false; setPending(false); restoreFocus(); }
    });
  }
  return <form ref={form} onInput={()=>{setEdited(true);setMessage(null);setOrderError(false);}} onSubmit={send} className="c-rf" aria-busy={pending || undefined} data-order-error={orderError || undefined}>
    <input type="hidden" name="expectedRevision" value={currentRevision} />
    <PolicyOrder.Provider value={{ error: orderError, id: orderId }}><fieldset disabled={!hydrated} className="configuration-fields c-rf__fields" aria-disabled={pending || undefined}>{children}</fieldset></PolicyOrder.Provider>
    <div className="c-rf-actions"><button type="submit" tabIndex={0} disabled={!hydrated} className="c-btn c-btn--secondary" aria-disabled={pending || undefined} aria-busy={pending || undefined}>{pending ? t.saving : saveLabel}</button></div>
    <p ref={feedback} className={showIncomplete ? "c-rf-incomplete" : saved ? "c-rf-saved" : "c-sr"} role="status">
      {showIncomplete ? <><WarningCircleIcon size={18} weight="bold" aria-hidden="true" /><span>{incompleteText}</span></> : saved ? <><SavedMark /><span>{t.policySaved}</span></> : null}
    </p>
    {failure ? <><p ref={warning} className="c-rf-error" role="alert"><WarningCircleIcon size={18} weight="bold" aria-hidden="true" /><span>{failure.text}</span></p>{failure.tone === "conflict" ? <div className="c-rf-actions"><button type="button" className="c-btn c-btn--secondary" onClick={() => window.location.reload()}>{t.reloadCurrentPolicy}</button></div> : null}</> : null}
  </form>;
}

/** IS-B30: WebKit doesn't apply scroll-padding when Tab moves focus, so a focused field can land under the
 * tab bar or the save bar. This nudges the page by the same padding the stylesheet sets. Renders nothing. */
export function KeepFocusClear() {
  useEffect(() => {
    const onFocus = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.getBoundingClientRect) return;
      const style = getComputedStyle(document.documentElement);
      const top = parseFloat(style.scrollPaddingTop) || 0, bottom = parseFloat(style.scrollPaddingBottom) || 0;
      const box = target.getBoundingClientRect();
      // Only keyboard focus, and only a target that fits: a click on page content focuses the tall <main>, which must not scroll.
      if (!target.matches(":focus-visible") || box.height > window.innerHeight - top - bottom) return;
      if (box.bottom > window.innerHeight - bottom) window.scrollBy({ top: box.bottom - (window.innerHeight - bottom) });
      else if (box.top < top) window.scrollBy({ top: box.top - top });
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);
  return null;
}
