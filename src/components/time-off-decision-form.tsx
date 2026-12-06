"use client";

import { useEffect, useRef, useState, type ReactNode, type FormEvent } from "react";
import { isNextRouterError } from "next/dist/client/components/is-next-router-error";
import { checkTimeOffDecision, reviewTimeOffAction } from "@/app/app/requests/actions";
import { BCallout } from "@/components/owner-b/b-kit";
import "./time-off-decision-form.css";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { TIME_COPY } from "@/components/time-copy";

/** Audit NV-AUDIT-05 (Nov 19, 2026): a time-off decision whose answer never arrives. The server may already have saved it
 * (the connection dropped after it finished, or the server failed part way), so the Manager is told it isn't confirmed
 * yet, never "Nothing was changed" (the page's error screen, where this used to land). Decline and Approve step aside
 * until the Manager checks, so nothing is sent twice by a blind second tap; the check reads the request again: its own
 * page shows the decision if it was saved, and a request still waiting brings the buttons back.
 *
 * The action, its fields and its redirects are unchanged: a redirect or not-found from the server still reaches Next's
 * router. Used by the request page, the Waiting list and Things to do. */
export function TimeOffDecisionForm({ id, className, label, checkHref, waitingLine, children }: {
  id?: string; className?: string; label?: string;
  /** What the form says when the check finds the request unchanged (cancelling an approval: "still approved"). */
  waitingLine?: string;
  /** The request's own page, opened by the check. Leave it out on that page: the check reads it again in place. */
  checkHref?: string;
  children: ReactNode;
}) {
  const t = TIME_COPY[usePortalLang()];
  const [recovery, setRecovery] = useState<'unknown'|'waiting'|'saved'|'changed'|'denied'|null>(null);
  const [checking, setChecking] = useState(false);
  const attempt = useRef<{id:string; decision:string; note:string|null}|null>(null);
  // The receipt link is drawn from state; the ref keeps the same attempt for check() inside one turn.
  const [attempted, setAttempted] = useState<{id:string; decision:string}|null>(null);
  const reading = useRef(false);
  const notice = useRef<HTMLDivElement>(null);
  const submitting = useRef(false);
  function explicitDecision(event: FormEvent<HTMLFormElement>) {
    const button = (event.nativeEvent as SubmitEvent).submitter;
    // An absent/default submitter is not a decision. Lock synchronously before React updates pending.
    if (submitting.current || !(button instanceof HTMLButtonElement) || button.form !== event.currentTarget
      || button.disabled || button.name !== "decision" || !["APPROVED", "DENIED", "CANCELLED"].includes(button.value)) {
      event.preventDefault(); return;
    }
    submitting.current = true;
  }
  async function check() {
    const original = attempt.current;
    if (!original || reading.current) return;
    reading.current = true;
    setChecking(true);
    try {
      const state = await checkTimeOffDecision(original.id, original.decision, original.note);
      setRecovery(state === 'unavailable' ? 'unknown' : state);
    } catch (error) {
      if (isNextRouterError(error)) throw error;
      setRecovery('unknown');
    } finally { reading.current = false; setChecking(false); }
  }
  async function decide(formData: FormData) {
    attempt.current = {id:String(formData.get('requestId') ?? ''), decision:String(formData.get('decision') ?? ''),
      note: typeof formData.get('declineNote') === 'string' ? String(formData.get('declineNote')).trim() || null : null};
    setAttempted({id: attempt.current.id, decision: attempt.current.decision});
    setRecovery(null);
    try { await reviewTimeOffAction(formData); }
    catch (error) {
      if (isNextRouterError(error)) throw error;
      setRecovery('unknown');
      await check();
    } finally { submitting.current = false; }
  }
  useEffect(() => { if (recovery) notice.current?.focus(); }, [recovery]);
  const original=attempted;
  const requestHref = `/app/requests?tab=pending&requestId=${encodeURIComponent(original?.id ?? '')}`;
  const destination = original?.decision === 'CANCELLED' ? requestHref + '&from=approved' : checkHref ?? requestHref;
  const receiptHref = destination + (destination.includes('?') ? '&' : '?') + 'confirmation=checked';
  return <form id={id} action={decide} onSubmit={explicitDecision} className={className} aria-label={label}>
    {recovery && recovery !== 'waiting' ? <div ref={notice} tabIndex={-1} className="tod-unknown">
      {recovery === 'unknown' ? <BCallout tone="amber" icon="unknown" role="alert" title={t.notConfirmed}
        action={<button type="button" className="b-btn b-btn--quiet" disabled={checking} onClick={check}>{checking ? t.checking : t.checkRequest}</button>}>
        {t.answerDidntArrive}
      </BCallout> : <BCallout tone={recovery === 'saved' ? "green" : "amber"} role="status"
        action={recovery === 'denied' ? undefined : {label:t.viewRequest,href:receiptHref}}>
        {recovery === 'saved' ? t.decisionRecorded : recovery === 'denied' ? t.accessChanged : t.decidedElsewhere}
      </BCallout>}
    </div> : <>
      {recovery === 'waiting' ? <div className="tod-waiting" ref={notice} tabIndex={-1} role="status">{waitingLine ?? t.stillWaiting}</div> : null}
      {children}
    </>}
  </form>;
}
