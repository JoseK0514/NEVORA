import { hasScheduleReceipt } from "@/lib/scheduling/route-receipt.server";
import { routeTitle } from "@/app/app/route-titles";
import type { ReactNode } from "react";
import { costCopy } from "@/components/wages/cost-copy";
import { LaborCostCard } from "@/components/wages/labor-cost-card";
import { readPortalLanguage } from "@/lib/activation/language.server";
import { PlanningWindowCard, type PlanningWindow } from "@/components/workforce/planning-window-card";
import { readOperationalPlanningWeek } from "@/lib/company-access/operational-read.server";
import {scopedObservation} from '@/lib/company-access/observation';
import {isOperationalAuthorizationError,readOperationalAuthority,withOperationalCompany} from '@/lib/company-access/operational-scope.server';
import {listWorkforcePermissions} from '@/lib/workforce/authority.server';
import {readOperationalSchedule,readSchedulePendingChanges} from '@/lib/company-access/operational-read.server';
import {OperationalUnavailable} from '@/components/company-access/operational-unavailable';
import {ScopedReadFrame} from '@/components/company-access/scoped-read-frame';
import {ScheduleCopyForm} from '@/components/schedule-copy-form';
import { currentPresentation } from '@/lib/workspace-presentation/current.server';
import { pathEnabled } from '@/lib/workspace-presentation/modules';
import { randomUUID } from "node:crypto";
import { ActionMenu } from "@/components/action-menu";
import {ManagerIssueFocus} from '@/components/manager-issue-focus';
import { EmployeeMySchedule } from "@/components/employee-my-schedule";
import './employee-schedule.css';
import { readScopedCoverageGaps } from "@/lib/data/coverage-repair.server";
import { getWorkspace } from "@/lib/data/workspaces";
import { businessDate } from "@/lib/business-time";
import { SchedulePublicationChange } from "@/components/schedule-publication-change";
import { listCapturedShiftPositions } from "@/lib/data/publication-revisions";
import {ScheduleRouteFeedback, withoutRouteError} from '@/components/company-access/schedule-route-feedback';
import Link from "next/link";

import { CorpButtonLink, CorpCard, CorpNote, CorpPage, CorpRow, CorpRows, CorpTitle } from "@/components/corp/corp";
import { FocusOnArrival } from "@/components/kit/focus-on-arrival";
import { ManagerWeeklyRoster, type RosterOpenShift } from "@/components/manager-weekly-roster";
import { LeaveRepairNote, LeaveRepairProvider } from "@/components/leave-staffing/repair-note";
import { readWeeklyApprovedAbsences } from "@/lib/data/weekly-approved-absences.server";
import { loadScheduleWeekCoverage } from "@/lib/data/manager-dashboard";
import { assignedHours, type RosterEmployee } from "@/lib/scheduling/manager-roster-presentation";

import { rosterHref, withRosterReturn } from "@/lib/scheduling/roster-return";
import { ScheduleLocationMenu } from "@/components/schedule-location-menu";
import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/ssr/DotsThree";
import { CheckIcon } from "@phosphor-icons/react/dist/ssr/Check";
import { MapPinIcon } from "@phosphor-icons/react/dist/ssr/MapPin";
import { BButtonLink, BDoneMark, BSegs, BState } from "@/components/owner-b/b-kit";
import { momentsCopy } from "@/components/owner-b/moments-copy";
import "./manager-schedule.css";
import "./schedule-corp.css";
import { ScheduleGenerationControls } from "@/components/schedule-generation-controls";
import { SchedulePublicationControls } from "@/components/schedule-publication-controls";
import { getSchedulePublishReadiness } from "@/lib/data/schedule-publication-review";
import { listPositions } from "@/lib/data/positions";
import { getScheduleGenerationReview, type ScheduleGenerationReview } from "@/lib/data/schedule-generation-review";
import {EmployeeWeeklyConfirmation} from "@/components/employee-weekly-confirmation";
import { requireSession, requireSessionMutationProof } from "@/lib/auth/session";

import { readShiftChangeAvailability } from "@/lib/data/shift-changes";
import { refusalLines } from "@/lib/shift-changes/eligibility-reasons";
import { isManagerRole } from "@/lib/auth/permissions";
import { listEmployees, listLocations } from "@/lib/data/employees";
import { listScheduleStatuses, listWeekShifts } from "@/lib/data/schedules";
import { listCoverageWindows, listEmployeeHourTargets, listLocationStaffingSettings } from "@/lib/data/schedule-health";
import { buildShiftBoard } from "./shift-board-model";
import { FillWeekSheet } from "@/components/fill-week-sheet";
import { listScheduleTemplates } from "@/lib/data/schedule-templates";
import { listEmployeeExchangeActivity, listOpenCoverage, type ExchangeRecord } from "@/lib/data/exchanges";
import { PrintScheduleButton } from "@/components/print-schedule-button";
import { Celebration } from "@/components/celebration";
import {
addDays,
formatDayLabel,
weekDates,
isValidIsoDate,isValidWeekStart,weekStartFor
} from "@/lib/date-utils";
import { getWeekSettings } from "@/lib/data/week-settings";
import {readEmployeeWeeklyReview} from "@/lib/data/employee-weekly-review.server";
import { employeeRoleLabel } from "@/lib/employee-display";
import { esDayLabel, longDay, scheduleWords, shortDay, weekRange, zonedDay, type ScheduleLang } from "./schedule-copy";


function validWeek(value?: string) {
  return (
    value && isValidWeekStart(value)
  );
}

