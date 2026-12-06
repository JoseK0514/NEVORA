import { availabilityHref, type AvailabilityFilter } from '@/lib/scheduling/availability-return';
import { AvailabilityDeadlineForm } from '@/app/app/schedule/settings/availability-deadline-form';
import { scheduleWords } from '@/app/app/schedule/schedule-copy';
import Link from "next/link";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/ssr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import { ScheduleLocationMenu } from "./schedule-location-menu";
import { employeeCanWorkLocation } from "@/lib/scheduling/capabilities";
import { rosterHref } from "@/lib/scheduling/roster-return";
import { WholeWordHeading } from "@/components/whole-word-heading";
import { readPortalLanguage } from "@/lib/activation/language.server";
import { copy } from "./manager-availability-copy";
import { esBusinessDateTime } from "./availability-copy";
import {ScopedReadFrame} from '@/components/company-access/scoped-read-frame';
import {withOperationalCompany} from '@/lib/company-access/operational-scope.server';
import {OperationalUnavailable} from '@/components/company-access/operational-unavailable';
import {requireSessionMutationProof} from '@/lib/auth/session';
import { hasScheduleReceipt } from '@/lib/scheduling/route-receipt.server';
import { formatBusinessDateTime, formatBusinessDateTimeInput } from "@/lib/business-time";
import { AvailabilityTeamList } from "@/components/availability-team-list";
import { MANAGER_ROLES, requireRoles } from "@/lib/auth/permissions";
import { listEmployees, listLocations } from "@/lib/data/employees";
import { listTeamAvailabilityWindows } from "@/lib/data/availability";
import { listAvailabilitySubmissionStatuses } from "@/lib/data/availability-submissions";
import { getUpcomingAvailabilityWeek, getWeekSettings } from "@/lib/data/week-settings";
import { addDays, isValidWeekStart } from "@/lib/date-utils";
import { keepWhole } from "@/lib/keep-whole";
import { readNotificationConfig } from "@/lib/notifications/config";
import { communicationAuthority } from "@/lib/communications/service.server";
import { firstReleasePathAvailable } from "@/lib/first-release";
import { dateRange } from "@/lib/duration-format";
import { weekLabel } from "./quiet/quiet";
import { CorpBody, CorpCard, CorpNav, CorpNote, CorpPage, CorpTitle } from "./corp/corp";
import "@/app/app/schedule/schedule-tools.css";

