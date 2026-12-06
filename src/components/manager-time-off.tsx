import {employeeLeaveDecisionAt,employeeLeaveStatus} from '@/lib/employee-leave-status';
import { balanceFromReviewHref } from '@/components/time-off-admin/review-navigation';
import { RequestPaidDetails } from '@/components/time-off-admin/request-paid-details';
import {ScopedReadFrame} from '@/components/company-access/scoped-read-frame';
import type { AccessFailure } from "@/lib/company-access/model";
import type { PortalLang } from "@/lib/i18n/portal-lang";
import { managerTimeOffCopy, timeOffText } from "@/components/manager-time-off-copy";
import { dateText, instantDateText, timeText } from "@/components/employee-mobile/mobile-format";
import { readPortalLanguage } from "@/lib/activation/language.server";
import { listEmployees } from "@/lib/data/employees";
import { ownerNames } from "@/components/owner-only-notice";
import { permissionCopy } from "@/components/workforce/permission-copy";
import { CancelApproval } from "@/components/time-off-admin/cancel-approval";
import { ptoCopy } from "@/components/time-off-admin/copy";
import {OperationalUnavailable} from '@/components/company-access/operational-unavailable';
import {requireSessionMutationProof} from '@/lib/auth/session';
import { TimeOffReviewActions } from "@/components/time-off-review-actions";
import { MANAGER_ROLES, requireRoles } from "@/lib/auth/permissions";
import { listWorkforceLeave, type TimeOffListItem } from "@/lib/data/requests";
import { TimeOffDecisionForm } from "@/components/time-off-decision-form";
import { formatTimeRange, weekStartFor } from "@/lib/date-utils";
import { CorpPill } from "@/components/corp/corp";
import { agoLabel, initialsOf, QuietHeader, QuietList, QuietNav, QuietPage, QuietRow } from "@/components/quiet/quiet";
import { CorpAvatar, CorpCard, CorpNav, CorpNote, CorpPage, CorpRow, CorpRows, CorpSegments, CorpTitle } from "@/components/corp/corp";
import "./manager-time-off.css";
import { inboxFilter } from "@/lib/action-center/inbox";
import { LeaveConflictCheck, ApprovedLeaveRepairs } from "@/components/leave-staffing/conflict-check";
import { LeaveTabLabel } from "./leave-tab-label";
import { countLabel } from "./corp/corp";
import { DeclineNote } from "./leave-decline-note";
import { TimeOffWaitingList } from "@/components/time-off-waiting-list";
import { RequestFace } from "@/components/request-face";
import { WholeParts } from "@/components/time-off-waiting-list";
import { BButtonLink, BChip, BState } from "@/components/owner-b/b-kit";
import { DecisionResult } from "@/components/owner-b/decision-parts";
import { KeptResultRow } from "@/components/owner-b/kept-result";
import { CalendarMinusIcon } from "@phosphor-icons/react/dist/ssr/CalendarMinus";

const tabs = [
  { id: "pending", status: "PENDING" },
  { id: "approved", status: "APPROVED" },
  // Jose (Dec 5, 2026): Declined lists only requests a reviewer declined. An approval cancelled later is not a decline;
  // it lives with the withdrawn requests under "Withdrawn and cancelled requests" (tab=closed).
  { id: "declined", status: "DENIED" },
] as const;





type PendingRequest = TimeOffListItem;

/** F6: one request on its own page. Back names where the manager came from;
 * the decision returns there (D-5). Dates, length and the note come first (O1). */
type Origin = { from: "home" | "inbox" | "requests"; filter: string; item?: string };
/** IS-P4-11: Back to Inbox keeps the Inbox's selected item (`?item=TIME_OFF:<id>`), as the browser's Back does. */
const inboxItem = (item?: string) => item && /^[A-Z_]{1,40}:[A-Za-z0-9_.-]{1,120}$/.test(item) ? item : undefined;
const backTo = ({ from, filter, item }: Origin, lang: PortalLang) => {
  const t = managerTimeOffCopy[lang];
  if (from === "requests") return { href: "/app/requests/hub", label: lang === "es" ? "Solicitudes" : "Requests" };
  if (from === "home") return { href: "/app", label: t.home };
  const query = new URLSearchParams();
  if (filter !== "all") query.set("filter", filter);
  if (item) query.set("item", item);
  const search = query.toString();
  return { href: search ? `/app/inbox?${search}` : "/app/inbox", label: t.inbox };
};

