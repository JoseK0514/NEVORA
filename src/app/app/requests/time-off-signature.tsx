"use client";

import { OfflineSendNote, failedOffline, offlineSendCopy, useOnline } from "@/components/offline-send";
import Link from "next/link";
import { RequestPolicy } from "@/components/time-off-admin/request-policy";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { EmployeeSubmitButton } from "@/components/employee-submit-button";
import { QuietSheet, SheetCancel } from "@/components/quiet/quiet-sheet";
import { requestTimeOffAction } from "@/app/app/requests/actions";
import {endForLeaveStart} from "@/components/employee-mobile/timeoff-model";
import { PickField } from "@/components/employee-mobile/timeoff";
import "@/components/employee-mobile/timeoff-corp.css";
import { revealFeedback } from "@/lib/reveal-feedback";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { REQUESTS_COPY } from "./requests-copy";

/* New time-off request on the corporate kit (Release 1, board E-TimeOffSheet): a sheet over Time off with Cancel and
 * the title, All day / Part of day, From and To fields (the native pickers laid over the board's field), an optional
 * reason and Send request. Same fields, names, draft memory, failure handling and submit as before (form.nto-form, "Start date"/
 * "End date", "Start time"/"End time"). */

type Draft = { owner: string; partialDay: boolean; startDate: string; endDate: string; startTime: string; endTime: string; reason: string; ptoPolicyId: string };
let unsent: Draft | null = null;