export async function ManagerAvailability({ week, currentWeek, employeeId, timeZone, location, fromSchedule = false, byPerson = false, editDeadline = false, deadlineError, deadlineInput, deadlineSaved, initialFilter }: {
  timeZone: string; week?: string; currentWeek: string; employeeId?: string; location?: string; fromSchedule?: boolean; byPerson?: boolean; editDeadline?: boolean; deadlineError?: string; deadlineInput?: string; deadlineSaved?: string; initialFilter?: AvailabilityFilter;
}) {
  await requireRoles(MANAGER_ROLES);
  const validWeek = week !== undefined && isValidWeekStart(week);
  const invalidWeek = Boolean(week && !validWeek);
  const proof=await requireSessionMutationProof();
  const lang = (await readPortalLanguage(proof)).language, t = copy[lang];
  const dateTime = (value: string) => lang === "es" ? esBusinessDateTime(value, timeZone) : formatBusinessDateTime(value, timeZone);
  const source=await withOperationalCompany(proof,async()=>{
  const upcoming = validWeek ? null : await getUpcomingAvailabilityWeek(currentWeek);
  const selectedWeek = validWeek ? week! : upcoming?.weekStart ?? currentWeek;
  const [settings, statuses, windows, employees, locations] = await Promise.all([
    getWeekSettings(selectedWeek), listAvailabilitySubmissionStatuses(selectedWeek),
    listTeamAvailabilityWindows(selectedWeek), listEmployees(), listLocations(),
  ]);
    return {selectedWeek,settings,statuses,windows,employees,locations};
  });
  if(source.state==='unavailable')return <OperationalUnavailable title={t.teamAvailabilityUnavailable} reason={source.reason} lang={lang}/>;
  const {selectedWeek,settings,statuses,windows,employees,locations}=source.data;

  const selectedLocation = locations.find(site => site.id === location);
  const scoped = Boolean(location && location !== "all");
  const unknownLocation = scoped && !selectedLocation;
  const employeesById = new Map(employees.map(employee => [employee.id, employee]));
  const visibleStatuses = scoped ? statuses.filter(status => {
    const person = employeesById.get(status.employeeId);
    return selectedLocation && person && employeeCanWorkLocation(person, selectedLocation.id);
  }) : statuses;
  const hrefFor = (targetWeek: string, site?: string) => {
    const params = new URLSearchParams({ week: targetWeek });
    if (site) params.set("location", site);
    if (fromSchedule) params.set("from", "schedule");
    if (fromSchedule && byPerson) params.set("by", "person");
    return `/app/availability?${params}`;
  };
  const scheduleHref = rosterHref(selectedWeek, selectedLocation?.id, undefined, fromSchedule && byPerson);
  const locationNames = new Map(locations.map(location => [location.id, location.shortName]));
  const windowsByEmployee = new Map<string, typeof windows>();
  for (const window of windows) {
    const employeeWindows = windowsByEmployee.get(window.employeeId);
    if (employeeWindows) employeeWindows.push(window);
    else windowsByEmployee.set(window.employeeId, [window]);
  }
  const ordered = [...visibleStatuses].sort((a, b) => Number(a.submitted) - Number(b.submitted) || a.windowCount - b.windowCount || a.employeeName.localeCompare(b.employeeName));
  const locked = Boolean(settings?.availabilityDeadline && new Date(settings.availabilityDeadline).getTime() < new Date().getTime());
  const reviewEmployees = ordered.map(status => ({
    ...status,
    locationName: locationNames.get(employeesById.get(status.employeeId)?.primaryLocationId ?? "") ?? t.noPrimaryLocation,
    windows: windowsByEmployee.get(status.employeeId) ?? [],
    updatedLabel: status.updatedAt ? (lang === "es" ? dateTime(status.updatedAt) : keepWhole(dateTime(status.updatedAt))) : undefined,
  }));
  const deadline = settings?.availabilityDeadline ? (lang === "es" ? dateTime(settings.availabilityDeadline) : keepWhole(dateTime(settings.availabilityDeadline))) : null;

  // Quiet (v4, approved Oct 23): the week and the count under the title, the deadline as one row, then the people.
  const remindersOn = readNotificationConfig(process.env).featureEnabled;
  const availabilityReturn = availabilityHref(selectedWeek, location, fromSchedule, byPerson, employeeId, initialFilter);
  const deadlineHref = `${availabilityHref(selectedWeek, location, fromSchedule, byPerson, employeeId)}&edit=deadline`;
  const deadlineDay = settings?.availabilityDeadline ? new Intl.DateTimeFormat(lang === "es" ? "es-PR" : "en-US", { timeZone, weekday: "short", month: "short", day: "numeric" }).format(new Date(settings.availabilityDeadline)) : null;
  // Reminders (U10): the command needs the session's communication authority (the same value the Updates pages hand
  // their client), the week and its exact deadline. A week with no deadline, or a closed one, offers no reminder.
  let authority: string | undefined;
  try { authority = communicationAuthority(proof); } catch { authority = undefined; }
  const deadlineAt = settings?.availabilityDeadline ? new Date(settings.availabilityDeadline) : null;
  // Codex review of 36042a715: the first release profile removes the reminder routes, so this page offers no reminder,
  // no "couldn't check" retry and no "set a deadline to send reminders" note when they are off.
  const remindersAvailable = firstReleasePathAvailable("/api/manager/reminders");
  const remind = remindersAvailable && authority && deadlineAt && Number.isFinite(deadlineAt.getTime()) && !locked && (proof.employee.role === "OWNER" || proof.employee.role === "MANAGER")
    ? { authority, timeZone, actor: proof.employee.role, weekStart: selectedWeek, expectedDeadline: deadlineAt.toISOString(), week: lang === "es" ? dateRange(selectedWeek, selectedWeek, { year: "never", locale: "es-PR" }) : keepWhole(dateRange(selectedWeek, selectedWeek, { year: "never" })) } : null;
  // Phase 2 (Schedule tools, C10, Nov 23, 2026): Direction B for real. The Corp page the B layer draws as the band (the
  // title and the week); then the deadline row and one card of people with Not sent and Sent as its filter chips, as on
  // Team. Same reads, links, reminders and deep link as before.
  const selectedWeekLabel = lang === "es" ? dateRange(selectedWeek, addDays(selectedWeek, 6), { year: "never", locale: "es-PR" }) : weekLabel(selectedWeek);
  const weekLine = keepWhole(t.weekOf.replace("{selectedWeek}", selectedWeekLabel));
  // Gap 1 (Owner pass 4, Dec 5, 2026): the deadline editor returns here with ?deadlineSaved=1, after a save or a clear.
  // Say so only when this session's signed receipt confirms it, so a bookmarked or shared link never claims a save that
  // didn't happen. The week's deadline as read now tells a save from a removal.
  const deadlineConfirmed = !editDeadline && !deadlineError && Boolean(deadlineSaved) && validWeek
    && await hasScheduleReceipt(proof, { week, location, deadlineSaved }, '/app/availability');
  if (editDeadline) {
    const rules = scheduleWords(lang).rules;
    return <ScopedReadFrame observation={source} lang={lang}>
      <CorpPage className="c-rules c-page--narrow" labelledBy="availability-deadline-title" lang={lang}>
        <CorpNav back={{ href: availabilityReturn, label: t.availability }} title={t.deadlineTitle} titleId="availability-deadline-title" phoneOnly />
        <CorpTitle title={t.deadlineTitle} wide />
        <CorpCard label={weekLine}><CorpBody>
          <p className="c-rf-help">{t.deadlineScope}</p>
          {deadlineError ? <p className="c-st__msg c-st__msg--error form-error" role="alert">{Object.hasOwn(rules.errors, deadlineError) ? rules.errors[deadlineError] : rules.errors.other}</p> : null}
          <AvailabilityDeadlineForm key={`${selectedWeek}:${deadlineInput ?? settings?.availabilityDeadline ?? ""}`}
            week={selectedWeek} initial={deadlineInput ?? formatBusinessDateTimeInput(settings?.availabilityDeadline, timeZone)}
            timeZone={timeZone} lang={lang} availabilityReturn={availabilityReturn} />
        </CorpBody></CorpCard>
      </CorpPage>
    </ScopedReadFrame>;
  }
  return (<ScopedReadFrame observation={source} lang={lang}>
    <CorpPage className="c-avteam c-page--narrow" labelledBy="avteam-title">
      <CorpNav back={fromSchedule ? { href: scheduleHref, label: t.schedule } : proof.employee.role === "OWNER" ? { href: "/app/requests/hub", label: t.requests } : { href: "/app/inbox", label: t.thingsToDo }} title={lang === "es" ? <WholeWordHeading text={t.availability} /> : t.availability} titleId="avteam-title" phoneOnly />
      <p className="c-phone-sub" aria-hidden="true">{weekLine}</p>
      <CorpTitle title={t.availability} sub={weekLine} wide />
      <nav className="c-avteam__context" aria-label={t.weeks}>
        <Link href={scheduleHref}>{t.schedule}</Link>
        <ScheduleLocationMenu id="availability-location" label={t.location} name={unknownLocation ? t.unknownLocation : selectedLocation?.shortName ?? t.allLocations}
          choices={[{name: t.allLocations, href: hrefFor(selectedWeek), selected: !scoped}, ...locations.map(site => ({
            name: site.shortName, href: hrefFor(selectedWeek, site.id), selected: site.id === selectedLocation?.id,
          }))]} />
        <span className="c-avteam__week-links">
          <Link href={hrefFor(addDays(selectedWeek, -7), location)} aria-label={t.previous}><CaretLeftIcon size={18} weight="bold" aria-hidden="true" /></Link>
          <Link href={hrefFor(addDays(selectedWeek, 7), location)} aria-label={t.next}><CaretRightIcon size={18} weight="bold" aria-hidden="true" /></Link>
        </span>
      </nav>
      {invalidWeek ? <p className="c-st__msg c-st__msg--error form-error" role="alert">{t.thatWeekIsnTValidSoThisIs}</p> : null}
      {deadlineConfirmed ? <CorpNote announce>{settings?.availabilityDeadline ? t.deadlineSaved : t.deadlineRemoved}</CorpNote> : null}
      {unknownLocation ? <p role="status">{t.unknownLocation}</p> :
      <AvailabilityTeamList key={`${selectedWeek}:${location ?? "all"}:${fromSchedule}`} planning={fromSchedule} locationScoped={scoped}
        emptyLabel={scoped ? t.noLocationStaff : undefined} employees={reviewEmployees} employeeId={employeeId} remind={remind}
        initialFilter={initialFilter} missingDeadlineHref={deadlineAt || !remindersAvailable ? undefined : deadlineHref}
        deadline={{ title: t.deadline, detail: locked ? t.passedDeadline.replace("{deadline}", deadline ?? "") : remindersOn && deadline ? t.peopleAreRemindedTheDayBefore : undefined,
          value: deadlineDay ?? t.notSet, href: deadlineHref }} />}
    </CorpPage>
  </ScopedReadFrame>);
}