function requestDay(date: string, lang: PortalLang) {
  const day = dateText(date, lang, { weekday: "short", month: "short", day: "numeric" });
  return lang === "es" ? day.replace(",", "") : day;
}

function whenLabel(request: PendingRequest, lang: PortalLang) {
  const { title, length } = requestDates(request, lang);
  return `${request.startTime && request.endTime ? requestDay(request.startDate, lang) : title} · ${length}`;
}

type DecidedRequest = TimeOffListItem;

/** The dates and the length stay separate facts in the focused review. */
function requestDates(request: PendingRequest, lang: PortalLang) {
  const t = managerTimeOffCopy[lang];
  const days = Math.round((Date.parse(`${request.endDate}T12:00:00Z`) - Date.parse(`${request.startDate}T12:00:00Z`)) / 86_400_000) + 1;
  const start = requestDay(request.startDate, lang);
  const title = request.startDate === request.endDate ? start : `${start} – ${requestDay(request.endDate, lang)}`;
  const length = request.startTime && request.endTime ? timeText(formatTimeRange(request.startTime, request.endTime), lang) : days === 1 ? t.allDay : timeOffText(t.daysOther, { count: days });
  return { title, length };
}

function requestAge(at: string, now: string, lang: PortalLang) {
  if (lang === "en") return agoLabel(at, now);
  const t = managerTimeOffCopy[lang];
  const duration = agoLabel(at, now, true);
  return duration === managerTimeOffCopy.en.justNow ? t.justNow : timeOffText(t.ago, { duration });
}

/** When a request was sent in the company’s time zone. */
function sentLabel(createdAt: string | undefined, timeZone: string, lang: PortalLang) {
  if (!createdAt) return null;
  try {
    const t = managerTimeOffCopy[lang];
    const day = instantDateText(createdAt, lang, { timeZone, weekday: "short", month: "short", day: "numeric" });
    const time = timeText(instantDateText(createdAt, lang, { timeZone, hour: "numeric", minute: "2-digit" }), lang);
    const template = lang === "es" && time.startsWith("1:") ? t.sent.replace("a las", "a la") : t.sent;
    return timeOffText(template, { day, time });
  } catch { return null; }
}

/** F6 / Release 1 (board O-RequestDetail): one request on its own page. Who asked (Waiting), the dates and their note, that
 * week's schedule, who else is off then, and Decline / Approve. Back names where the manager came from; the decision
 * returns there (D-5). */
/* SCRUM-215 (contract: Team Time Off): an approval larger than the person's balance leaves the request waiting. A refused
 * or stale decision names both causes: the request changed, or it reaches a location outside this Manager's grant. */