export const generateMetadata = routeTitle("schedule");

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{
    week?: string;
    by?: string;
    planningDate?: string;
    location?: string;
    error?: string;
    availabilityDeadline?: string;
    warning?: string;
    published?: string;
    updated?: string;
    deleted?: string;
    deadlineSaved?: string;
    acknowledged?: string;
    publishCheck?: string;
    plan?: string;
    day?: string;
    view?: string;
    intent?: string;
    shift?: string;
    changesPublished?: string;
    employeeId?: string;
    leaveRepair?: string;
  }>;
}) {
  const session = await requireSession();
  const [workspace, params] = await Promise.all([getWorkspace(), searchParams]);
  const manager = isManagerRole(session.role);
  // Review F3 (NV-090): a route error's note can be dismissed: the same week and location without ?error (only those two,
  // checked, so no other query text is echoed into the page).
  const dismissHref = params.error ? withoutRouteError("/app/schedule", { week: validWeek(params.week) ? params.week : undefined,
    location: params.location && /^[A-Za-z0-9_-]{1,100}$/.test(params.location) ? params.location : undefined }) : undefined;
  // Signed-in Spanish: the person's language (their saved choice, else the nv-lang cookie or the browser's); English if
  // the read fails. Every word below comes from schedule-copy.ts in that language.
  let lang: ScheduleLang = "en";
  try { lang = (await readPortalLanguage(await requireSessionMutationProof())).language; } catch { /* English */ }
  const t = scheduleWords(lang).page, M = momentsCopy(lang), pageLang = lang === "es" ? "es" : undefined;
  /** "Oct 19–25" / "19–25 oct": the week on screen (formatWeekRange and the compact form are one range). */
  const compactWeekRange = (week: string) => weekRange(week, lang), formatWeekRange = compactWeekRange;
  const observedAt = new Date();
  const today = businessDate(observedAt, workspace.timeZone);
  const currentWeek = weekStartFor(today);
  const weekStart = validWeek(params.week) ? params.week! : currentWeek;
  // A planning window can cross two publication weeks. Opening either part keeps
  // the same planning dates; landing on Schedule starts with the business date.
  const planningDate = params.planningDate && isValidIsoDate(params.planningDate)
    && params.planningDate >= addDays(weekStart, -6) && params.planningDate <= addDays(weekStart, 6)
    ? params.planningDate : weekStart === currentWeek ? today : weekStart;
  // Nov 9, 2026: opened from a staffing repair (approved leave over a published shift). The link names the person and the
  // repair; the note reads them through the authorized staffing read, so these parameters only choose what to show.
  const leaveRepair = manager && params.leaveRepair?.startsWith("LEAVE_STAFFING:") && params.employeeId && params.leaveRepair.length <= 600 && params.employeeId.length <= 200
    ? { id: params.leaveRepair, employeeId: params.employeeId } : null;
  const repairNote = (variant: "b" | "corp") => leaveRepair ? <LeaveRepairNote variant={variant} /> : null;
  // One read for the page (the phone screen and the desktop layout each draw a note from it).
  const withRepair = (node: ReactNode) => leaveRepair ? <LeaveRepairProvider key={`${weekStart}:${leaveRepair.id}`} weekStart={weekStart} employeeId={leaveRepair.employeeId} repairId={leaveRepair.id}>{node}</LeaveRepairProvider> : node;
  if(manager){
    const proof=await requireSessionMutationProof(),access=await readOperationalAuthority(proof);
    if(access.state==='unavailable')return <OperationalUnavailable lang={lang} title={t.unavailable} reason={access.reason}/>;
    if(access.scope?.mode!=='COMPANY'){
      const source=await readOperationalSchedule(proof,{weekStart,...(params.location===undefined||params.location==='all'?{}:{locationId:params.location})});
      if(source.state==='unavailable')return <OperationalUnavailable lang={lang} title={t.unavailable} reason={source.reason} scoped/>;
      if(source.authority!==access.authority)return <OperationalUnavailable lang={lang} title={t.unavailable} reason="source_changed" scoped/>;
      // QA A3-05 (Nov 21, 2026): a location Manager with Publish schedules had no way to publish from here.
      const [canPublish,coverage,scopedAbsences] = await Promise.all([
        scopedCanPublish(proof),
        readScopedCoverageGaps(proof,weekStart,source.data.selectedLocationId ?? undefined),
        // Approved time off at the Manager's own locations (the read derives scope from the actor).
        readWeeklyApprovedAbsences(proof,weekStart),
      ]);
      const openShifts = coverage.state === 'ready' && coverage.authority === source.authority ? coverage.data : null;
      // Phase 2 direction A (Jose, Nov 22, 2026: "the same screens other Managers have, limited to one location"): the
      // location Manager gets the Direction B Schedule itself (ManagerWeeklyRoster: the band, the glass week, the day card
      // with avatars and live states), built from the scoped read. Same reads and links as before; nothing company-wide.
      const data = source.data;
      const scopedDates = weekDates(weekStart);
      // G27 (Nov 23, 2026): after a save the address names the day (`day=`, the actions' redirect); open on it, as the
      // company Schedule does. Only a day of the week on screen is taken.
      const scopedDay = scopedDates.includes(params.day ?? "") ? params.day : undefined;
      const shortName = (id: string) => { const l = data.locations.find(x => x.id === id); return l ? (l.shortName || l.name) : ""; };
      // Everyone on the location's roster, plus anyone holding a shift here who isn't on it (a recorded shift always shows).
      const people = [...data.roster.map(person => ({ id: person.id, name: `${person.firstName} ${person.lastName}`, role: person.role as string })),
        ...[...new Map(data.shifts.filter(shift => !data.roster.some(person => person.id === shift.employeeId)).map(shift => [shift.employeeId, { id: shift.employeeId, name: shift.employeeName, role: "EMPLOYEE" }])).values()]];
      const scopedRoster = people.map(person => ({ ...person,
        shifts: data.shifts.filter(shift => shift.employeeId === person.id).map(shift => ({ id: shift.id, date: shift.date, startTime: shift.startTime, endTime: shift.endTime,
          location: shortName(shift.locationId), position: shift.positionName, status: shift.scheduleStatus, lead: shift.isDesignatedLead })) }));
      const scopedOpen: RosterOpenShift[] = (openShifts ?? []).flatMap(item => {
        const link = new URL(item.href, "https://nevora.invalid");
        const date = link.searchParams.get("date") ?? "", startTime = link.searchParams.get("start") ?? "", endTime = link.searchParams.get("end") ?? "";
        if (!scopedDates.includes(date) || !startTime || !endTime) return [];
        return [{ id: item.id, date, startTime, endTime, location: shortName(link.searchParams.get("locationId") ?? ""), href: item.href }];
      });
      const one = data.locations.length === 1 ? data.locations[0] : null;
      const selected = data.selectedLocationId ? data.locations.find(l => l.id === data.selectedLocationId) ?? null : one;
      const placeName = selected ? (selected.shortName || selected.name) : t.allYourLocations;
      const locQuery = data.selectedLocationId ? `&location=${encodeURIComponent(data.selectedLocationId)}` : "";
      const scopedAdd = `/app/schedule/new?week=${weekStart}${data.selectedLocationId ? `&locationId=${encodeURIComponent(data.selectedLocationId)}` : ""}`;
      const scopedAddFromRoster = withRosterReturn(scopedAdd, rosterHref(weekStart, data.selectedLocationId ?? undefined, scopedDay));
      const scopedPublish = canPublish ? withRosterReturn(`/app/schedule/publish?week=${encodeURIComponent(weekStart)}`, data.selectedLocationId || scopedDay ? rosterHref(weekStart, data.selectedLocationId ?? undefined, scopedDay) : undefined) : undefined;
      const drafts = data.shifts.filter(shift => shift.scheduleStatus === "DRAFT").length;
      const scopedState = !data.shifts.length ? { text: t.notStarted, tone: "glass" as const } : drafts ? { text: drafts === data.shifts.length ? t.draft : t.drafts(drafts), tone: "due" as const } : { text: t.published, tone: "ok" as const };
      const scopedStateCorp = scopedState.tone === "due" ? <span className="c-meta c-sched-weekstate" data-tone="amber">{scopedState.text}</span>
        : scopedState.tone === "ok" ? <span className="c-meta c-sched-weekstate" data-tone="green"><CheckIcon className="c-sched-weekstate__ic" weight="bold" aria-hidden="true" />{t.published}</span>
        : <span className="c-meta c-sched-weekstate">{scopedState.text}</span>;
      // Recheck (Nov 23, 2026): one place is a fact, not a control. It is the band's plain label (pin and name), never a
      // button; the menu stays for a Manager with more than one location.
      const locationControl = (b: boolean) => one
        ? <span className={b ? "b-date" : "c-sched-place"}><MapPinIcon size={15} weight="bold" aria-hidden="true" /><span className="sr-only">{t.locationSr}</span>{placeName}</span>
        : <ScheduleLocationMenu id={b ? "b-scoped-location-menu" : "scoped-location-menu"} band={b} label={t.location} name={placeName}
            choices={[{name: t.allYourLocations, href: rosterHref(weekStart, "all", scopedDay), selected: !selected},
              ...data.locations.map(l => ({name: l.shortName || l.name, href: rosterHref(weekStart, l.id, scopedDay), selected: selected?.id === l.id}))]} />;
      const scopedTodayLong = longDay(today, lang);
      const marketplace = (await currentPresentation()).modules.marketplace;
      // As Elena's: options that aren't the page's one action sit under "…".
      const scopedMore = (b: boolean) => marketplace ? <ActionMenu id={b ? "b-scoped-more" : "scoped-more"} label={t.more} title={t.options} ariaLabel={t.moreAria}
        triggerClassName={b ? "b-ib b-glass" : "c-icon-btn c-sched-more"} triggerContent={<DotsThreeIcon size={20} weight="bold" className={b ? undefined : "c-ic"} aria-hidden="true" />}>
        <div className="c-menu-card"><Link className="nevora-action-menu-item" href={withRosterReturn("/app/exchange/open-shifts", rosterHref(weekStart, selected?.id, scopedDay))}><strong>{t.postedOpenShifts}</strong></Link></div>
      </ActionMenu> : null;
      return withRepair(<ScopedReadFrame observation={scopedObservation(source)}><CorpPage className="c-sched c-page--wide" labelledBy="schedule-title" lang={pageLang}>
        <CorpTitle id="schedule-title" title={t.title}
          actions={<>
            {locationControl(false)}
            <span className="c-sched-actions">
              {scopedMore(false)}
              {scopedPublish ? <CorpButtonLink href={scopedPublish} size="sm" kind="secondary">{t.publish}</CorpButtonLink> : null}
              <CorpButtonLink href={scopedAddFromRoster} size="sm" aria-label={t.withWeek(t.addShift, formatWeekRange(weekStart))}><PlusIcon size={15} weight="bold" aria-hidden="true" />{t.addShift}</CorpButtonLink>
            </span>
          </>}
          sub={<><span className="c-sched-sub__long">{scopedTodayLong}</span><span className="c-sched-sub__short">{shortDay(today, lang)}</span></>} />
        {/* As on the company page: the print title (and the first block under the title on desktop, so the roster keeps its
          place under the week stepper instead of being lifted into the band). */}
        <p className="mws-print-title" aria-hidden="true">{workspace.name} · {formatWeekRange(weekStart)} · {placeName} · {t.timesIn(workspace.timeZone.replaceAll("_", " "))}</p>
        <ManagerWeeklyRoster key={`${weekStart}:${data.selectedLocationId ?? "all"}:${scopedDay ?? "all"}`} employees={scopedRoster} dates={scopedDates} today={today} reviewDay={scopedDay} timeZone={workspace.timeZone}
          locationId={data.selectedLocationId ?? one?.id} openShifts={scopedOpen} absences={scopedAbsences}
          corp={{ weekLabel: compactWeekRange(weekStart), previousHref: `/app/schedule?week=${addDays(weekStart, -7)}${locQuery}`, nextHref: `/app/schedule?week=${addDays(weekStart, 7)}${locQuery}`,
            status: scopedStateCorp, addShiftHref: scopedAdd, todayHref: weekStart === currentWeek ? undefined : `/app/schedule?week=${currentWeek}${locQuery}`, observedAt: observedAt.toISOString() }}
          // Recheck (Nov 23, 2026), each fact once on phones: the day card already names the day ("Today · Sun, Nov 22") and
          // ends with Add shift for that day, so the band has no date line and no second Add shift (it keeps one when the
          // roster is empty and the card offers Go to Team instead).
          b={{ sub: null, weekState: scopedState, toPlan: [],
            actions: <>{scopedMore(true)}{scopedPublish ? <BButtonLink href={scopedPublish} kind="white" label={t.withWeek(t.publish, formatWeekRange(weekStart))}>{t.publish}</BButtonLink>
              : !scopedRoster.length ? <BButtonLink href={scopedAddFromRoster} kind="white" label={t.withWeek(t.addShift, formatWeekRange(weekStart))}><PlusIcon size={15} weight="bold" aria-hidden="true" />{t.addShift}</BButtonLink> : null}</>,
            location: locationControl(true),
            notes: <>{repairNote("b")}<ScheduleRouteFeedback lang={lang} error={params.error} warning={params.warning} scoped reviewChange={params.updated==='1'||params.deleted==='1'} dismissHref={dismissHref}/>{openShifts === null ? <CorpNote>{t.openShiftsUnchecked}</CorpNote> : null}</> }}
          notices={<>
            {repairNote("corp")}
            <ScheduleRouteFeedback lang={lang} error={params.error} warning={params.warning} scoped reviewChange={params.updated==='1'||params.deleted==='1'} dismissHref={dismissHref}/>
            {openShifts === null ? <CorpNote>{t.openShiftsUnchecked}</CorpNote> : null}
          </>} />
      </CorpPage></ScopedReadFrame>);
    }
  }
  const dayLabel = (date: string) => lang === "es" ? esDayLabel(date) : formatDayLabel(date);
  async function renderSchedule(){
  const dates = weekDates(weekStart);
  const employeeSchedule=manager?null:await readEmployeeWeeklyReview(await requireSessionMutationProof(),weekStart);
  const [locations, allShifts, employees, weekSettings, employeeAcknowledgement] =
    await Promise.all([
      manager?listLocations():Promise.resolve(employeeSchedule!.locations),
      manager?listWeekShifts({
        weekStart,
        employeeId: manager ? undefined : session.id,
        publishedOnly: !manager,
      }):Promise.resolve(employeeSchedule!.shifts),
      manager ? listEmployees() : Promise.resolve([]),
      manager ? getWeekSettings(weekStart) : Promise.resolve(null),
      !manager
        ? Promise.resolve(employeeSchedule!.acknowledgement)
        : Promise.resolve({
            acknowledged: false,
            acknowledgedRevisionId: undefined,
            latestRevisionId: undefined,
            needsAcknowledgement: false,
          }),
    ]);

  const requestedLocation = params.location ?? "";
  const selectedLocation =
    manager && locations.some((location) => location.id === requestedLocation)
      ? requestedLocation
      : "all";

  const visibleShifts =
    selectedLocation === "all"
      ? allShifts
      : allShifts.filter((shift) => shift.locationId === selectedLocation);
  const reviewDay=manager&&dates.includes(params.day??'')?params.day:undefined;
  const locationQuery =
    selectedLocation === "all" ? "" : `&location=${encodeURIComponent(selectedLocation)}`;

  const previousWeek = addDays(weekStart, -7);
  const nextWeek = addDays(weekStart, 7);

  if (!manager) {
    const hasPublishedShifts = allShifts.length > 0;
    const publicationChanges=employeeSchedule!.publicationChanges;
    // Open shifts: the same eligible, claimable coverage offers the shift marketplace lists,
    // plus this person's own claims still waiting for a manager. A failed read shows as unavailable.
    const toOpenShift = (row: ExchangeRecord, href: string) => ({ id: row.id, date: row.sourceShift.date, startTime: row.sourceShift.startTime, endTime: row.sourceShift.endTime, location: row.sourceShift.locationName, position: row.sourceShift.positionName ?? null, href });
    const {modules} = await currentPresentation();
    // Shift swaps turned off (B2): no open shifts to read or show.
    const [openCoverage, ownActivity] = modules.marketplace ? await Promise.all([
      listOpenCoverage(session.id, today).catch(() => null),
      listEmployeeExchangeActivity(session.id).catch(() => null),
    ]) : [null, null];
    // B3: each open shift is checked with the same claim rules the marketplace enforces.
    // Ones that can't be claimed are listed apart with plain reasons. A failed check keeps
    // the shift listed as before; the marketplace re-checks it and the claim is checked on submit.
    const offered = (openCoverage ?? []).filter(row => row.actionable === true && row.status === 'OPEN');
    const claimProof = offered.length ? await requireSessionMutationProof() : null;
    const checks = new Map(await Promise.all(offered.map(async row => [row.id, row.requestRevision && Number.isSafeInteger(row.requestRevision)
      ? await readShiftChangeAvailability(claimProof!, { kind: 'ACCEPT', requestId: row.id, expectedRevision: row.requestRevision, operationId: randomUUID() }).catch(() => null)
      : null] as const)));
    const refused = (id: string) => { const check = checks.get(id); return check && !check.allowed && check.refusal !== undefined ? check : null; };
    const openHref = (row: ExchangeRecord) => `/app/exchange?tab=available#request-${encodeURIComponent(row.id)}`;
    const openShifts = openCoverage && ownActivity ? {
      available: offered.filter(row => !refused(row.id)).map(row => toOpenShift(row, openHref(row))),
      unavailable: offered.flatMap(row => { const check = refused(row.id); return check ? [{ ...toOpenShift(row, openHref(row)), reasons: refusalLines(check, lang) }] : []; }),
      requested: ownActivity.filter(row => row.kind === 'COVERAGE' && row.status === 'MANAGER_PENDING' && row.targetEmployeeId === session.id && row.sourceShift.date >= today)
        .map(row => toOpenShift(row, `/app/exchange?tab=requests&requestId=${encodeURIComponent(row.id)}`)),
    } : null;

    const confirmation = employeeAcknowledgement.latestRevisionId && (hasPublishedShifts || employeeSchedule!.intent || employeeAcknowledgement.acknowledged) ? (
      employeeAcknowledgement.needsAcknowledgement && employeeSchedule!.intent ? (
        <EmployeeWeeklyConfirmation key={employeeSchedule!.intent.operationId} weekStart={weekStart} expectedRevisionId={employeeSchedule!.displayedRevisionId!} intent={employeeSchedule!.intent} compact quiet/>
      ) : employeeAcknowledgement.acknowledged ? <span className="employee-quiet-status success">{t.confirmed}</span> : <span className="employee-quiet-status">{t.confirmationUnavailable}</span>
    ) : undefined;
    return <EmployeeMySchedule
      lang={(await readPortalLanguage(await requireSessionMutationProof()).catch(()=>null))?.language??'en'}
      corporate={session.role === 'EMPLOYEE' || session.role === 'LEAD'}
      lead={session.role === 'LEAD'}
      modules={modules}
      view={params.view === 'open' ? 'open' : 'mine'}
      intent={params.intent === 'swap' ? 'swap' : params.intent === 'callout' ? 'callout' : undefined}
      openShifts={openShifts}
      weekStart={weekStart}
      today={today}
      observedAt={observedAt.toISOString()}
      timeZone={workspace.timeZone}
      selectedDay={params.day}
      selectedShift={params.shift}
      state={employeeSchedule!.state}
      shifts={employeeSchedule!.shifts}
      unpublishedLocationIds={employeeSchedule!.unpublishedLocationIds}
      locations={locations}
      acknowledged={employeeAcknowledgement.acknowledged}
      acknowledgedRevisionId={employeeAcknowledgement.acknowledged ? employeeAcknowledgement.acknowledgedRevisionId ?? undefined : undefined}
      confirmation={confirmation}
      confirmationNeeded={employeeAcknowledgement.needsAcknowledgement}
      error={params.error ? params.error === 'conflict' ? t.errorConflict : params.error === 'blocked' ? t.errorBlocked : t.errorUnconfirmed : false}
      receipt={!!params.acknowledged && employeeAcknowledgement.acknowledged}
      // Gaps G80 (Nov 23, 2026): no changes means no "changes" row (an empty element drew a blank row under the open
      // shifts and titled the card "Open shifts and changes").
      changes={publicationChanges.length ? <SchedulePublicationChange changes={publicationChanges} locationNames={Object.fromEntries(locations.map(location => [location.id, location.shortName]))} /> : null}
    />;
  }
  // Status chips and hour targets are optional context: a failed read hides them, never shows zero.
  // Planning requires the generation snapshot only when the planning controls are open.
  const planningOpen = params.plan === "1" || !!params.publishCheck;
  const [positions, capturedPositions, generationReview, scheduleStatuses, hourTargets, weekRead, absences, pendingRead, planningRead, coverageWindows, staffingSettings, weekTemplates] = await Promise.all([
    listPositions({ includeInactive: true }),
    listCapturedShiftPositions({
      weekStart,
      shiftIds: visibleShifts.filter(shift => shift.scheduleStatus !== "DRAFT").map(shift => shift.id),
    }),
    planningOpen ? getScheduleGenerationReview({
      workspaceId: workspace.id, actorEmployeeId: session.id, weekStart,
      locationScope: selectedLocation === "all" ? { kind: "ALL" } : { kind: "SELECTED", locationIds: [selectedLocation] },
    }).catch((): ScheduleGenerationReview => ({ editable: false, unavailable: true, attempted: 0, needsSetup: 0, coverage: null, exclusions: [] })) : null,
    listScheduleStatuses(weekStart).catch(() => null),
    listEmployeeHourTargets().catch(() => null),
    requireSessionMutationProof().then(proof => loadScheduleWeekCoverage(weekStart, proof)).catch(() => null),
    requireSessionMutationProof().then(proof => readWeeklyApprovedAbsences(proof, weekStart)),
    // Publish changes: edits to a published week wait for the Owner; a failed read hides the count, never shows zero.
    requireSessionMutationProof().then(proof => readSchedulePendingChanges(proof, { weekStart })).catch(() => null),
    reviewDay ? null : requireSessionMutationProof().then(proof => readOperationalPlanningWeek(proof, planningDate)).catch(() => null),
    // Week by shift (Nov 29, 2026): a failed read keeps the people grid.
    Promise.resolve().then(() => listCoverageWindows()).catch(() => null),
    Promise.resolve().then(() => listLocationStaffingSettings()).catch(() => null),
    requireSessionMutationProof().then(proof => listScheduleTemplates(proof)).catch(() => []),
  ]);
  const pending = pendingRead?.state === "ready" && pendingRead.data.hasPendingChanges ? pendingRead.data : null;
  // Every held shift (no list cap), so each edited row says Changed however many there are.
  const changedShiftIds = pending ? pending.changedShiftIds : [];
  const statusFor = (locationId: string) => scheduleStatuses ? scheduleStatuses.find(row => row.locationId === locationId)?.status ?? "NONE" : null;
  const targetsById = new Map((hourTargets ?? []).map(target => [target.employeeId, target]));
  const capturedByShift = new Map(capturedPositions.map(shift => [shift.sourceShiftId, shift]));
  const positionNames = new Map(positions.map(position => [position.id, position.name]));
  const activeEmployees = employees.filter((employee) => employee.active);
  const reviewLocation = locations.find(location => location.id === params.publishCheck);
  const publicationReview = reviewLocation ? {
    locationId:reviewLocation.id,
    readiness:await getSchedulePublishReadiness(weekStart,reviewLocation.id),
  } : undefined;
  const roster: RosterEmployee[] = activeEmployees.map(employee => ({
    id: employee.id,
    name: `${employee.firstName} ${employee.lastName}`,
    role: employeeRoleLabel(employee.role),
    hours: targetsById.has(employee.id) ? {
      week: assignedHours(allShifts.filter(shift => shift.employeeId === employee.id && !shift.isCalloutApproved).map(shift => ({ ...shift, location: "", status: shift.scheduleStatus, lead: shift.isDesignatedLead }))),
      target: targetsById.get(employee.id)!.targetWeeklyHours ?? null,
      maximum: targetsById.get(employee.id)!.maximumWeeklyHours,
    } : undefined,
    shifts: visibleShifts.filter(shift => shift.employeeId === employee.id && !shift.isCalloutApproved).map(shift => {
      const captured = shift.scheduleStatus !== "DRAFT" ? capturedByShift.get(shift.id) : undefined;
      return {
        id: shift.id, date: shift.date, startTime: shift.startTime, endTime: shift.endTime,
        location: locations.find(location => location.id === shift.locationId)?.shortName ?? "",
        position: captured ? captured.positionName : shift.positionId ? positionNames.get(shift.positionId) : undefined,
        status: shift.scheduleStatus, lead: shift.isDesignatedLead,
      };
    }),
  }));

  // Open shifts: the uncovered coverage blocks behind Home's and the Inbox's counts, each with its existing Find cover link.
  const openShifts: RosterOpenShift[] = (weekRead?.gaps ?? []).flatMap(item => {
    const link = new URL(item.href, "https://nevora.invalid");
    if (link.pathname !== "/app/schedule/coverage") return [];
    const date = link.searchParams.get("date") ?? "", startTime = link.searchParams.get("start") ?? "", endTime = link.searchParams.get("end") ?? "";
    const locationId = link.searchParams.get("locationId") ?? item.locationId ?? "";
    if (!dates.includes(date) || !startTime || !endTime || (selectedLocation !== "all" && locationId !== selectedLocation)) return [];
    return [{ id: item.id, date, startTime, endTime, location: locations.find(location => location.id === locationId)?.shortName ?? "", href: item.href }];
  });

  const planHref = (locationId: string) => `/app/schedule?week=${weekStart}&location=${encodeURIComponent(locationId)}${statusFor(locationId) === "DRAFT" ? `&publishCheck=${encodeURIComponent(locationId)}` : "&plan=1"}#schedule-planning`;

  const addShiftHref = `/app/schedule/new?week=${weekStart}${selectedLocation === "all" ? "" : `&locationId=${encodeURIComponent(selectedLocation)}`}`;
  const addFromRoster = withRosterReturn(addShiftHref, rosterHref(weekStart, selectedLocation === "all" ? undefined : selectedLocation, reviewDay));
  // Phones: one row per location in view that the team can't see yet, with Plan or Review (the old Next up card).
  const toPlan = scheduleStatuses && !params.publishCheck && !params.published
    ? locations.filter(location => (selectedLocation === "all" || location.id === selectedLocation) && statusFor(location.id) !== "PUBLISHED") : [];

  // Corporate (Release 1, board G-O-Schedule): the title with Publish, the date and the location control; a week card with
  // the week's state; the chosen day as a card. The "…" menu keeps the week, Templates, Copy, Scheduling rules, Print and
  // the availability deadline one tap away. Desktop keeps the people × days grid.
  const inView = selectedLocation === "all" ? locations : locations.filter(location => location.id === selectedLocation);
  // Week by shift (Jose, Nov 29, 2026): once the locations in view have shift times, the week shows them as rows with
  // their people and open seats; "By person" keeps the people grid one tap away.
  const byPerson = params.by === "person";
  const windowsInView = (coverageWindows ?? []).filter(window => inView.some(location => location.id === window.locationId));
  const rosterReturn = rosterHref(weekStart, selectedLocation === "all" ? undefined : selectedLocation, reviewDay);
  const viewHref = (by?: string) => `/app/schedule?week=${weekStart}${locationQuery}${by ? `&by=${by}` : ""}`;
  const shiftBoard = !byPerson && windowsInView.length ? {
    board: buildShiftBoard({
      dates, locations: inView.map(location => ({ id: location.id, name: location.shortName })), windows: windowsInView,
      defaults: new Map((staffingSettings ?? []).flatMap(setting => setting.minimumStaffPerShift ? [[setting.locationId, setting.minimumStaffPerShift] as const] : [])),
      shifts: visibleShifts.filter(shift => !shift.isCalloutApproved).map(shift => ({ id: shift.id, date: shift.date, locationId: shift.locationId,
        startTime: shift.startTime, endTime: shift.endTime, employeeId: shift.employeeId, draft: shift.scheduleStatus === "DRAFT" })),
      names: new Map(employees.map(employee => [employee.id, `${employee.firstName} ${employee.lastName}`])),
    }),
    byPersonHref: viewHref("person"), returnTo: rosterReturn, weekStart,
  } : undefined;
  const fillWeek = (triggerClassName: string, iconOnly = false) => <FillWeekSheet iconOnly={iconOnly} weekStart={weekStart} weekLabel={compactWeekRange(weekStart)} previousWeekLabel={compactWeekRange(previousWeek)}
    selectedLocation={selectedLocation} actorId={session.id} hasShiftTimes={windowsInView.length > 0}
    templates={weekTemplates.map(template => ({ id: template.id, name: template.name }))} triggerClassName={triggerClassName} />;
  const counts = scheduleStatuses ? { published: inView.filter(l => statusFor(l.id) === "PUBLISHED").length, drafts: inView.filter(l => statusFor(l.id) === "DRAFT").length } : null;
  // All locations: each held change once (a shift moved between locations is one change, not one per location).
  const changes = !pending ? 0 : selectedLocation === "all" ? pending.pendingCount : pending.locations.find(row => row.locationId === selectedLocation)?.pendingCount ?? 0;
  const changesText = changes ? ` · ${t.changes(changes)}` : "";
  // Owner premium R3: the week's state is plain 13/500 text, not a pill: grey for the settled states, amber while
  // something is held or still a draft (the Publish button beside it is the action).
  const weekState = !counts || !inView.length ? null
    : changes && !counts.drafts ? <span className="c-meta c-sched-weekstate" data-tone="amber"><span className="c-sched-state__lead">{t.publishedLead}</span>{t.changes(changes)}</span>
    : counts.drafts ? <span className="c-meta c-sched-weekstate" data-tone="amber">{`${counts.drafts === inView.length ? t.draft : t.drafts(counts.drafts)}${changesText}`}</span>
    // Review B6 (NV-088): Published is the done state, so it is green.
    // Phase 9 (spec 1.1): a green state standing alone on the band carries the 12px Check, so it never rests on colour.
    : counts.published === inView.length ? <span className="c-meta c-sched-weekstate" data-tone="green"><CheckIcon className="c-sched-weekstate__ic" weight="bold" aria-hidden="true" />{t.published}</span>
    : counts.published ? <span className="c-meta c-sched-weekstate">{t.publishedOf(counts.published, inView.length)}</span>
    : <span className="c-meta c-sched-weekstate">{t.notStarted}</span>;
  const todayLong = longDay(today, lang);
  const todayShort = shortDay(today, lang);
  const costLang = lang;
  // The planning window uses the same calendar setting as Company profile and Scheduling rules.
  const planningWindow: PlanningWindow | null = planningRead?.state === "ready" && planningRead.data.startsOn !== 1 ? planningRead.data : null;
  const locationName = selectedLocation === "all" ? t.allLocations : locations.find(location => location.id === selectedLocation)?.shortName ?? "";
  // Publish opens Build and publish (board O-BuildPublish): the week's drafts and one "Publish N drafts".
  const returnToRoster = selectedLocation !== "all" || reviewDay ? rosterHref(weekStart, selectedLocation === "all" ? undefined : selectedLocation, reviewDay) : undefined;
  const publishHref = withRosterReturn(`/app/schedule/publish?week=${weekStart}`, returnToRoster);
  // Publish is the page's main action while something is waiting; once every location is published with nothing held, it steps back.
  const nothingToPublish = !!scheduleStatuses && locations.length > 0 && locations.every(location => statusFor(location.id) === "PUBLISHED") && pendingRead?.state === "ready" && !pending;
  // Owner premium (A12): the title's action is named by the week's state; publication itself is unchanged (Build and
  // publish). Held edits on a published week: "Publish changes". Drafts: "Publish". Nothing planned: "Build draft".
  // Everything published with nothing held: no action (Activity, in the "…" menu, has the publication history).
  // A failed read can't tell, so "Publish" stays.
  const publishLabel = !counts || pendingRead?.state !== "ready" ? t.publish
    : changes && !counts.drafts ? t.publishChanges
    : counts.drafts ? t.publish
    : nothingToPublish ? null
    : counts.published === inView.length ? (pending ? t.publishChanges : null)
    : t.buildDraft;
  const publishAction = publishLabel ? <CorpButtonLink href={publishHref} size="sm" aria-label={t.withWeek(publishLabel, formatWeekRange(weekStart))}>{publishLabel}</CorpButtonLink> : null;
  const deadlineText = weekSettings?.availabilityDeadline ? zonedDay(weekSettings.availabilityDeadline, workspace.timeZone, lang, true) : t.notSet;
  // Send an update only where Company updates are on (the same module check More uses).
  /* Phase 7 (moments): "published" in the address is only the way back from the action. The success is drawn from this
   * page's own read of each location's status, so it never says more than the server holds: a named location must read
   * PUBLISHED, and "all" counts the locations that do. */
  const publishedMoment = (() => {
    if (!params.published || !scheduleStatuses) return null;
    const week = formatWeekRange(weekStart);
    if (params.published === "all") {
      const done = locations.filter(location => statusFor(location.id) === "PUBLISHED").length;
      if (!done) return null;
      return done === locations.length ? { title: locations.length === 1 ? M.published(locations[0].shortName) : M.publishedAll, line: M.publishedLine(week) }
        : { title: M.publishedCount(done, locations.length), line: M.publishedCountLine };
    }
    const location = locations.find(item => item.id === params.published);
    return location && statusFor(location.id) === "PUBLISHED" ? { title: M.published(location.shortName), line: M.publishedLine(week) } : null;
  })();
  const hasResultHint = !!(params.updated || params.deleted || params.changesPublished || params.deadlineSaved || params.warning);
  const confirmedResult = !params.error && hasResultHint && await hasScheduleReceipt(await requireSessionMutationProof(), params);
  // The publication action confirms held changes for this session and destination.
  const changesMoment = !publishedMoment && confirmedResult && params.changesPublished ? { title: M.changesPublished, line: M.changesPublishedLine } : null;
  const doneMoment = publishedMoment ?? changesMoment;
  const doneKey = `${weekStart}:${params.published ?? "changes"}`;
  const updatesOn = doneMoment ? pathEnabled("/app/updates", (await currentPresentation()).modules) : false;
  /* Final polish (confirmations review A #4): the day opened after a shift is saved, changed or deleted ("day" in the
   * address, the actions' own redirect) keeps the Direction B frame. What was saved is one inline done line; the day and
   * place are a facts line with the way back to the week. Nothing about when this view appears changes. */
  const reviewDone = !confirmedResult ? null : params.updated ? <><b>{t.shiftUpdated}</b>{pending ? <span>{t.publishWhenReady}</span> : null}</> : params.deleted ? <b>{t.shiftDeleted}</b> : null;
  const reviewContext = (phone: boolean) => reviewDay ? <div className="c-sched-review manager-schedule-context manager-issue-target" id={phone ? undefined : "schedule-review"} tabIndex={phone ? undefined : -1}>
    {reviewDone ? <p className="c-sched-review__done" role={phone && lang !== "es" ? undefined : "status"}><BDoneMark /><span className="c-sched-review__dt">{reviewDone}</span></p> : null}
    <p className="c-sched-review__ctx"><span className="c-sched-review__k">{t.openedForReview}</span><span className="b-sr">: </span><BSegs className="c-sched-review__v" parts={[`${dayLabel(reviewDay).weekday}, ${dayLabel(reviewDay).day}`, locationName]} /></p>
    <Link className="b-rowact b-rowact--go c-sched-review__all" href={`/app/schedule?week=${weekStart}${locationQuery}`}>{t.showFullWeek}</Link>
  </div> : null;
  // The location list and the "…" menu's rows, shared by the title row and the Direction B phone hero.
  const locationMenu = (band: boolean) => <ScheduleLocationMenu id={band ? "b-schedule-location-menu" : "schedule-location-menu"}
    band={band} label={t.location} name={locationName} choices={[
      {name: t.allLocations, href: rosterHref(weekStart, undefined, reviewDay), selected: selectedLocation === "all"},
      ...locations.map(l => ({name: l.shortName, href: rosterHref(weekStart, l.id, reviewDay), selected: selectedLocation === l.id})),
    ]} />;
  const moreItems = <>
              <div className="c-menu-group" role="group" aria-labelledby="schedule-options-week">
                <p className="c-menu-label" id="schedule-options-week">{t.thisWeek}</p>
                <div className="c-menu-card">
                {/* Review B2 (NV-013): Add shift and Build and publish are reachable from the menu at every width (the grid's
                  hover "+ Add" is a pointer-only shortcut). */}
                <Link className="nevora-action-menu-item" href={addFromRoster}><strong>{t.addShift}</strong></Link>
                {(await currentPresentation()).modules.marketplace ? <Link className="nevora-action-menu-item" href={withRosterReturn("/app/exchange/open-shifts", rosterHref(weekStart, selectedLocation === "all" ? undefined : selectedLocation, reviewDay))}><strong>{t.postedOpenShifts}</strong></Link> : null}
                <Link className="nevora-action-menu-item" href={publishHref}><strong>{t.buildAndPublish}</strong></Link>
                {/* Review Nov 14 (AR-9): team Availability had no menu entry for an Owner or Manager; it opens here, on the
                  week being planned, before the week is built. */}
                <Link className="nevora-action-menu-item" href={`/app/availability?week=${weekStart}${locationQuery}&from=schedule`}><strong>{t.availability}</strong><span className="b-sr">, </span><span className="c-menu-value">{t.whoCanWork}</span></Link>
                <ScheduleCopyForm actorId={session.id} className="nevora-action-menu-item c-sched-menu-copy" label={<strong>{selectedLocation !== "all" ? t.copyPreviousWeekAll : t.copyPreviousWeek}</strong>} command={{operationId:randomUUID(),kind:"PREVIOUS_WEEK",weekStart}} />
                <Link className="nevora-action-menu-item" href={withRosterReturn(`/app/schedule/templates?week=${weekStart}`, selectedLocation !== "all" || reviewDay ? rosterHref(weekStart, selectedLocation === "all" ? undefined : selectedLocation, reviewDay) : undefined)}><strong>{t.weekTemplates}</strong></Link>
                {session.role === "OWNER" && inView.length > 0 && <a className="nevora-action-menu-item" href="#schedule-labor-cost"><strong>{costCopy(costLang).title}</strong></a>}
                <PrintScheduleButton />
                </div>
              </div>
              <div className="c-menu-group" role="group" aria-labelledby="schedule-options-settings">
                <p className="c-menu-label" id="schedule-options-settings">{t.settings}</p>
                <div className="c-menu-card">
                <Link className="nevora-action-menu-item" href="/app/schedule/shift-times"><strong>{t.shiftTimes}</strong></Link>
                <Link className="nevora-action-menu-item" href={`/app/schedule/settings?week=${weekStart}`}><strong>{t.schedulingRules}</strong></Link>
                <Link className="nevora-action-menu-item manager-issue-target" id="schedule-deadline" href={`/app/schedule/settings?week=${weekStart}&open=deadline#rules-deadline`} ><strong>{t.availabilityDeadline}</strong><span className="b-sr">, </span><span className="c-menu-value">{deadlineText}</span></Link>
                <Link className="nevora-action-menu-item" href={withRosterReturn(`/app?week=${encodeURIComponent(weekStart)}&view=activity`, returnToRoster)}><strong>{t.activity}</strong></Link>
                </div>
              </div>
  </>;
  // Direction B (Jose approved Nov 5, 2026): on phones the schedule draws the teal hero, the week on glass and the day as a
  // card. A planning, publish-check or review view keeps the corporate layout, so those flows are unchanged.
  const bWeekState = !counts || !inView.length ? null
    : changes && !counts.drafts ? { text: `${t.publishedLead}${t.changes(changes)}`, tone: "due" as const }
    : counts.drafts ? { text: `${counts.drafts === inView.length ? t.draft : t.drafts(counts.drafts)}${changesText}`, tone: "due" as const }
    : counts.published === inView.length ? { text: t.published, tone: "ok" as const }
    : counts.published ? { text: t.publishedOf(counts.published, inView.length), tone: "glass" as const }
    : { text: t.notStarted, tone: "glass" as const };
  const planningCard = (id?: string) => planningWindow ? <PlanningWindowCard id={id} window={planningWindow}
    locationId={selectedLocation === "all" ? undefined : selectedLocation} viewingWeek={weekStart}
    owner={session.role === "OWNER"} locationQuery={locationQuery} lang={costLang} /> : null;
  const bSchedule = planningOpen ? undefined : {
    // Gaps G33 (Nov 23, 2026), each fact once on phones, as on the location Manager's Schedule: the day card already names
    // the day ("Today · Mon, Nov 23") and ends with Add shift for that day, so the band has no date line and adds a shift
    // only when the roster is empty (the card then offers Go to Team instead). Publish stays while something waits.
    sub: null,
    // Nov 9, 2026: the week's coverage from canonical schedule health, for the chosen location (or all of them).
    coverage: reviewDay ? undefined : weekRead?.coverageMinutes ? (selectedLocation === "all" ? weekRead.coverageMinutes.all : weekRead.coverageMinutes.byLocation[selectedLocation] ?? null) : null,
    actions: <>
      {fillWeek("b-ib b-glass fw-open fw-open--icon", true)}
      <ActionMenu id="b-schedule-more-actions" label={t.more} title={t.options} ariaLabel={t.moreAria} triggerClassName="b-ib b-glass" triggerContent={<DotsThreeIcon size={20} weight="bold" aria-hidden="true" />}>
        {moreItems}
      </ActionMenu>
      {/* Review B2 (NV-013): the band's white pill publishes while something waits, otherwise it adds a shift. */}
      {publishLabel ? <BButtonLink href={publishHref} kind="white" label={t.withWeek(publishLabel, formatWeekRange(weekStart))}>{publishLabel}</BButtonLink>
        : !roster.length ? <BButtonLink href={addFromRoster} kind="white" label={t.withWeek(t.addShift, formatWeekRange(weekStart))}><PlusIcon size={15} weight="bold" aria-hidden="true" />{t.addShift}</BButtonLink> : null}
    </>,
    location: locationMenu(true),
    weekState: bWeekState,
    toPlan: toPlan.map(location => {
      const drafted = statusFor(location.id) === "DRAFT";
      return { id: location.id, href: planHref(location.id), title: drafted ? t.notPublishedTitle(location.shortName) : t.notPlannedTitle(location.shortName),
        detail: drafted ? t.teamCantSee : t.nothingScheduled, action: drafted ? t.review : t.plan, label: drafted ? t.reviewAndPublish(location.shortName) : t.planLocation(location.shortName) };
    }),
    notes: <>
      {planningCard("phone-planning-week")}
      {repairNote("b")}
      <ScheduleRouteFeedback lang={lang} error={params.error} warning={params.warning} scoped={!confirmedResult} reviewChange={hasResultHint && !confirmedResult} dismissHref={dismissHref}/>
      {doneMoment ? <div className="b-sched-done b-done-host--flush"><BState kind="done" title={doneMoment.title} line={doneMoment.line}
        extra={publishedMoment ? <Celebration kind="SCHEDULE_PUBLISHED" eventKey={doneKey} confirmed /> : undefined}
        action={updatesOn ? { label: M.sendUpdate, href: "/app/updates/compose" } : undefined} /></div> : null}
      {reviewContext(true)}
      {confirmedResult && !reviewDay && params.updated ? <CorpNote announce>{pending ? t.shiftUpdatedPublishNote : t.shiftUpdatedNote}</CorpNote> : null}
      {confirmedResult && !reviewDay && params.deleted ? <CorpNote announce>{t.shiftDeletedNote}</CorpNote> : null}
      {confirmedResult && params.deadlineSaved ? <CorpNote announce>{t.deadlineUpdated}</CorpNote> : null}
    </>,
  };
  return withRepair(
    <CorpPage className="c-sched c-page--wide" labelledBy="schedule-title" lang={pageLang}>
      <CorpTitle id="schedule-title" title={t.title}
        actions={<>
          {/* Nov 1 upscale: the location control is a quiet select on the title row (desktop), or under the "…" on the
            subtitle's line (phones, by CSS); the subtitle no longer repeats how many locations there are. */}
          {locationMenu(false)}
          <span className="c-sched-actions">
            {fillWeek("c-btn c-btn--secondary c-btn--sm fw-open")}
            {/* Nov 1 upscale: "Schedule options" is two grouped lists, This week and Settings, one line per row. The week's
              "Today" link (on the week card, only when you're off this week) replaces Go to this week. The availability
              deadline is a row that opens its form in Scheduling rules (no inline date box or browser button). */}
            <ActionMenu id="schedule-more-actions" label={t.more} title={t.options} ariaLabel={t.moreAria} triggerClassName="c-icon-btn c-sched-more" triggerContent={<DotsThreeIcon weight="bold" className="c-ic" aria-hidden="true" />}>
              {moreItems}
            </ActionMenu>
            {/* Review B2 (NV-013): with nothing to publish, the title's action is Add shift (Publish when something waits). */}
            {publishAction ?? <CorpButtonLink href={addFromRoster} size="sm" aria-label={t.withWeek(t.addShift, formatWeekRange(weekStart))}><PlusIcon size={15} weight="bold" aria-hidden="true" />{t.addShift}</CorpButtonLink>}
          </span>
        </>}
        sub={<><span className="c-sched-sub__long">{todayLong}</span><span className="c-sched-sub__short">{todayShort}</span></>} />
      {confirmedResult && !reviewDay && params.updated ? <CorpNote announce>{pending ? t.shiftUpdatedPublishNote : t.shiftUpdatedNote}</CorpNote> : null}
      {confirmedResult && !reviewDay && params.deleted ? <CorpNote announce>{t.shiftDeletedNote}</CorpNote> : null}
      {confirmedResult && params.deadlineSaved ? <CorpNote announce>{t.deadlineUpdated}</CorpNote> : null}

      <p className="mws-print-title" aria-hidden="true">{workspace.name} · {formatWeekRange(weekStart)} · {locationName} · {t.timesIn(workspace.timeZone.replaceAll("_", " "))}</p>
      <ManagerIssueFocus prefix="schedule-" />
      {planningOpen ? <FocusOnArrival targetId="schedule-planning" /> : null}
      {planningCard()}
      <ManagerWeeklyRoster key={`${weekStart}:${selectedLocation}:${reviewDay ?? "all"}`} repairEmployeeId={leaveRepair?.employeeId} employees={roster} dates={dates} today={today} reviewDay={reviewDay} timeZone={workspace.timeZone}
        absences={absences} locationId={selectedLocation === "all" ? undefined : selectedLocation} openShifts={openShifts}
        corp={{ weekLabel: compactWeekRange(weekStart), previousHref: `/app/schedule?week=${previousWeek}${locationQuery}`, nextHref: `/app/schedule?week=${nextWeek}${locationQuery}`, status: weekState, addShiftHref, changedShiftIds,
          todayHref: weekStart === currentWeek ? undefined : `/app/schedule?week=${currentWeek}${locationQuery}`, observedAt: observedAt.toISOString() }}
        b={bSchedule}
        shiftBoard={shiftBoard}
        notices={<>
          {byPerson && windowsInView.length ? <Link className="swb__switch swb__switch--notice" href={viewHref()}>{lang === "es" ? "Por turno" : "By shift"}</Link> : null}
          {/* Review F3 (NV-090): route errors and warnings sit under the band, above the grid, not inside the band. */}
          <ScheduleRouteFeedback lang={lang} error={params.error} warning={params.warning} scoped={!confirmedResult} reviewChange={hasResultHint && !confirmedResult} dismissHref={dismissHref}/>
          {/* Phase 7 (moments): the published result is the first card under the band, so the band keeps its week stepper and
            * its height exactly as on a normal load (it used to sit above the stepper and push it onto the canvas). */}
          {doneMoment ? (
            <CorpCard as="div" ariaLabel={t.published}>
              <div className="b-done-host c-sched-done">
                <BState kind="done" heading title={<span id="schedule-published-title">{doneMoment.title}</span>} line={doneMoment.line}
                  extra={publishedMoment ? <Celebration kind="SCHEDULE_PUBLISHED" eventKey={doneKey} confirmed /> : undefined}
                  action={updatesOn ? { label: M.sendUpdate, href: "/app/updates/compose" } : undefined}
                  quiet={<Link className="b-done__quiet" href={`/app?week=${encodeURIComponent(weekStart)}`}>{M.backHome}</Link>} />
              </div>
            </CorpCard>
          ) : null}
          {repairNote("corp")}
          {/* Phase 8 (a.md #33): one location says it once ("Condado isn’t published"); the heading names several. */}
          {toPlan.length ? <CorpCard label={toPlan.length > 1 ? t.notPublishedYet : undefined} ariaLabel={t.cantSeeYet}>
            <CorpRows label={t.cantSeeYet}>{toPlan.map(location => {
              const drafted = statusFor(location.id) === "DRAFT";
              return <li key={location.id}><CorpRow href={planHref(location.id)} bold title={drafted ? t.notPublishedTitle(location.shortName) : t.notPlannedTitle(location.shortName)}
                detail={drafted ? t.teamCantSee : t.nothingScheduled} label={drafted ? t.reviewAndPublish(location.shortName) : t.planLocation(location.shortName)} chevron /></li>;
            })}</CorpRows>
          </CorpCard> : null}
          {generationReview ? <section className="c-card c-sched-plan mws-planning manager-issue-target" id="schedule-planning" tabIndex={-1} aria-labelledby="schedule-planning-title">
            <div className="c-card__head"><h2 className="c-card__label" id="schedule-planning-title">{t.buildAndPublish}</h2></div>
            <div className="c-card__body mws-planning-body"><p className="c-sched-plan__intro">{t.planIntro}</p>
              <ScheduleGenerationControls key={`${weekStart}:${selectedLocation}`} weekStart={weekStart} selectedLocation={selectedLocation} review={generationReview} />
              <SchedulePublicationControls weekStart={weekStart} locations={inView} review={publicationReview} held={pending ? { count: pending.pendingCount } : undefined}/>
            </div>
          </section> : null}
          {reviewContext(false)}
        </>} />
      {session.role === "OWNER" && inView.length > 0 ? <div className="b-keep c-schedule-pay">
        <LaborCostCard key={`${workspace.id}:${session.id}:${weekStart}:${selectedLocation}`} preferenceScope={`${workspace.id}:${session.id}`} weekStart={weekStart} lang={costLang}
          locations={inView.map(location => ({ id: location.id, name: location.shortName }))} />
      </div> : null}
    </CorpPage>
  );
  }
  if(!manager)return renderSchedule();
  const source=await withOperationalCompany(await requireSessionMutationProof(),renderSchedule);
  if(source.state==='unavailable')return <OperationalUnavailable lang={lang} title={t.unavailable} reason={source.reason}/>;
  return <ScopedReadFrame observation={scopedObservation(source)}>{source.data}</ScopedReadFrame>;
}

/** Whether this Manager holds Publish schedules at any location they manage. A refusal means no; other failures surface. */
async function scopedCanPublish(proof:Awaited<ReturnType<typeof requireSessionMutationProof>>):Promise<boolean>{
  try{return (await listWorkforcePermissions(proof)).permissions.some(grant=>grant.permission==='PUBLISH_SCHEDULE');}
  catch(error){if(isOperationalAuthorizationError(error))return false;throw error;}
}
