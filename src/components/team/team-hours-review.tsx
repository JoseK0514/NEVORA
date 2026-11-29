import { CorpBody, CorpCard, CorpLink, CorpNav, CorpPage, CorpRow, CorpRows, CorpTitle } from "@/components/corp/corp";
import { ScheduleRouteFeedback } from "@/components/company-access/schedule-route-feedback";
import { OperationalUnavailable } from "@/components/company-access/operational-unavailable";
import { ScopedReadFrame } from "@/components/company-access/scoped-read-frame";
import { BRouteError } from "@/components/owner-b/b-route-error";
import { HOME_PAGE_COPY } from "@/app/app/home-page-copy";
import { shortDay, times, weekRange } from "@/app/app/schedule/schedule-copy";
import { TEAM_COPY } from "@/components/team-copy";
import { scopedObservation } from "@/lib/company-access/observation";
import { withOperationalCompany } from "@/lib/company-access/operational-scope.server";
import { getAvailabilitySubmissionSummary } from "@/lib/data/availability-submissions";
import { listLocations } from "@/lib/data/employees";
import { listEmployeeHourTargets } from "@/lib/data/schedule-health";
import { listWeekShifts } from "@/lib/data/schedules";
import { addDays, formatTimeRange } from "@/lib/date-utils";
import type { PortalLang } from "@/lib/i18n/portal-lang";
import { teamHourRows, teamHoursHref } from "@/lib/scheduling/team-hours";
import type { SessionMutationProof } from "@/lib/shift-changes/types";
import { TeamOverviewCorp, TeamWeekPicker, hoursDetail } from "./team-overview";

export async function TeamHoursReview({ week, employee, from, warning, proof, lang }: {
  week: string; employee?: string; from?: "profile"; warning?: string; proof: SessionMutationProof; lang: PortalLang;
}) {
  const source = await withOperationalCompany(proof, async () => {
    const [people, shifts, summary, locations] = await Promise.all([
      listEmployeeHourTargets(employee),
      listWeekShifts({ weekStart: week, employeeId: employee, byBusinessWorkweek: true }),
      employee ? null : getAvailabilitySubmissionSummary(week),
      employee ? listLocations({ includeInactive: true }) : [],
    ]);
    return { rows: teamHourRows(week, people, shifts), summary, locations };
  });
  const t = TEAM_COPY[lang], home = HOME_PAGE_COPY[lang];
  const profile = employee && from === "profile";
  const back = profile ? `/app/employees/${encodeURIComponent(employee)}` : teamHoursHref(week);
  const backLabel = profile ? t.employeeProfile : t.hoursThisWeek;
  const current = teamHoursHref(week, employee, from);
  if (source.state === "unavailable") {
    if (source.reason !== "read_failed") return <OperationalUnavailable lang={lang} title={home.unavailable} reason={source.reason} />;
    return <BRouteError title={home.didntLoad} sub={home.nothingChanged} spoken={home.spoken} line={home.checkConnection}
      retryHref={current} away={employee ? { href: back, label: backLabel } : { href: "/app/employees", label: t.team }} />;
  }
  const { rows, summary, locations } = source.data;
  const person = rows[0], label = weekRange(week, lang);
  const review = new URLSearchParams({ hoursReturn: current });
  const locationNames = new Map(locations.map(place => [place.id, place.shortName || place.name]));
  return <ScopedReadFrame observation={scopedObservation(source)} lang={lang}>
    {summary ? <TeamOverviewCorp weekStart={week} weekLabel={label} previousWeek={addDays(week, -7)} nextWeek={addDays(week, 7)}
      hours={rows} activeEmployees={summary.activeEmployees} availabilitySubmitted={summary.submittedEmployees}
      availabilityEligible={summary.eligibleEmployees} viewerId={proof.employee.id} lang={lang} />
    : <CorpPage className="c-person-hours c-page--narrow" label={t.shifts} lang={lang}>
      <CorpNav back={{ href: back, label: backLabel }} title={person?.employeeName ?? t.shifts} phoneOnly />
      <div className="c-only-wide"><CorpLink href={back}>{backLabel}</CorpLink></div>
      <CorpTitle title={person?.employeeName ?? t.shifts} wide />
      <TeamWeekPicker weekLabel={label} previousHref={teamHoursHref(addDays(week, -7), employee, from)} nextHref={teamHoursHref(addDays(week, 7), employee, from)} lang={lang} />
      {person ? <>
        <ScheduleRouteFeedback warning={warning} scoped lang={lang} />
        <CorpCard id="person-week-shifts" label={t.shifts} count={person.shifts.length}
          aside={<CorpLink href={`/app/schedule/new?${new URLSearchParams({ week, employeeId: person.employeeId, hoursReturn: current })}`}>{t.addShift}</CorpLink>}>
          <CorpBody>{hoursDetail(person, t)}</CorpBody>
          {person.shifts.length ? <CorpRows label={t.shifts}>{person.shifts.map(shift => {
            const date = shortDay(shift.date, lang), time = times(formatTimeRange(shift.startTime, shift.endTime), lang);
            const where = locationNames.get(shift.locationId) ?? shift.locationId;
            const detail = [time, ...(shift.endTime < shift.startTime || shift.endTime === "24:00" ? [t.overnight] : []), where].join(" · ");
            return <li key={shift.id}><CorpRow href={`/app/schedule/edit?shiftId=${encodeURIComponent(shift.id)}&${review}`}
              prefetch={false} bold title={date} detail={detail} label={`${t.editShift}, ${date}, ${detail}`} /></li>;
          })}</CorpRows> : <CorpBody>{t.emptyWeek}</CorpBody>}
        </CorpCard>
      </> : <CorpBody>{t.unavailablePerson}</CorpBody>}
    </CorpPage>}
  </ScopedReadFrame>;
}
