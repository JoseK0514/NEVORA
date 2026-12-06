import { publishPlanningDate, publishReviewLocation, rosterHref, rosterReturnHref, schedulePublishHref, withRosterReturn } from "@/lib/scheduling/roster-return";
import { routeTitle } from "@/app/app/route-titles";
import Link from "next/link";
import { BellIcon } from "@phosphor-icons/react/dist/ssr/Bell";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/ssr/CheckCircle";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import type { ReactNode } from "react";
import { BSegs, BWhen } from "@/components/owner-b/b-kit";
import { CorpBody, CorpCard, CorpNote, CorpPage, CorpPill, CorpRow, CorpRows } from "@/components/corp/corp";
import { OperationalUnavailable } from "@/components/company-access/operational-unavailable";
import { ScopedReadFrame } from "@/components/company-access/scoped-read-frame";
import { CompactActionLabel } from "@/components/compact-action-label";
import { EmployeeSubmitButton } from "@/components/employee-submit-button";
import { requireSessionMutationProof } from "@/lib/auth/session";
import { MANAGER_ROLES, requireRoles } from "@/lib/auth/permissions";
import { withOperationalCompany } from "@/lib/company-access/operational-scope.server";
import { businessDate } from "@/lib/business-time";
import { addDays, isValidWeekStart, weekStartFor } from "@/lib/date-utils";
import { readPortalLanguage } from "@/lib/activation/language.server";
import { scheduleWords, shortDay, times, weekRange, type ScheduleLang, type ScheduleWords } from "../schedule-copy";
import { listLocations } from "@/lib/data/employees";
import { getSchedulePublishReadiness } from "@/lib/data/schedule-publication-review";
import { listScheduleStatuses, listWeekShifts } from "@/lib/data/schedules";
import { getWorkspace } from "@/lib/data/workspaces";
import { publishDraftsAction } from "./actions";
import { publishScheduleAction, publishScheduleChangesAction } from "../actions";
import { readManagerSchedulePublish, readOperationalPlanningWeek, readSchedulePendingChanges } from "@/lib/company-access/operational-read.server";
import type { SchedulePendingChange } from "@/lib/scheduling/pending-changes";
import { UnconfirmedActionForm } from "@/components/unconfirmed-action-form";
import "@/components/schedule-shift-form.css";
import "./publish.css";

export const generateMetadata = routeTitle("publish");

function PublishButton({ text, warning, words }: { text: string; warning: boolean; words: ScheduleWords["publish"] }) {
  return <EmployeeSubmitButton className="c-btn c-btn--full" pendingText={words.publishing}>
    {warning ? <CompactActionLabel full={text} short={words.publishAnywayShort} /> : text}
  </EmployeeSubmitButton>;
}

/** The Owner builds and reviews the full week. Managers review their publication locations. A held change's field names
 * are the table's `publish.fields` (Added, Removed, Person changed …). */
const hm = (value: string) => { const [h, m] = value.split(":").map(Number); return `${(h % 12) || 12}:${String(m).padStart(2, "0")} ${h < 12 || h === 24 ? "AM" : "PM"}`; };
/** Final polish (Nov 20, 2026; confirmations review A #19): a held change's facts, each whole and none said twice. The
 * chip already says Added or Removed, so those rows read "Wed, Nov 4 · 8:00 AM – 4:00 PM"; a changed shift names what
 * changed ("Tue, Nov 3 · Time changed · 12:00 PM – 8:00 PM → 2:00 PM – 8:00 PM"). A time range is full at every
 * width (`BWhen`, Nov 23, 2026) and never splits inside a time. */
function ChangeDetail({ change, lang, locations }: { change: SchedulePendingChange; lang: ScheduleLang; locations: ReadonlyMap<string, string> }) {
  const span = (value: SchedulePendingChange["before"]) => value ? times(`${hm(value.startTime)} – ${hm(value.endTime)}`, lang) : "";
  const what = change.kind === "CHANGED" ? change.fields.map(field => scheduleWords(lang).publish.fields[field]).join(", ") : null;
  const moved = change.kind === "CHANGED" && change.fields.includes("TIME") && change.before && change.after;
  const from = change.before && locations.get(change.before.locationId), to = change.after && locations.get(change.after.locationId);
  const place = from && to && from !== to ? `${from} → ${to}` : null;
  const when: ReactNode = moved ? <><BWhen lang={lang} text={span(change.before)} />{" → "}<BWhen lang={lang} text={span(change.after)} /></>
    : span(change.after ?? change.before) ? <BWhen lang={lang} text={span(change.after ?? change.before)} /> : null;
  return <BSegs parts={[shortDay(change.date, lang), what, place, when]} />;
}
/** One readiness warning: the amber Warning glyph (18px), the count at 600, then what it counts. */
function Warn({ count, text }: { count?: number; text: string }) {
  return <li><WarningIcon className="c-publish__warn-ic" size={18} weight="bold" aria-hidden="true" /><span>{count !== undefined ? <><b className="c-num">{count}</b>{" "}</> : null}{text}</span></li>;
}

