import { rosterReturnHref, withRosterReturn } from "@/lib/scheduling/roster-return";
import { routeTitle } from "@/app/app/route-titles";
import {scopedObservation} from '@/lib/company-access/observation';
import {ScopedReadFrame} from '@/components/company-access/scoped-read-frame';
import {readOperationalAuthority,withOperationalCompany} from '@/lib/company-access/operational-scope.server';
import {OperationalUnavailable} from '@/components/company-access/operational-unavailable';
import { redirect } from "next/navigation";
import { CoverageAssistant } from "@/components/coverage-assistant";
import { MANAGER_ROLES, requireRoles } from "@/lib/auth/permissions";
import { listEmployees, listLocations } from "@/lib/data/employees";
import { listHourFairness } from "@/lib/data/hour-fairness";
import { getShiftValidationContext } from "@/lib/data/schedules";
import { listPositions } from "@/lib/data/positions";
import { requireSessionMutationProof } from "@/lib/auth/session";
import { readCoverageRepair,readScopedCoverageRepair,readScopedCoverageSuggestions } from "@/lib/data/coverage-repair.server";
import { coverDraftShiftUrl, coverageRepairUrl, parseCoverageRepairLocator, CoverageRepairConflictError } from "@/lib/scheduling/coverage-repair";
import {
  isDateInWeek,
  isValidWeekStart,
} from "@/lib/date-utils";
import { rankCoverageCandidates } from "@/lib/scheduling/coverage-ranking";
import { businessDateStart, shiftPeriod } from "@/lib/scheduling/periods";
import { readPortalLanguage } from "@/lib/activation/language.server";
import { scheduleWords, type ScheduleLang } from "../schedule-copy";

/** Review B1 (NV-022): the page title in the tab and for screen readers. */
export const generateMetadata = routeTitle("coverage");

/** What a coverage gap still needs, in words. Codex C2 adds a numeric `count` (and `positionName` on POSITION targets);
 * until that read reaches this branch, the server's sentence ("2 employees missing", "Cashier: 1 missing") is reworded,
 * and any other label is shown as it is. */
type NeedTarget = { target: string; label: string; count?: number; positionName?: string };
function needLabel({ target, label, count, positionName }: NeedTarget, lang: ScheduleLang = "en") {
  const t = scheduleWords(lang).cover, people = t.morePeople;
  if (target === "LEAD") return t.leadNeeded;
  if (typeof count === "number" && target === "STAFFING") return people(count);
  if (typeof count === "number" && target === "POSITION" && positionName) return t.positionMore(positionName, count);
  const staff = /^(\d+) employees (?:missing|needed)$/.exec(label);
  if (staff) return people(Number(staff[1]));
  const position = /^(.+): (\d+) (?:missing|needed)$/.exec(label);
  if (position) return t.positionMore(position[1], position[2]);
  return label;
}