function TimeOffForm({ requestId, draftOwner = "", notice }: { requestId: string; draftOwner?: string; notice?: ReactNode }) {
  const lang = usePortalLang();
  const t = REQUESTS_COPY[lang], o = offlineSendCopy(lang);
  const online = useOnline();
  const kept = draftOwner && unsent?.owner === draftOwner ? unsent : null;
  const [partialDay, setPartialDay] = useState(kept?.partialDay ?? false);
  const [startDate, setStartDate] = useState(kept?.startDate ?? "");
  const [endDate, setEndDate] = useState(kept?.endDate ?? "");
  const [startTime, setStartTime] = useState(kept?.startTime ?? "");
  const [endTime, setEndTime] = useState(kept?.endTime ?? "");
  const [reason, setReason] = useState(kept?.reason ?? "");
  const [ptoPolicyId, setPtoPolicyId] = useState(kept?.ptoPolicyId ?? "");
  useEffect(() => {
    if (!draftOwner) return;
    const empty = !startDate && !endDate && !startTime && !endTime && !reason.trim() && !ptoPolicyId;
    unsent = empty ? null : { owner: draftOwner, partialDay, startDate, endDate, startTime, endTime, reason, ptoPolicyId };
  }, [draftOwner, partialDay, startDate, endDate, startTime, endTime, reason, ptoPolicyId]);
  function changeStart(value: string) {
    setEndDate(endForLeaveStart(startDate, endDate, value));
    setStartDate(value);
  }
  const timesInvalid = !!startTime && !!endTime && startTime >= endTime;
  const [failed, setFailed] = useState(0);
  const failures = useRef(0);
  const feedback = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (failed && feedback.current) revealFeedback(feedback.current); }, [failed]);
  const [offlineFailure, setOfflineFailure] = useState(false);
  async function send(data: FormData) {
    setFailed(0); setOfflineFailure(false);
    try { await requestTimeOffAction(data); }
    catch (error) { unstable_rethrow(error); setOfflineFailure(failedOffline()); setFailed(++failures.current); }
  }
  return <div className="tof-sheet">
    <div className="c-sheet-head"><SheetCancel href="/app/requests" className="c-sheet-head__l">{t.cancel}</SheetCancel><h2 id="timeoff-sheet-title">{t.requestTimeOff}</h2><span /></div>
    <form action={send} className="nto-form tof-form" onSubmit={() => { unsent = null; }}>
    <input type="hidden" name="requestId" value={requestId} />
    <input type="hidden" name="partialDay" value={partialDay ? "on" : ""} />
    {notice}
    <fieldset className="tof-fields">
      <legend className="nv-sr">{partialDay ? t.dateAndTime : t.chooseDates}</legend>
      <div className="c-seg tof-seg" role="group" aria-label={t.howLong}>
        <button type="button" aria-pressed={!partialDay} onClick={() => setPartialDay(false)}>{t.allDay}</button>
        <button type="button" aria-pressed={partialDay} onClick={() => setPartialDay(true)}>{t.partOfDay}</button>
      </div>
      {partialDay ? <>
        <PickField id="timeoff-start-date" name="startDate" type="date" label={t.date} value={startDate} onChange={changeStart} />
        <div className="tof-row">
          <PickField id="timeoff-start-time" name="startTime" type="time" label={t.start} value={startTime} onChange={setStartTime} />
          <PickField id="timeoff-end-time" name="endTime" type="time" label={t.end} value={endTime} min={startTime || undefined} onChange={setEndTime} invalid={timesInvalid} describedBy={timesInvalid ? "timeoff-time-error" : undefined} />
        </div>
        <input type="hidden" name="endDate" value={startDate} />
      </> : <div className="tof-row">
        <PickField id="timeoff-start-date" name="startDate" type="date" label={t.from} value={startDate} onChange={changeStart} />
        <PickField id="timeoff-end-date" name="endDate" type="date" label={t.to} value={endDate} min={startDate || undefined} onChange={setEndDate} />
      </div>}
      <RequestPolicy value={ptoPolicyId} onChange={setPtoPolicyId} dates={{ startDate, endDate, partial: partialDay, startTime, endTime }} lang={lang} />
      <div className="c-field"><label className="c-field__label" htmlFor="timeoff-note">{t.reasonOptional}</label>
        <input id="timeoff-note" className="c-in" type="text" name="reason" maxLength={250} autoComplete="off" value={reason} onChange={event => setReason(event.target.value)} /></div>
    </fieldset>
    {partialDay && timesInvalid ? <p className="c-error" id="timeoff-time-error" role="alert">{t.endAfterStart}</p> : null}
    {failed ? <p ref={feedback} tabIndex={-1} className="c-error" role="alert">{offlineFailure ? o.notSentOffline : <>{t.notSentBefore}<Link href="/login">{t.signInAgain}</Link>.</>}</p> : null}
    <p className="c-note">{t.managerReviews}</p>
    {/* Web catch-up, gap 5: offline, what's typed stays and the button waits for the connection. */}
    <OfflineSendNote online={online} className="c-note tof-offline" />
    <EmployeeSubmitButton className="c-btn c-btn--full" pendingText={t.sending} disabled={(partialDay && timesInvalid) || !online}>{online ? t.sendRequest : o.sendWhenBack}</EmployeeSubmitButton>
  </form></div>;
}

/** The request form as a sheet over Time off; open while the URL says ?tab=new (Plus on Requests, Request time off). */
export function TimeOffSheet({ open, closeHref, requestId, draftOwner, notice }: { open: boolean; closeHref: string; requestId: string; draftOwner?: string; notice?: ReactNode }) {
  const router = useRouter();
  const t = REQUESTS_COPY[usePortalLang()];
  return <QuietSheet open={open} label={t.requestTimeOff} onClose={() => router.replace(closeHref, { scroll: false })}>
    <TimeOffForm key={requestId} requestId={requestId} draftOwner={draftOwner} notice={notice} />
  </QuietSheet>;
}

/** Older links point at a request in the list (#request-…); the request now has its own page, so open it there. */
export function TimeOffHashLink() {
  const router = useRouter();
  useEffect(() => {
    const open = () => {
      try {
        const hash = decodeURIComponent(window.location.hash.slice(1));
        const id = hash.startsWith("request-") ? hash.slice(8) : "";
        if (/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id)) router.replace(`/app/requests?requestId=${encodeURIComponent(id)}`, { scroll: false });
      } catch { /* A malformed hash stays on the list. */ }
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [router]);
  return null;
}