function FocusedReview({ request, origin, error, others, timeZone, lang, isOwner }: { isOwner: boolean; request: PendingRequest; origin: Origin; error?: string; others: DecidedRequest[] | null; timeZone: string; lang: PortalLang }) {
  const t = managerTimeOffCopy[lang];
  const week = weekStartFor(request.startDate);
  const dates = requestDates(request, lang);
  const first = request.employeeName.split(/\s+/)[0] || request.employeeName;
  const sent = sentLabel((request as { createdAt?: string }).createdAt, timeZone, lang);
  const offNames = others ? [...new Set(others.filter(other => other.employeeId !== request.employeeId && other.startDate <= request.endDate && other.endDate >= request.startDate).map(other => other.employeeName))] : null;
  // Copy table 15: "Also off that day · No one".
  const offLabel = request.startDate === request.endDate ? t.offDay : t.offDays;
  return <CorpPage className="c-request c-page--narrow" labelledBy="request-title">
    <CorpNav back={backTo(origin, lang)} title={t.request} titleId="request-nav-title" phoneOnly />
    {/* Closing F1 (NV-268): the card below names the person, so the band doesn't repeat it. */}
    <CorpTitle id="request-title" title={t.request} wide />
    {error ? <p className="c-error" role="alert">{error === "pto-overlap" ? t.ptoOverlap : error === "pto-balance" ? t.ptoBalance : t.changed}</p> : null}
    {/* Review B6 (NV-093): one request card: who and its amber Waiting status, the dates, their note and when it was sent,
      * then that week's schedule and who else is off as rows of the same card. */}
    <CorpCard ariaLabel={timeOffText(t.card, { name: request.employeeName })}>
      <div className="c-request__who">
        <CorpAvatar name={request.employeeName} initials={initialsOf(request.employeeName)} large />
        <span className="c-row__main"><span className="c-row__title c-row__title--b">{request.employeeName}</span></span>
        <span className="c-request__state"><CorpPill tone="amber">{t.waiting}</CorpPill></span>
      </div>
      <div className="c-request__body">
        <span className="c-big">{dates.title}</span>
        <span className="c-line2">{dates.length}</span>
        <RequestPaidDetails request={request} lang={lang} />
        {request.reason ? <p className="c-request__note">{`“${request.reason}”`}</p> : <p className="c-line3">{t.noNote}</p>}
        {sent ? <span className="c-line3">{sent}</span> : null}
      </div>
      <CorpRows label={t.week}>
        {isOwner && request.ptoPolicyId ? <li><CorpRow href={balanceFromReviewHref(request.employeeId, request.id, origin)} title={ptoCopy(lang).accountTitle} chevron /></li> : null}
        {error === "pto-overlap" ? <li><CorpRow href="/app/requests?tab=approved" title={t.approvedList} chevron /></li> : null}
        <li><CorpRow href={`/app/schedule?week=${encodeURIComponent(week)}`} bold title={t.seeSchedule} chevron /></li>
        {offNames ? <li><CorpRow title={offLabel} value={offNames.length ? offNames.join(", ") : t.none} valueTone="soft" /></li> : null}
      </CorpRows>
    </CorpCard>
    {/* Nov 9, 2026: the published shifts this time off overlaps, and what approving does to them, before Approve. */}
    <LeaveConflictCheck request={{ id: request.id, startDate: request.startDate, endDate: request.endDate }} employeeName={request.employeeName} />
    {/* Review B6 (NV-093): the decision is one footer: who hears about it, then Decline and Approve, on the right. */}
    <div className="c-request__foot">
      <CorpNote>{timeOffText(t.notified, { name: first })}</CorpNote>
      {/* Audit NV-AUDIT-05 (Nov 19, 2026): a lost answer reads "not confirmed yet" here, with a check that reads this page again. */}
      <TimeOffDecisionForm id="review-time-off" className="c-request__decide" label={timeOffText(t.review, { name: request.employeeName })}>
        <input type="hidden" name="requestId" value={request.id} />
        <input type="hidden" name="returnTo" value={origin.from} />
        <input type="hidden" name="returnFilter" value={origin.filter} />
        <TimeOffReviewActions name={request.employeeName} corp />
      </TimeOffDecisionForm>
    </div>
  </CorpPage>;
}

/** Codex C1: who decided and when, once the read includes it: "Approved by Dana Kim · Oct 2". */
type ClosedStatus = "APPROVED" | "DENIED" | "CANCELLED";
function decisionWord(status:ClosedStatus,request:TimeOffListItem,lang:PortalLang){
  const t=managerTimeOffCopy[lang];
  if(status==="CANCELLED")return employeeLeaveStatus(request)==='WITHDRAWN'?t.withdrawnOne:request.cancelledAt?t.approvalWithdrawn:t.cancelledOne;
  return status==="APPROVED"?t.approvedOne:t.declinedOne;
}
function decisionLine(status: ClosedStatus, request: TimeOffListItem, timeZone: string, lang: PortalLang) {
  const reviewerName = status === "CANCELLED"
    ? request.withdrawnByEmployee ? request.employeeName : request.cancelledByName
    : request.reviewerName;
  const reviewedAt = employeeLeaveDecisionAt({...request,status});
  if (!reviewerName && !reviewedAt && status !== "CANCELLED") return null;
  let on = "";
  try { on = reviewedAt ? instantDateText(reviewedAt, lang, { timeZone, month: "short", day: "numeric" }) : ""; } catch { on = ""; }
  const t = managerTimeOffCopy[lang];
  const state = decisionWord(status,request,lang);
  return `${state}${reviewerName ? timeOffText(t.by, { name: reviewerName }) : ""}${on ? ` · ${on}` : ""}`;
}

/** IS-10: a link to a request that is no longer waiting says so, instead of opening the list. Audit NV-AUDIT-05 (Nov 19,
 * 2026): when the Approved or Declined list holds it, the page says which, by whom and when, so a Manager checking a
 * decision whose answer was lost sees the result that was saved. */