export default async function CoverageSuggestionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    rosterReturn?: string;
    week?: string;
    date?: string;
    locationId?: string;
    start?: string;
    end?: string;
    lead?: string;
    positionId?: string;
    repair?: string;
    refresh?: string;
    saved?: string;
  }>;
}) {
  await requireRoles(MANAGER_ROLES);
  const proof=await requireSessionMutationProof();
  const params = await searchParams;
  const rosterReturn = rosterReturnHref(params.rosterReturn);
  const access = await readOperationalAuthority(proof);
  const scoped = access.state === 'ready' && access.scope?.mode === 'LOCATIONS';
  let lang:ScheduleLang='en';try{lang=(await readPortalLanguage(proof)).language;}catch{/* English */}
  const t=scheduleWords(lang).cover;
  if (params.repair !== undefined) {
    let locator;
    try { locator = parseCoverageRepairLocator(params.repair); }
    catch { redirect('/app/schedule?error=COVERAGE_REVIEW_STALE'); }
    const source=scoped ? await readScopedCoverageRepair(locator,proof,params.refresh==='1') : await withOperationalCompany(proof,async()=>{
      try{return await readCoverageRepair(locator,proof,params.refresh==='1');}
      catch(error){if(!(error instanceof CoverageRepairConflictError))throw error;return null;}
    });
    if(source.state==='unavailable')return <OperationalUnavailable lang={lang} title={t.reviewUnavailable} reason={source.reason} scoped={scoped}/>;
    const review=source.data;
    const back = `/app/schedule?week=${encodeURIComponent(locator.weekStart)}&location=${encodeURIComponent(locator.locationId)}`;
    const status = review?.status ?? 'STALE';
    return <ScopedReadFrame observation={scopedObservation(source)}><CoverageAssistant
      date={locator.date}
      startTime={locator.startTime}
      endTime={locator.endTime}
      locationName={review?.location.shortName ?? locator.locationId}
      positionName={review?.position?.name}
      designatedLead={review?.designatedLead ?? locator.reported.requiresLead}
      backHref={rosterReturn ?? back}
      status={status}
      repair
      saved={!scoped && params.saved === '1'}
      reviewOnly={scoped}
      addShiftHref={scoped
        ? review && 'draft' in review && review.draft ? withRosterReturn(coverDraftShiftUrl(review.locator, review.designatedLead), rosterReturn) : undefined
        : withRosterReturn(coverDraftShiftUrl({...locator,positionId:undefined}, false), rosterReturn)}
      rulesHref={scoped ? undefined : `/app/schedule/settings?week=${encodeURIComponent(locator.weekStart)}`}
      refreshHref={withRosterReturn(coverageRepairUrl(locator, true), rosterReturn)}
      requirements={review?.targets.map(target => ({
        label: needLabel(target as NeedTarget, lang),
        selected: target.target === review.locator.target && (target.target !== 'POSITION' || target.positionId === review.locator.positionId),
        href: withRosterReturn(coverageRepairUrl({
          ...review.locator,
          target: target.target,
          positionId: 'positionId' in target ? target.positionId : undefined,
        }), rosterReturn),
      }))}
      candidates={(review?.candidates ?? []).map(candidate => ({
        employeeId: candidate.employeeId,
        employeeName: candidate.employeeName,
        scheduledHours:candidate.scheduledHours,
        targetHours:candidate.targetHours,
        href: withRosterReturn(`/app/schedule/new?review=${encodeURIComponent(candidate.review)}`, rosterReturn),
      }))}
    /></ScopedReadFrame>;
  }
  const weekStart = params.week ?? "";
  const date = params.date ?? "";
  const locationId = params.locationId ?? "";
  const startTime = params.start ?? "";
  const endTime = params.end ?? "";

  // Review B5 (NV-090): opened with no shift chosen (a bare link), it goes to the week's open shifts, not to an error.
  if (!params.week && !params.date && !params.start && !params.end && !params.locationId) redirect("/app/schedule?view=open");
  try { businessDateStart(weekStart); shiftPeriod({ date, startTime, endTime }); } catch { redirect("/app/schedule?error=INVALID_SHIFT"); }
  if (
    !isValidWeekStart(weekStart) ||
    !isDateInWeek(date, weekStart) ||
    !locationId ||
    !/^\d{2}:\d{2}$/.test(startTime) ||
    !/^\d{2}:\d{2}$/.test(endTime) ||
    startTime === endTime
  ) {
    redirect("/app/schedule?error=INVALID_SHIFT");
  }

  if (scoped) {
    const period = {weekStart,date,locationId,startTime,endTime,positionId:params.positionId};
    const designatedLead = params.lead === '1';
    const source = await readScopedCoverageSuggestions(period,proof,designatedLead);
    if (source.state === 'unavailable') return <OperationalUnavailable lang={lang} title={t.suggestionsUnavailable} reason={source.reason} scoped/>;
    const {locationName,positionName,candidates,draft} = source.data;
    return <ScopedReadFrame observation={scopedObservation(source)}><CoverageAssistant
      date={date} startTime={startTime} endTime={endTime} locationName={locationName} positionName={positionName}
      designatedLead={designatedLead} backHref={rosterReturn ?? `/app/schedule?week=${weekStart}&location=${encodeURIComponent(locationId)}`}
      status="READY" addShiftHref={draft ? withRosterReturn(coverDraftShiftUrl(period,designatedLead), rosterReturn) : undefined}
      candidates={candidates.map(person => ({...person, href:draft ? withRosterReturn(coverDraftShiftUrl(period,designatedLead,person.employeeId), rosterReturn) : undefined}))}
    /></ScopedReadFrame>;
  }

  const source=await withOperationalCompany(proof,async()=>{
  const [employees, fairness, locations, positions] = await Promise.all([
    listEmployees(),
    listHourFairness(weekStart),
    listLocations(),
    params.positionId ? listPositions() : Promise.resolve([]),
  ]);

  const fairnessMap = new Map(
    fairness.map((item) => [item.employeeId, item.priorUnderTargetWeeks]),
  );

  const inputs = await Promise.all(
    employees.map(async (employee) => {
      const context = await getShiftValidationContext({
        employeeId: employee.id,
        locationId,
        date,
        weekStart,
        positionId: params.positionId,
      });
      if (!context) return null;
      return {
        employeeName: `${employee.firstName} ${employee.lastName}`,
        role: employee.role,
        primaryLocationId: employee.primaryLocationId,
        priorUnderTargetWeeks: fairnessMap.get(employee.id) ?? 0,
        rules: {
          candidate: {
            employeeId: employee.id,
            locationId,
            date,
            startTime,
            endTime,
            isDesignatedLead: params.lead === "1",
            positionId: params.positionId,
          },
          ...context,
        },
      };
    }),
  );
  const candidates = rankCoverageCandidates(
    inputs.filter((input) => input !== null),
  );
    return {locations,positions,candidates};
  });
  if(source.state==='unavailable')return <OperationalUnavailable lang={lang} title={t.suggestionsUnavailable} reason={source.reason}/>;
  const {locations,positions,candidates}=source.data;
  const location = locations.find((item) => item.id === locationId);
  const position = positions.find(item => item.id === params.positionId);

  return <ScopedReadFrame observation={scopedObservation(source)}><CoverageAssistant
    date={date}
    startTime={startTime}
    endTime={endTime}
    locationName={location?.shortName ?? locationId}
    positionName={position?.name}
    designatedLead={params.lead === '1'}
    backHref={rosterReturn ?? `/app/schedule?week=${weekStart}&location=${encodeURIComponent(locationId)}`}
    status="READY"
    addShiftHref={withRosterReturn(`/app/schedule/new?week=${weekStart}&date=${date}&locationId=${encodeURIComponent(locationId)}&start=${startTime}&end=${endTime}${params.lead === "1" ? "&lead=1" : ""}${params.positionId ? `&positionId=${encodeURIComponent(params.positionId)}` : ''}`, rosterReturn)}
    rulesHref={`/app/schedule/settings?week=${weekStart}`}
    candidates={candidates.map(candidate => ({
      employeeId: candidate.employeeId,
      employeeName: candidate.employeeName,
      role: candidate.role,
      primaryLocationName: locations.find(item => item.id === candidate.primaryLocationId)?.shortName,
      scheduledHours: candidate.scheduledHours,
      targetHours: candidate.targetHours,
      hoursNeeded: candidate.hoursNeeded,
      priorUnderTargetWeeks: candidate.priorUnderTargetWeeks,
      href: withRosterReturn(`/app/schedule/new?week=${weekStart}&date=${date}&locationId=${locationId}&employeeId=${candidate.employeeId}&start=${startTime}&end=${endTime}${params.lead === "1" ? "&lead=1" : ""}${params.positionId ? `&positionId=${encodeURIComponent(params.positionId)}` : ''}`, rosterReturn),
    }))}
  /></ScopedReadFrame>;
}