export default async function BuildAndPublishPage({ searchParams }: { searchParams: Promise<{ week?: string; review?: string; check?: string; location?: string; rosterReturn?: string; planningDate?: string }> }) {
  const session = await requireRoles(MANAGER_ROLES);
  const params = await searchParams;
  const workspace = await getWorkspace();
  const today = businessDate(new Date(), workspace.timeZone), currentWeek = weekStartFor(today);
  const weekStart = params.week && isValidWeekStart(params.week) ? params.week : currentWeek;
  const proof = await requireSessionMutationProof();
  let lang: ScheduleLang = "en"; try { lang = (await readPortalLanguage(proof)).language; } catch { /* English */ }
  const t = scheduleWords(lang).publish;
  const range = (week: string) => weekRange(week, lang);
  // Publish changes (Jose, Oct 29): edits to a published week wait here until the Owner publishes them once.
  const owner = session.role === "OWNER";
  const returnTo = rosterReturnHref(params.rosterReturn);
  const rosterLocation = owner ? publishReviewLocation(returnTo) : undefined;
  const locationId = owner ? params.location ?? rosterLocation : undefined;
  if (rosterLocation && rosterLocation !== locationId) return <OperationalUnavailable lang={lang} title={t.unavailable} reason="access_denied" />;
  const planningDate = owner ? publishPlanningDate(weekStart, params.planningDate) : undefined;
  const source = owner ? await withOperationalCompany(proof, async () => {
    const [allLocations, statuses, shifts, pendingRead, planning] = await Promise.all([
      listLocations(), listScheduleStatuses(weekStart).catch(() => null), listWeekShifts({ weekStart }),
      readSchedulePendingChanges(proof, { weekStart, ...(locationId ? { locationId } : {}) }).catch(() => null),
      planningDate ? readOperationalPlanningWeek(proof, planningDate).catch(() => null) : null,
    ]);
    const locations = locationId === undefined ? allLocations : allLocations.filter(location => location.id === locationId);
    const pending = pendingRead?.state === "ready" ? pendingRead.data : null;
    // Plain data only: this result also travels to the client read frame.
    const statusById: Record<string, string | null> = Object.fromEntries(locations.map(location => [location.id, statuses ? statuses.find(row => row.locationId === location.id)?.status ?? "NONE" : null]));
    // review=1: the drafts being published; review=changes: the published locations whose changes are being published.
    const reviewed = params.review === "1" ? locations.filter(location => statusById[location.id] === "DRAFT" || (pending?.hasPendingChanges && statusById[location.id] === "PUBLISHED")) : params.review === "changes" ? locations.filter(location => statusById[location.id] === "PUBLISHED") : [];
    const review = await Promise.all(reviewed.map(async location => ({ location, readiness: await getSchedulePublishReadiness(weekStart, location.id) })));
    return {
      locations: locations.map(location => ({
        ...location,
        status: statusById[location.id],
        shiftCount: shifts.filter(shift => shift.locationId === location.id && !shift.isCalloutApproved).length,
      })),
      incomplete: !statuses || !pending || (locationId !== undefined && !locations.length) || (planningDate && planning?.state !== "ready"),
      planningWeeks: planning?.state === "ready" ? [...new Set(planning.data.days.map(day => day.scheduleWeekStart))] : [],
      planningStart: planning?.state === "ready" ? planning.data.startDate : undefined,
      pending, review: review.filter(item => item.readiness.hasWarnings),
    };
  }) : await readManagerSchedulePublish(proof, {
    weekStart,
    ...(params.review === "1" && params.location !== undefined ? { reviewLocationId: params.location } : {}),
  });
  // QA A3-05 (Nov 21, 2026): a Manager's read is refused when no location grants Publish schedules. Name that grant and who
  // gives it, instead of "Company-wide access needed… Sign in again".
  if (source.state === "unavailable") return <OperationalUnavailable lang={lang} title={t.unavailable} reason={source.reason}
    closed={!owner && source.reason === "access_denied" ? { title: t.permissionTitle, line: t.permissionLine, ...(lang === "es" ? { lang } : {}) } : undefined} />;
  if ("incomplete" in source.data && source.data.incomplete) return <OperationalUnavailable lang={lang} title={t.unavailable} reason="read_failed" />;
  const { locations, review } = source.data;
  const locationNames = new Map(locations.map(location => [location.id, location.shortName]));
  const pending = "pending" in source.data ? source.data.pending : null;
  const drafts = locations.filter(location => location.status === "DRAFT");
  // QA A3-05: a Manager's read lists only the locations they may publish, so a ready read means they can publish them.
  const reviewedChanges = params.review === "changes" && review.length > 0;
  const managerCanPublish = !owner && "publishLocationIds" in source.data && source.data.publishLocationIds.length > 0;
  const when = weekStart === currentWeek ? t.thisWeek : weekStart === addDays(currentWeek, 7) ? t.nextWeek : weekStart === addDays(currentWeek, -7) ? t.lastWeek : t.week;
  const statePill = (value: string | null) => {
    return value === "PUBLISHED" ? <CorpPill tone="green">{t.published}</CorpPill> : value === "DRAFT" ? <CorpPill tone="amber">{t.draft}</CorpPill> : value === null ? null : <CorpPill tone="neutral">{t.notStarted}</CorpPill>;
  };
  // Batch nav gate (Nov 23, 2026): once the whole week is published, the week's green Published says it once; the
  // location rows keep their shift counts without the same pill, and no closing line repeats it.
  const scheduleHref = returnTo ?? rosterHref(weekStart, locationId, undefined, false, planningDate);
  const publishContext = { returnTo, location: locationId, planningDate };
  const statusCheck = { label: t.checkPublication, href: schedulePublishHref(weekStart, { ...publishContext, check: "1" }) };
  const planningWeeks = "planningWeeks" in source.data && source.data.planningWeeks.includes(weekStart) ? source.data.planningWeeks : [];
  const otherWeek = planningWeeks.find(week => week !== weekStart);
  const nextPlanningDate = ("planningStart" in source.data ? source.data.planningStart : undefined) ?? planningDate;
  const byPerson = returnTo ? new URLSearchParams(returnTo.split("?")[1]).get("by") === "person" : false;
  const allLocationsHref = schedulePublishHref(weekStart, { planningDate, returnTo: rosterHref(weekStart, undefined, undefined, byPerson, planningDate) });
  const needsAllLocations = !!locationId && !!pending?.hasLocationMoves;
  // Closing F1 (NV-088): the week's state as the Schedule band says it: amber while something waits, green once published.
  const hasPublished = locations.some(location => location.status === "PUBLISHED");
  const allPublished = hasPublished && !pending?.hasPendingChanges && locations.every(location => location.status === "PUBLISHED");
  const pill = drafts.length || pending?.hasPendingChanges ? <CorpPill tone="amber">{[drafts.length ? t.drafts(drafts.length) : "", pending?.hasPendingChanges ? t.changes(pending.pendingCount) : ""].filter(Boolean).join(" · ")}</CorpPill>
    : allPublished ? <CorpPill tone="green">{t.published}</CorpPill> : null;
  const notified = <CorpNote icon={<BellIcon weight="bold" className="c-ic c-ic--s" aria-hidden="true" />}>{pending?.hasPendingChanges && drafts.length ? t.notifiedWithChanges : t.notified}</CorpNote>;
  // Release 1 (board O-BuildPublish): a sheet. The week and its state, Start from (build from availability, copy last
  // week or use a template), each location's state, then the one Publish. Changes held on published days and readiness
  // warnings are listed before the button that publishes them.
  return <ScopedReadFrame observation={{ authority: source.authority, observedAt: source.observedAt, validForMs: source.validForMs }}>
    <CorpPage className="c-shift-page c-pub" label={t.title} lang={lang === "es" ? "es" : undefined}>
      <div className="c-shift">
        <span className="q-page" data-q-sheet="" hidden />
        <header className="c-shift__head">
          {/* Final polish (Nov 20, 2026): with nothing left to publish there is nothing to cancel, so the way out says Done. */}
          <Link className="c-shift__cancel" href={scheduleHref}>{drafts.length || pending?.hasPendingChanges ? t.cancel : t.done}</Link>
          <h1 className="c-shift__title" id="publish-title">{t.title}</h1>
          <span />
        </header>
        <div className="c-pub__body">
          <div className="c-publish__week" aria-label={`${when}, ${range(weekStart)}`}>
            <span><small>{when}</small><b>{range(weekStart)}</b></span>
            {pill}
          </div>
          {params.check === "1" ? <CorpNote announce>{t.statusChecked}</CorpNote> : null}
          {locationId ? <CorpNote>{t.onlyLocation(locations[0].shortName)}{" "}<Link className="c-link" href={allLocationsHref}>{t.reviewAllLocations}</Link></CorpNote> : null}
          {params.check === "locations" || needsAllLocations ? <CorpNote announce>{locationId ? t.locationMove : t.refreshMove}</CorpNote> : null}
          {otherWeek ? <CorpCard id="publish-planning-week" label={t.splitPlanningWeek}>
            <CorpBody><p>{t.oneWeekAtATime}</p></CorpBody>
            <CorpRows label={t.splitPlanningWeek}><li><CorpRow
              href={schedulePublishHref(otherWeek, { ...publishContext, planningDate: nextPlanningDate, returnTo: rosterHref(otherWeek, locationId, undefined, byPerson, nextPlanningDate) })}
              title={t.reviewWeek(range(otherWeek))} chevron />
            </li></CorpRows>
          </CorpCard> : null}
          {/* Schedule simplification (Jose, Nov 29, 2026): building, copying and saved weeks live in Fill the week on the
            Schedule, so this sheet is only what will be published, what still needs people, and Publish. */}
          <CorpCard as="div" id="publish-locations" ariaLabel={t.locationsThisWeek}>
            <CorpRows label={t.locationsThisWeek}>{locations.map(location => {
              const count = location.shiftCount;
              return <li key={location.id}><CorpRow href={rosterHref(weekStart, location.id)} bold title={location.shortName}
                detail={count ? t.shifts(count) : t.nothingScheduled} trail={allPublished ? undefined : statePill(location.status)} chevron={false} /></li>;
            })}</CorpRows>
          </CorpCard>
          {pending?.hasPendingChanges ? <CorpCard id="publish-changes" label={t.changesNotPublishedCount(pending.pendingCount)}>
            <CorpRows label={t.changesNotPublished}>{pending.changes.map((change, index) => <li key={`${change.shiftId ?? "row"}-${index}`}>
              <CorpRow href={change.shiftId && change.kind !== "REMOVED" ? withRosterReturn(`/app/schedule/edit?shiftId=${encodeURIComponent(change.shiftId)}`, scheduleHref) : undefined} bold title={change.employeeName} detail={<ChangeDetail change={change} lang={lang} locations={locationNames} />} trail={<CorpPill tone="amber">{change.kind === "ADDED" ? t.added : change.kind === "REMOVED" ? t.removed : t.changed}</CorpPill>} />
            </li>)}</CorpRows>
            {pending.truncated ? <p className="c-publish__more">{t.andMore(pending.pendingCount - pending.changes.length)}</p> : null}
          </CorpCard> : null}
          {review.length ? <CorpCard id="publish-review" label={t.reviewBefore} alert>
            <CorpBody>
              {review.map(({ location, readiness }) => <div key={location.id} className="c-publish__warn">
                <b>{location.shortName}</b>
                <ul>
                  {readiness.coverageGaps > 0 ? <Warn count={readiness.coverageGaps} text={t.uncoveredBlocks(readiness.coverageGaps)} /> : null}
                  {readiness.missingLeadBlocks > 0 ? <Warn count={readiness.missingLeadBlocks} text={t.missingLead(readiness.missingLeadBlocks)} /> : null}
                  {readiness.positionNeedsSetup ? <Warn text={t.positionSetup} /> : null}
                  {readiness.staffingNeedsSetup ? <Warn text={t.staffingSetup} /> : null}
                  {readiness.coverageNeedsSetup ? <Warn text={t.coverageSetup} /> : null}
                </ul>
              </div>)}
            </CorpBody>
          </CorpCard> : null}
          {!needsAllLocations && (owner || managerCanPublish) && (!drafts.length && pending?.hasPendingChanges ? pending.canPublish ? <UnconfirmedActionForm action={publishScheduleChangesAction} className="c-publish__go" unconfirmed={{ title: t.changesUnconfirmed, check: statusCheck }}>
            <input type="hidden" name="weekStart" value={weekStart} />
            {locationId || returnTo ? <input type="hidden" name="rosterReturn" value={scheduleHref} /> : null}
            {locationId ? <input type="hidden" name="locationId" value={locationId} /> : null}
            {planningDate ? <input type="hidden" name="planningDate" value={planningDate} /> : null}
            {reviewedChanges ? <input type="hidden" name="confirmWarnings" value="yes" /> : null}
            <CorpNote icon={<BellIcon weight="bold" className="c-ic c-ic--s" aria-hidden="true" />}>{t.eachNotified}</CorpNote>
            <div className="c-publish__acts">{review.length ? <Link className="c-btn c-btn--secondary b-rowact b-rowact--quiet c-publish__back" href={scheduleHref}>{t.backToSchedule}</Link> : null}
              <PublishButton text={t.publishChanges(reviewedChanges)} warning={reviewedChanges} words={t} />
            </div>
          </UnconfirmedActionForm> : <CorpNote>{t.ownerPublishes}</CorpNote>
          : drafts.length && !owner ? <ManagerPublishForms t={t} weekStart={weekStart} drafts={drafts} reviewed={review.map(item => item.location.id)} notified={notified} />
          : drafts.length ? <UnconfirmedActionForm action={publishDraftsAction} className="c-publish__go" unconfirmed={{ title: t.draftsUnconfirmed, check: statusCheck }}>
            <input type="hidden" name="weekStart" value={weekStart} />
            <input type="hidden" name="rosterReturn" value={scheduleHref} />
            {planningDate ? <input type="hidden" name="planningDate" value={planningDate} /> : null}
            {pending?.hasPendingChanges ? <input type="hidden" name="includeHeldChanges" value="yes" /> : null}
            {drafts.map(location => <input key={location.id} type="hidden" name="locationId" value={location.id} />)}
            {review.length ? <input type="hidden" name="confirmWarnings" value="yes" /> : null}
            {notified}
            <div className="c-publish__acts">{review.length ? <Link className="c-btn c-btn--secondary b-rowact b-rowact--quiet c-publish__back" href={scheduleHref}>{t.backToSchedule}</Link> : null}
            <PublishButton words={t} warning={review.length > 0}
              text={t.publishDrafts(drafts.length === 1 ? drafts[0].shortName : t.drafts(drafts.length), !!pending?.hasPendingChanges, review.length > 0)} />
            </div>
          </UnconfirmedActionForm> : hasPublished ? null : <CorpNote icon={<CheckCircleIcon className="c-ic c-ic--s" weight="bold" aria-hidden="true" />}>{t.nothingPlanned}</CorpNote>)}
        </div>
      </div>
    </CorpPage>
  </ScopedReadFrame>;
}