function DecidedReview({ back, decided, timeZone, lang }: { back: { href: string; label: string }; decided: { status: ClosedStatus; request: DecidedRequest } | null; timeZone: string; lang: PortalLang }) {
  const t = managerTimeOffCopy[lang];
  const approved = decided?.status === "APPROVED", line = decided ? decisionLine(decided.status, decided.request, timeZone, lang) : null;
  return <QuietPage>
    <QuietNav back={back} />
    <QuietHeader title={decided ? decided.status==="CANCELLED" ? decisionWord(decided.status,decided.request,lang) : approved ? t.alreadyApproved : t.alreadyDeclined : t.missingRequest} sub={decided ? t.noLongerWaiting : t.missingDetail} />
    {/* Final polish (confirmations A #16): facts lines that wrap whole (BSegs, BWhen), the state as a chip on the name's
      * line, and one tinted way back in the same card (two equal link rows stood under it). */}
    <QuietList label={t.thisRequest} style={{ marginTop: 16 }}>
      {decided ? <QuietRow avatar={<RequestFace name={decided.request.employeeName} initials={initialsOf(decided.request.employeeName)} />}
        title={<span className="q-decided__name">{decided.request.employeeName}<BChip tone={approved ? "green" : "grey"}>{decisionWord(decided.status,decided.request,lang)}</BChip></span>}
        detail={<><WholeParts text={whenLabel(decided.request, lang)} /><RequestPaidDetails request={decided.request} lang={lang} compact />{line ? <span className="q-rt__line"><WholeParts text={line} /></span> : null}<DeclineNote note={decided.request.declineNote} lang={lang} /></>} /> : null}
      <li className="q-decided__back"><BButtonLink href={back.href} kind="ghost">{timeOffText(t.backTo, { page: back.label })}</BButtonLink></li>
    </QuietList>
    {approved && decided ? <ApprovedLeaveRepairs request={decided.request} lang={lang} /> : null}
  </QuietPage>;
}