/** QA A3-05: a Manager publishes each draft location on its own through publishScheduleAction with from=publish, the path
 * built and tested for them (its warning review returns here for that location, and it rechecks the grant through the write).
 * "anyway" only on the location whose warnings were reviewed. */
function ManagerPublishForms({ t, weekStart, drafts, reviewed, notified }: {
  t: ScheduleWords["publish"]; weekStart: string; drafts: { id: string; shortName: string; ownerConfirmationNeeded?: boolean }[]; reviewed: string[]; notified: ReactNode;
}) {
  return <div className="c-publish__go">
    {notified}
    {drafts.map(location => {
      if (location.ownerConfirmationNeeded) return <CorpNote key={location.id}>{t.ownerConfirmsClaim(location.shortName)}</CorpNote>;
      const anyway = reviewed.includes(location.id);
      const locationHref = rosterHref(weekStart, location.id);
      return <UnconfirmedActionForm key={location.id} action={publishScheduleAction} unconfirmed={{
        title: t.locationUnconfirmed(location.shortName),
        check: { label: t.checkSchedule, href: locationHref } }}>
        <input type="hidden" name="weekStart" value={weekStart} />
        <input type="hidden" name="locationId" value={location.id} />
        <input type="hidden" name="from" value="publish" />
        {anyway ? <input type="hidden" name="confirmWarnings" value="yes" /> : null}
        <div className="c-publish__acts">{anyway ? <Link className="c-btn c-btn--secondary b-rowact b-rowact--quiet c-publish__back" href={locationHref}>{t.backToSchedule}</Link> : null}
          <PublishButton text={t.publishLocation(location.shortName, anyway)} warning={anyway} words={t} />
        </div>
      </UnconfirmedActionForm>;
    })}
  </div>;
}