export async function ManagerTimeOff({ tab, error, reviewed, requestId, from, filter, item, cancelled, decided }: {
  tab?: string; error?: string; reviewed?: string; requestId?: string; from?: string; filter?: string; item?: string; cancelled?: string;
  /** The review action's own redirect flag ("timeoff-approved" or "timeoff-declined"): which decision `reviewed` was. */
  decided?: string;
}) {
  await requireRoles(MANAGER_ROLES);
  const selected = tab === "closed" ? {id:"closed",status:"CANCELLED"} as const : tabs.find(item => item.id === tab) ?? tabs[0];
  const proof = await requireSessionMutationProof();
  const [lang, source] = await Promise.all([
    readPortalLanguage(proof).then(result => result.language).catch(() => "en" as const),
    listWorkforceLeave(proof, selected.status),
  ]);
  const t = managerTimeOffCopy[lang];
  if(source.state==='unavailable'){
    // SCRUM-215: a Manager refused here lacks the Approve time off grant at every location they manage; say so and who decides.
    let closed:{title:string;line:string;lang:'en'|'es'}|undefined;
    if(source.reason==='access_denied'&&proof.employee.role==='MANAGER'){
      const owners=await listEmployees().then(list=>ownerNames(list.filter(e=>e.role==='OWNER'&&e.active!==false).map(e=>`${e.firstName} ${e.lastName}`.trim()))).catch(()=>null);
      const words=permissionCopy(lang);closed={title:words.leaveDeniedTitle,line:words.leaveDenied(owners??(lang==='es'?'Un dueño':'An Owner')),lang};
    }
    // Queue review (Nov 23, 2026): the closed card's way back is Home for every Manager (a company-wide Manager has no
    // "your schedule" of places); a read that failed keeps the location Manager's schedule step.
    return <OperationalUnavailable title={t.unavailable} lang={lang} reason={source.reason} scoped={!closed} closed={closed}/>;
  }
  const {data: requests, timeZone: zone, waitingCount: waiting, authority, observedAt, validForMs} = source;
  const observation = {authority, observedAt, validForMs};

  const focused = selected.status === "PENDING" && requestId ? requests.find(request => request.id === requestId) : undefined;
  const origin: Origin = { from: from === "home" ? "home" : from === "inbox" ? "inbox" : proof.employee.role === "OWNER" ? "requests" : "inbox", filter: inboxFilter(filter ?? "requests"), item: inboxItem(item) };
  if(selected.id==="closed"){
    const returnTab = tabs.find(tab => tab.id === from) ?? tabs[1];
    const back = from === "requests" && proof.employee.role === "OWNER"
      ? backTo(origin, lang)
      : { href: `/app/requests?tab=${returnTab.id}`, label: returnTab.id === "pending" ? t.waiting : returnTab.id === "declined" ? t.declinedList : t.approvedList };
    return <ScopedReadFrame observation={observation}><QuietPage className="q-timeoff">
      <QuietNav back={back}/><QuietHeader title={t.closedHistory}/>
      {requests.length?<QuietList label={t.closedHistory}>{requests.map(request=><QuietRow key={request.id}
        avatar={<RequestFace name={request.employeeName} initials={initialsOf(request.employeeName)}/>} title={request.employeeName}
        detail={<><WholeParts text={whenLabel(request,lang)}/><span className="q-rt__line"><WholeParts text={decisionLine('CANCELLED',request,zone,lang)!}/></span><RequestPaidDetails request={request} lang={lang} compact/></>}/>)}</QuietList>
        :<div className="q-list q-emptycard"><BState kind="empty" title={t.noClosed}/></div>}
    </QuietPage></ScopedReadFrame>;
  }
  if (focused) {
    // Who else is off then: the approved time off this page already reads for its Approved tab, under the same access.
    const approved = await listWorkforceLeave(proof, "APPROVED").catch(() => null);
    return <ScopedReadFrame observation={observation}><FocusedReview request={focused as PendingRequest} origin={origin} error={error}
      others={approved?.state === "ready" ? approved.data : null} timeZone={zone} lang={lang} isOwner={proof.employee.role === "OWNER"} /></ScopedReadFrame>;
  }
  if (selected.status === "PENDING" && requestId && !error) {
    const back = from === "approved" ? { href: "/app/requests?tab=approved", label: t.approvedList } : backTo(origin, lang);
    // Read through the same permission checks as the queues. An unavailable list cannot establish a decision.
    const unavailable = (reason: AccessFailure) => <OperationalUnavailable title={t.unavailable} lang={lang} reason={reason} scoped back={back} />;
    let failure: AccessFailure | undefined;
    for (const status of ["APPROVED", "DENIED", "CANCELLED"] as const) {
      const read = await listWorkforceLeave(proof, status).catch(() => null);
      if (!read || read.state === "unavailable") {
        const reason = read?.reason ?? "read_failed";
        if (reason === "access_denied" || reason === "source_changed") return unavailable(reason);
        failure ??= reason;
        continue;
      }
      if (read.authority !== authority) return unavailable("source_changed");
      const request = read.data.find(row => row.id === requestId);
      if (request) {
        const receiptObservation = { authority: read.authority, observedAt: read.observedAt, validForMs: read.validForMs };
        return <ScopedReadFrame observation={receiptObservation}><DecidedReview back={back} decided={{status, request}} timeZone={read.timeZone} lang={lang} /></ScopedReadFrame>;
      }
    }
    if (failure) return unavailable(failure);
    return <ScopedReadFrame observation={observation}><DecidedReview back={back} decided={null} timeZone={zone} lang={lang} /></ScopedReadFrame>;
  }

  // Quiet (v4, approved Oct 23): the segments carry the waiting count on every tab.
  const limited = source.coverage?.kind === "LOCATIONS";

  // Final polish (confirmations A #8): what the last decision left, named. Approved is the done state; a declined or
  // cancelled request is closed, so it is the grey state with the time off glyph (Truth: never the green mark). The
  // flags are the review action's own redirect; nothing new is read.
  const words = ptoCopy(lang), closedIcon = <CalendarMinusIcon weight="bold" />;
  const nothingWaiting = limited ? words.noReviewableRequests : words.nothingWaiting;
  const next = (line: string) => requests.length ? line : nothingWaiting;
  const result = selected.id === "pending" && reviewed
    ? decided === "timeoff-approved" ? <DecisionResult tone="done" title={words.approvedTitle} line={next(words.approvedLine)} />
      : decided === "timeoff-declined" ? <DecisionResult tone="closed" icon={closedIcon} title={words.declinedTitle} line={next(words.declinedLine)} />
      : <DecisionResult tone="closed" icon={closedIcon} title={words.savedTitle} line={requests.length ? undefined : nothingWaiting} />
    : selected.id === "approved" && cancelled ? <DecisionResult tone="closed" icon={closedIcon} title={words.cancelledTitle} line={words.cancelledLine} /> : null;

  return (<ScopedReadFrame observation={observation}>
    <QuietPage className="q-timeoff">
      <QuietNav back={backTo(origin, lang)} />
      <QuietHeader title={t.title} />
      {/* R12: the kit's segmented control (its thumb slides once the round-2 kit lands). */}
      <CorpSegments label={t.sections} items={tabs.map(item => ({ href: `/app/requests?tab=${item.id}`, current: selected.id === item.id,
        label: <LeaveTabLabel>{countLabel(item.id === "pending" ? waiting ? timeOffText(t.count, { count: waiting }) : t.waiting : t[item.id])}</LeaveTabLabel> }))} />
      {error ? <p className="q-error q-first" role="alert">{error === "self_review" ? t.selfReview : error === "leave_scope" ? t.scopeReview : error === "pto-overlap" ? t.ptoOverlap : error === "pto-balance" ? t.ptoBalance : t.refused}</p> : null}
      {/* Closing F1 (NV-077): each waiting row carries the staffing check and the compact Decline / Approve, as on Things to
        do (this replaces Release 1's "no decision in the list"; the row still opens the request with its shifts).
        Final polish (confirmations A #8, #9, #25): a decision's result is the first row of the list's card (it was a grey
        line on the canvas that pushed the card off the band), and an empty tab is the kit's state card. */}
      {selected.id === "pending" ? <TimeOffWaitingList result={result}
        empty={limited ? { title: words.noReviewableRequests, line: words.scopedReviewDetail } : undefined} requests={requests.map(request => {
        const sent = (request as { createdAt?: string }).createdAt;
        return { id: request.id, employeeName: request.employeeName, avatar: initialsOf(request.employeeName), startDate: request.startDate, endDate: request.endDate,
          ptoPolicyId: request.ptoPolicyId, ptoPolicyLabel: request.ptoPolicyLabel, ptoMinutes: request.ptoMinutes, ownerReviewRequired: request.ownerReviewRequired,
          when: whenLabel(request, lang), ago: sent ? requestAge(sent, source.observedAt, lang) : undefined,
          aged: sent ? Date.parse(source.observedAt) - Date.parse(sent) >= 86_400_000 : undefined, href: `/app/requests?tab=pending&requestId=${encodeURIComponent(request.id)}` };
      })} />
      : requests.length || result ? <QuietList label={selected.id === "approved" ? t.approvedList : t.declinedList} style={{ marginTop: 16 }}><KeptResultRow result={result} lang={lang} />{requests.map(request => {
          // The actual decision line distinguishes a declined request from a withdrawn approval.
          // Keep its recorded actor and decision date; do not infer the status from the tab.
          const when = whenLabel(request, lang);
          const line = decisionLine(request.status as ClosedStatus, request, zone, lang);
          const row = <QuietRow key={request.id} bare={selected.id === "approved"}
            href={selected.id === "approved" ? `/app/requests?tab=pending&requestId=${encodeURIComponent(request.id)}&from=approved` : undefined} avatar={<RequestFace name={request.employeeName} initials={initialsOf(request.employeeName)} />} title={request.employeeName}
            detail={<><WholeParts text={when} /><RequestPaidDetails request={request} lang={lang} compact />{line ? <span className="q-rt__line"><WholeParts text={line} /></span> : null}<DeclineNote note={request.declineNote} lang={lang} /></>} />;
          // PTO screens: an approval can be cancelled; the server gives the paid time back and decides who may do it.
          return selected.id === "approved" ? <li key={request.id} className="pto-approved">{row}<CancelApproval requestId={request.id} name={request.employeeName} when={when} lang={lang} /></li> : row;
        })}</QuietList>
      : <div className="q-list q-emptycard"><BState kind="empty" title={selected.id === "approved" ? t.noApproved : t.noDeclined} line={selected.id === "approved" ? t.approvedEmpty : t.declinedEmpty} /></div>}
      <BButtonLink href={`/app/requests?tab=closed&from=${selected.id}`} kind="ghost">{t.closedHistory}</BButtonLink>
    </QuietPage>
  </ScopedReadFrame>);
}
