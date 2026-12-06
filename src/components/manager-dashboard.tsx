import { ManagerIssueFocus } from './manager-issue-focus';
import { teamHoursHref } from '@/lib/scheduling/team-hours';
import { rosterHref, withRosterReturn } from "@/lib/scheduling/roster-return";
import { DASHBOARD_COPY } from "./manager-dashboard-copy";
import { esDate, esTime } from "./employee-b/es-format";
import { ManagerAttendanceReview } from "./manager-attendance-review";
import type { HomeShortcut } from './owner-b/home-b';
import type { CoverageMinutes } from '@/lib/scheduling/coverage-minutes';
import type { HomePayrollStatus } from '@/lib/payroll/backlog-read';
import { WhosWorkingCorp } from "./whos-working-corp";
import { TeamOverviewCorp } from "./team/team-overview";
import { ManagerTimeCorrections } from "./manager-time-corrections";
import {HomeActionCenterProvider} from './manager-action-center';
import {FirstWeekSetupCard} from './first-week-setup';
import {OwnerBillingNotice} from './owner-b/billing-notice-card';
import { Temporal } from '@js-temporal/polyfill';
import { formatBusinessTimestamp } from "@/lib/business-time";
import { durationSentence } from "@/lib/duration-format";
import Link from "next/link";
import type { ManagerActionItem } from "@/lib/assistance/manager-actions";
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react/ssr';
import './manager-home.css';
import './manager-home-mobile.css';
import './manager-home-gusto.css';
import type { ReactNode } from 'react';
import type { ClockMonitor } from '@/lib/time-clock';
import { PremiumHomeLive, PremiumHomeSurface, type PremiumHomeWeek } from './premium-home';
import type { NextPay } from './payroll/my-pay';
import { Avatar, Card, CardBody, FilterPills, KitLink, PageBand, Row, Rows, StatGrid, Status } from './kit/kit';
import { presentItem } from '@/lib/action-center/present';
import { ArrowsLeftRightIcon, CalendarBlankIcon, CalendarMinusIcon, PaperPlaneTiltIcon, UserMinusIcon } from '@phosphor-icons/react/ssr';
import { CorpBody, CorpCard, CorpLink, CorpNav, CorpPage, CorpRow, CorpRows, CorpTitle } from './corp/corp';
import { BSegs, BSegsText } from './owner-b/b-kit';
import './schedule-activity.css';
import type { Today } from '@/lib/today/project';
import type { ActionCenter } from '@/lib/action-center/project';


/** Home's own views. Schedule and Requests have one destination each
 * (/app/schedule, Inbox filtered to Requests); /app redirects old links (R1). */
export type ManagerDashboardView =
  | "overview"
  | "attendance"
  | "team"
  | "activity";

export type DashboardLocationItem = {
  locationId: string;
  locationName: string;
  state: "NOT_STARTED" | "NEEDS_ATTENTION" | "READY" | "PUBLISHED";
  totalBlocks: number;
  coveredBlocks: number;
  uncoveredBlocks: number;
  scheduleStatus?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
};

export type DashboardDayItem = {
  date: string;
  weekday: string;
  day: string;
  shiftCount: number;
  gapCount: number;
};

export type DashboardHourItem = {
  employeeId: string;
  employeeName: string;
  scheduledHours: number;
  targetHours?: number;
  status: "UNDER" | "ON_TARGET" | "OVER" | "TARGET_MISSING";
};

export type DashboardRevisionItem = {
  revisionNumber: number;
  sourceType: string;
  createdAt: string;
} | null;

type Props = {
  rosterReturn?: string;
  confirmations?: { employeeId: string; name: string; confirmed: boolean; shifts: { locationId: string; shiftId: string | null }[] }[];
  /** SCRUM-218: the language of the Owner's first-week setup card (the rest of Home is English today). */
  billingNoticeEnabled?: boolean;
  setupLang?: 'en' | 'es';
  /** Signed-in Spanish (second release): the person's language, for the dates this component writes (app/page.tsx). */
  lang?: 'en' | 'es';
  /** Final polish (Nov 20, 2026): which optional modules are on, so Home's shortcuts only name pages that open. */
  shortcutModules?: { updates: boolean; timeOff: boolean };
  /** MK1: the next payday from My pay's pay schedule, for Home's Coming up row. */
  nextPay?: NextPay;
  payrollStatus?: HomePayrollStatus | null;
  /** Display-only compositions can supply prepared panels without mounting readers. */
  overviewSlots?: { actions: ReactNode; activity: ReactNode; today?: ReactNode; setup?: ReactNode; /** Fictional snapshots for the premium Home preview. */ snapshots?: { today: Today; actions: ActionCenter; monitor?: ClockMonitor } };
  /** Workspace date for the Home band, e.g. "Sunday, October 18". */
  dateLabel?: string;
  /** Signed-in Spanish: Home's greeting in the person's language (app/page.tsx); English when left out. */
  greeting?: string;
  role?: "OWNER" | "MANAGER";
  actorId?: string;
  correctionAuthority?:string;
  workspaceName: string;
  timeZone: string;
  firstName: string;
  weekStart: string;
  weekLabel: string;
  previousWeek: string;
  nextWeek: string;
  view: ManagerDashboardView;
  readyLocationCount: number;
  totalLocations: number;
  availabilitySubmitted: number;
  /** Employees and leads asked for availability this week; the submission denominator (O2). */
  availabilityEligible: number;
  activeEmployees: number;
  unavailableAllWeek: number;
  coverageIssueCount: number;
  coverageConfigured: boolean;
  pendingRequestCount: number;
  managerActions: ManagerActionItem[];
  locations: DashboardLocationItem[];
  days: DashboardDayItem[];
  /** Nov 9, 2026: canonical coverage minutes for the week (staffing, positions and lead apart). */
  coverage?: CoverageMinutes;
  hours: DashboardHourItem[];
  latestRevision: DashboardRevisionItem;
};

const tabs: Array<{ id: ManagerDashboardView; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "attendance", label: "Who’s working" },
  { id: "team", label: "Hours this week" },
  { id: "activity", label: "Activity" },
];

function dashboardHref(
  weekStart: string,
  view: ManagerDashboardView,
) {
  return view === "overview"
    ? `/app?week=${encodeURIComponent(weekStart)}`
    : `/app?week=${encodeURIComponent(weekStart)}&view=${view}`;
}

/** Team overview (Phase 7 rebuild): kit stats and rows from the dashboard's existing read. */
function TeamTab(props: Props) {
  const targetMissing = props.hours.filter(item => item.status === "TARGET_MISSING").length;
  const outside = props.hours.filter(item => item.status === "UNDER" || item.status === "OVER").length;
  const plural = (n: number, one: string, many: string) => `${n}\u00a0${n === 1 ? one : many}`;
  return <>
    <Card id="team-week" title="This week" meta={<KitLink href={`/app/availability?week=${encodeURIComponent(props.weekStart)}`}>View availability</KitLink>}>
      <StatGrid stats={[
        { label: "Active employees", value: props.activeEmployees },
        { label: "Availability received", value: `${props.availabilitySubmitted} of ${props.availabilityEligible}`, ariaLabel: `${props.availabilitySubmitted} of ${props.availabilityEligible} employees and leads sent availability` },
      ]} />
      <StatGrid stats={[
        { label: "No weekly hour target", value: targetMissing },
        { label: "Outside hour target", value: outside },
      ]} />
    </Card>
    <Card id="team-hours" title="Hours this week" meta={<KitLink href="/app/schedule/settings">Manage targets</KitLink>}
      foot={props.hours.length > 8 ? `Showing 8 of ${plural(props.hours.length, "person", "people")}` : undefined}>
      {props.hours.length ? <Rows label="Hours this week">{props.hours.slice(0, 8).map(item => <Row key={item.employeeId}
        leading={<Avatar initials={item.employeeName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase()} />}
        title={item.employeeName}
        meta={item.targetHours === undefined ? "No weekly hour target yet" : `${durationSentence(item.scheduledHours * 60)} scheduled · ${durationSentence(item.targetHours * 60)} target`}
        status={<Status tone={item.status === "ON_TARGET" ? "done" : item.status === "TARGET_MISSING" ? "neutral" : "review"}>
          {item.status === "UNDER" ? "Below target" : item.status === "OVER" ? "Above target" : item.status === "TARGET_MISSING" ? "Not set" : "On target"}</Status>} />)}
      </Rows> : <CardBody><p className="premium-note">Hours appear here as shifts are added.</p></CardBody>}
    </Card>
  </>;
}

/** Schedule activity (Release 1, board O-Activity): "‹ Schedule", Activity, the week and its locations, then one card per
 * day with the week's publication and dated items as rows (a grey round icon, the title, a 13px line). Same read as before. */
const ACTIVITY_ICON: Partial<Record<ManagerActionItem["type"], typeof CalendarBlankIcon>> = {
  // Phase 9 (spec 3.6): one glyph per concept, the ones the sidebar and Things to do use: CalendarMinus for time off,
  // UserMinus for a can't-work request.
  COVERAGE_GAP: CalendarBlankIcon, TIME_OFF: CalendarMinusIcon, EXCHANGE: ArrowsLeftRightIcon, CALLOUT: UserMinusIcon,
};
const ACTIVITY_SHOWN = 8;
function ActivityCorp(props: Props) {
  const lang = props.lang ?? props.setupLang ?? "en", t = DASHBOARD_COPY[lang];
  const origin = props.rosterReturn ? new URL(props.rosterReturn, "https://nevora.invalid") : undefined;
  const requestedLocation = origin?.searchParams.get("location");
  const locationId = requestedLocation === "all" ? undefined : requestedLocation ?? undefined;
  const selectedLocation = props.locations.find(location => location.locationId === locationId);
  const sameWeek = origin?.searchParams.get("week") === props.weekStart;
  const schedule = (sameWeek ? props.rosterReturn : undefined)
    ?? rosterHref(props.weekStart, locationId, undefined, origin?.searchParams.get("by") === "person");
  const people = (props.confirmations ?? []).map(person => ({...person, shifts: person.shifts.filter(shift => !locationId || shift.locationId === locationId)}))
    .filter(person => person.shifts.length).sort((a, b) => Number(a.confirmed) - Number(b.confirmed) || a.name.localeCompare(b.name, lang));
  const revisionLabels: Readonly<Record<string, string>> = t.revision;
  // A coverage window's time is workspace-local with no zone ("2026-11-03T00:00"): its day is its own date, never
  // re-read as UTC (that moved a midnight shift onto the previous day). Instants (with Z or an offset) convert.
  const local = (iso: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(iso);
  const dayKey = (iso: string) => { if (local(iso)) return iso.slice(0, 10); try { return new Intl.DateTimeFormat("en-CA", { timeZone: props.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso)); } catch { return iso.slice(0, 10); } };
  const clock = (iso: string) => { if (local(iso)) { const [h, m] = iso.slice(11, 16).split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; } try { return new Intl.DateTimeFormat("en-US", { timeZone: props.timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso)); } catch { return ""; } };
  const today = dayKey(new Date().toISOString());
  const instant = (at: string) => local(at)
    ? Temporal.PlainDateTime.from(at).toZonedDateTime(props.timeZone).epochMilliseconds
    : Date.parse(at);
  // The inbox prioritizes work; Activity shows recent dates first, with upcoming dates in forward order.
  const dated = props.managerActions.flatMap(item => {
    if (!item.dateTime) return [];
    const at = item.dateTime;
    return [{item, at, time: instant(at), upcoming: dayKey(at) > today}];
  }).sort((a, b) => Number(a.upcoming) - Number(b.upcoming) || (a.upcoming ? a.time - b.time : b.time - a.time));
  type Event = { key: string; at: string; time: number; title: string; detail: ReactNode; href?: string; label?: string; Icon: typeof CalendarBlankIcon; tint?: boolean };
  const events: Event[] = [
    ...(props.latestRevision ? [{ key: "revision", at: props.latestRevision.createdAt, time: instant(props.latestRevision.createdAt), title: revisionLabels[props.latestRevision.sourceType] ?? t.revision.other,
      detail: <BSegs parts={[esDate(props.weekLabel, lang), esTime(clock(props.latestRevision.createdAt), lang)]} />, Icon: PaperPlaneTiltIcon, tint: true }] : []),
    ...dated.slice(0, ACTIVITY_SHOWN).map(({item, at, time}): Event => {
      const shown = presentItem({ ...item, category: item.type === "TIME_OFF" || item.type === "EXCHANGE" || item.type === "CALLOUT" ? "requests" : "scheduling" }, "Open", "UTC", lang);
      return { key: item.id, at, time, title: shown.title, detail: <BSegsText text={shown.detail} />, href: item.href,
        label: `${shown.title}, ${shown.detail.replace(/\u00a0/g, " ")}`, Icon: ACTIVITY_ICON[item.type] ?? CalendarBlankIcon };
    }),
  ];
  // Review B5 (NV-109): what happened reads newest first with Today on top; anything dated after today (coverage gaps are
  // things to do, not events) is one "Coming up" card at the end, amber, with one link to Things to do.
  const days = [...new Set(events.map(event => dayKey(event.at)).filter(key => key <= today))].sort().reverse();
  const upcoming = events.filter(event => dayKey(event.at) > today).sort((a, b) => a.time - b.time);
  const dayLabel = (key: string) => { const text = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`)); const localized = esDate(text, lang); return key === today ? `${t.today} · ${localized}` : localized; };
  const row = (event: Event) => {
    const body = <>
      <span className={event.tint ? "c-act__icon c-act__icon--tint" : dayKey(event.at) > today ? "c-act__icon c-act__icon--amber" : "c-act__icon"} aria-hidden="true"><event.Icon weight="bold" className="c-ic c-ic--s" /></span>
      <span className="c-row__main"><span className="c-row__title c-row__title--b">{event.title}</span><span className="c-row__detail"><span>{event.detail}</span></span></span>
    </>;
    return <li key={event.key}>{event.href ? <Link className="c-row c-act__row" href={event.href} aria-label={event.label}>{body}</Link> : <div className="c-row c-act__row">{body}</div>}</li>;
  };
  return <CorpPage className="c-act" labelledBy="activity-title">
    <CorpNav back={{ href: props.rosterReturn ?? `/app/schedule?week=${encodeURIComponent(props.weekStart)}`, label: t.schedule }} title={t.activity} titleId="activity-title" phoneOnly />
    <CorpTitle title={t.activity} wide actions={<CorpLink href={props.rosterReturn ?? schedule}>{t.schedule}</CorpLink>} />
    <div className="c-act__sub">
      <span>{`${esDate(props.weekLabel, lang)} · ${t.allLocations}`}</span>
      <span className="c-act__weeks">
        <Link className="c-act__arrow" href={withRosterReturn(dashboardHref(props.previousWeek, "activity"), props.rosterReturn)} aria-label={t.previousWeek}><CaretLeftIcon className="c-ic c-ic--s" weight="bold" aria-hidden="true" /></Link>
        <Link className="c-act__arrow" href={withRosterReturn(dashboardHref(props.nextWeek, "activity"), props.rosterReturn)} aria-label={t.nextWeek}><CaretRightIcon className="c-ic c-ic--s" weight="bold" aria-hidden="true" /></Link>
      </span>
    </div>
    {props.confirmations && <ManagerIssueFocus prefix="schedule-confirmation-" />}
    {props.confirmations ? <CorpCard id="schedule-confirmations" label={t.confirmations}
      aside={people.length ? t.confirmedCount(people.filter(person => person.confirmed).length, people.length) : undefined}>
      {selectedLocation && <CorpBody><p>{selectedLocation.locationName}</p></CorpBody>}
      {people.length ? <CorpRows label={t.confirmations}>{people.map(person => {
        const single = person.shifts.length === 1 ? person.shifts[0].shiftId : null;
        const href = single ? withRosterReturn(`/app/schedule/edit?shiftId=${encodeURIComponent(single)}`, schedule)
          : person.shifts.some(shift => shift.shiftId) ? teamHoursHref(props.weekStart, person.employeeId) : undefined;
        const action = single ? t.viewShift : t.viewWeek;
        return <li key={person.employeeId} id={`schedule-confirmation-${person.employeeId}`} tabIndex={-1} className="manager-issue-target">
          <CorpRow title={person.name} detail={person.confirmed ? t.confirmed : t.pendingConfirmation}
            trail={href && <CorpLink href={href} prefetch={false} label={`${action}, ${person.name}`}>{action}</CorpLink>} />
        </li>;
      })}</CorpRows> : <CorpBody><p>{t.noConfirmations}</p></CorpBody>}
    </CorpCard> : null}
    {days.length ? days.map((key, index) => <CorpCard key={key} id={`activity-${key}`} label={dayLabel(key)}
      footer={index === days.length - 1 && dated.length > ACTIVITY_SHOWN ? <CorpLink href="/app/inbox" large>{t.showMore(dated.length - ACTIVITY_SHOWN)}</CorpLink> : undefined}>
      <CorpRows label={dayLabel(key)}>{events.filter(event => dayKey(event.at) === key).sort((a, b) => b.time - a.time).map(row)}</CorpRows>
    </CorpCard>) : upcoming.length ? null : <CorpCard id="activity-list"><CorpBody><p className="c-act__empty">{t.empty}</p></CorpBody></CorpCard>}
    {upcoming.length ? <CorpCard id="activity-upcoming" label={t.comingUp} footer={<CorpLink href="/app/inbox" large>{t.openInbox}</CorpLink>}>
      <CorpRows label={t.comingUp}>{upcoming.map(row)}</CorpRows>
    </CorpCard> : null}
  </CorpPage>;
}

/** The shared read runs only on live Home; the preview mounts no private reader. */
function SharedHomeRead({live, children, ...read}: {live: boolean; weekStart: string; actorId: string; owner: boolean; initialItems: ManagerActionItem[]; children: ReactNode}) {
  return live ? <HomeActionCenterProvider {...read}>{children}</HomeActionCenterProvider> : <>{children}</>;
}

/** The week facts Home shows, from the dashboard's existing read. */
export function homeWeek(props: Props): PremiumHomeWeek {
  return {
    weekStart: props.weekStart, weekLabel: props.weekLabel,
    plannedShifts: props.days.reduce((total, day) => total + day.shiftCount, 0),
    availabilitySubmitted: props.availabilitySubmitted, availabilityEligible: props.availabilityEligible,
    locations: props.locations.map(location => ({ name: location.locationName, state: location.scheduleStatus === 'PUBLISHED' ? 'published' as const : location.scheduleStatus === 'DRAFT' ? 'draft' as const : 'not_started' as const })),
    lastPublished: props.latestRevision ? formatBusinessTimestamp(props.latestRevision.createdAt, props.timeZone, props.lang ?? props.setupLang ?? 'en') : null,
  };
}

export function homeDateLabel(timeZone: string, lang: 'en' | 'es' = 'en', now = new Date()) {
  const options = { timeZone, weekday: 'long', month: 'long', day: 'numeric' } as const;
  try {
    if (lang === 'en') return new Intl.DateTimeFormat('en-US', options).format(now);
    const parts = new Intl.DateTimeFormat('es-PR', options).formatToParts(now);
    const weekday = parts.find(part => part.type === 'weekday')?.value ?? '';
    const month = parts.find(part => part.type === 'month')?.value ?? '';
    const day = parts.find(part => part.type === 'day')?.value ?? '';
    const capitalize = (word: string) => word.charAt(0).toLocaleUpperCase('es-PR') + word.slice(1);
    return `${capitalize(weekday)}, ${day} ${capitalize(month)}`;
  } catch { return ''; }
}

type DailyOwnerHomeProps = {
  actorId: string;
  firstName: string;
  greeting: string;
  dateLabel: string;
  weekStart: string;
  timeZone: string;
  workspaceName: string;
  lang: "en" | "es";
  shortcutModules: { updates: boolean; timeOff: boolean };
  billingNoticeEnabled: boolean;
};

function companyHomeShortcuts(modules: { updates: boolean; timeOff: boolean }): HomeShortcut[] {
  const shortcuts: HomeShortcut[] = ["shift", "employee"];
  if (modules.updates) shortcuts.push("update");
  if (modules.timeOff) shortcuts.push("timeOff");
  return shortcuts;
}

/** Daily staffing work comes from the live, authorized worklist and attendance readers. */
export function DailyOwnerHome(props: DailyOwnerHomeProps) {
  const {actorId, weekStart, firstName, lang, timeZone, workspaceName, greeting, dateLabel} = props;
  return <HomeActionCenterProvider key={`${actorId}:${weekStart}`} weekStart={weekStart} actorId={actorId} owner>
    <PremiumHomeLive corporate greeting={greeting} dateLabel={lang === 'es' ? homeDateLabel(timeZone, 'es') : dateLabel} timeZone={timeZone} workspaceName={workspaceName}
      homeB={{role: "OWNER", firstName, weekStart, thisWeek: false, shortcuts: companyHomeShortcuts(props.shortcutModules)}}
      setup={<FirstWeekSetupCard lang={lang}/>} setupCard setupHoldsItems={false}
      billing={props.billingNoticeEnabled ? <OwnerBillingNotice timeZone={timeZone}/> : null} />
  </HomeActionCenterProvider>;
}

/** Manager and Owner Home (premium direction, phase 2): band, Today, Next up, This week. */
function PremiumOverview(props: Props) {
  // Corporate (Release 1, board C-Owner): "Welcome back, Carmen".
  // Direction B (phones): This week's hours, shifts per day and people come from this page's own reads; nothing is estimated.
  const homeB = { role: props.role, firstName: props.firstName, weekStart: props.weekStart, days: props.days.map(day => ({ date: day.date, weekday: day.weekday, shiftCount: day.shiftCount })),
    scheduledHours: props.hours.reduce((total, row) => total + row.scheduledHours, 0), people: props.hours.filter(row => row.scheduledHours > 0).length,
    payrollHref: props.role === 'OWNER' && props.nextPay ? '/app/payroll' : undefined, coverage: props.coverage,
    shortcuts: props.shortcutModules ? companyHomeShortcuts(props.shortcutModules) : undefined };
  const common = { greeting: props.greeting ?? `Welcome back, ${props.firstName}`, dateLabel: props.role === 'OWNER' && (props.lang ?? props.setupLang) === 'es' ? homeDateLabel(props.timeZone, 'es') : props.dateLabel ?? homeDateLabel(props.timeZone), timeZone: props.timeZone, week: homeWeek(props), workspaceName: props.workspaceName, homeB };
  const slots = props.overviewSlots;
  if (slots?.snapshots) return <PremiumHomeSurface {...common} corporate nextPay={props.nextPay ?? null} payrollStatus={props.payrollStatus} setup={slots.setup ?? null} setupHoldsItems={!!slots.setup}
    today={slots.snapshots.today} monitor={slots.snapshots.monitor ?? null} actions={slots.snapshots.actions} actionsConnection="ready" />;
  return <SharedHomeRead key={`${props.actorId}:${props.weekStart}`} live weekStart={props.weekStart} actorId={props.actorId ?? ''}
    owner={props.role === 'OWNER'} initialItems={props.managerActions}>
    <PremiumHomeLive {...common} corporate nextPay={props.nextPay ?? null} payrollStatus={props.payrollStatus} setup={props.role === 'OWNER' ? <FirstWeekSetupCard lang={props.setupLang}/> : null} setupCard setupHoldsItems={false}
      billing={props.role === 'OWNER' && props.billingNoticeEnabled ? <OwnerBillingNotice timeZone={props.timeZone}/> : null} />
  </SharedHomeRead>;
}

const viewTitle: Record<Exclude<ManagerDashboardView, 'overview'>, { title: string; summary: string }> = {
  // Owner premium (A3): one name per place, the names the pages use (Who's working, Hours this week, Activity).
  attendance: { title: 'Who’s working', summary: 'Clock-ins today and corrections to review.' },
  team: { title: 'Hours this week', summary: 'Hours and availability by person.' },
  activity: { title: 'Activity', summary: 'Publications and changes.' },
};

/** Home's other views (Phase 7, IS-9): the band, a Back to Home, and the views as pills on the band. */
function PremiumHomeView(props: Props & { view: Exclude<ManagerDashboardView, 'overview'> }) {
  const copy = viewTitle[props.view];
  return <div className="manager-dashboard-v3 premium-legacy-page premium-home-view" data-nv-page="">
    <PageBand back={{ href: `/app?week=${encodeURIComponent(props.weekStart)}`, label: 'Home' }} title={copy.title} summary={copy.summary}
      aside={props.view === 'attendance' ? <span className="nv-masthead__eyebrow premium-band-aside">Today</span> : <span className="premium-week-eyebrow">
        <Link className="nv-band-control premium-week-arrow" href={dashboardHref(props.previousWeek, props.view)} aria-label="Previous week"><CaretLeftIcon size={18} weight="bold" aria-hidden="true" /></Link>
        <span>{props.weekLabel}</span>
        <Link className="nv-band-control premium-week-arrow" href={dashboardHref(props.nextWeek, props.view)} aria-label="Next week"><CaretRightIcon size={18} weight="bold" aria-hidden="true" /></Link>
      </span>}
      extra={<FilterPills label="Home views" items={tabs.filter(tab => tab.id !== 'overview').map(tab => ({ href: dashboardHref(props.weekStart, tab.id), label: tab.label, current: tab.id === props.view }))} />} />
    <div className="nv-content premium-legacy-content">
      {props.view === 'attendance' ? <div className="manager-attendance-stack">
        <ManagerAttendanceReview />
        <ManagerTimeCorrections key={props.correctionAuthority??props.actorId} actorId={props.actorId} authority={props.correctionAuthority}/>
        {props.role==='OWNER' ? <Link className="nv-link" href="/app/clocker-recovery">{DASHBOARD_COPY[props.lang ?? props.setupLang ?? "en"].clockerRecovery}</Link> : null}
      </div> : props.view === 'team' ? <TeamTab {...props} /> : <ActivityCorp {...props} />}
    </div>
  </div>;
}

export function ManagerDashboard(props: Props) {
  // Clean Manager (v3): Home is "Today"; its views keep their addresses. The old Home layout is gone (deleted, not restyled).
  if (props.view === 'overview') return <PremiumOverview {...props} />;
  // Release 1 (Team → Hours this week): the kit page, from the same read.
  if (props.view === 'team' && !props.overviewSlots) return <TeamOverviewCorp weekStart={props.weekStart} weekLabel={esDate(props.weekLabel, props.lang ?? props.setupLang ?? "en")} previousWeek={props.previousWeek}
    nextWeek={props.nextWeek} hours={props.hours} activeEmployees={props.activeEmployees} availabilitySubmitted={props.availabilitySubmitted} availabilityEligible={props.availabilityEligible} viewerId={props.actorId} lang={props.lang ?? props.setupLang} />;
  // Release 1 (board O-OnShift): Who's working, then the attendance review. Closing F1 (NV-240): time corrections are
  // reviewed under Time (Time corrections), not here.
  if (props.view === 'attendance' && !props.overviewSlots) return <WhosWorkingCorp homeHref={`/app?week=${encodeURIComponent(props.weekStart)}`}>
    <ManagerAttendanceReview />
    {props.role==='OWNER' ? <Link className="c-link c-link--l" href="/app/clocker-recovery">{DASHBOARD_COPY[props.lang ?? props.setupLang ?? "en"].clockerRecovery}</Link> : null}
  </WhosWorkingCorp>;
  // Release 1 (board O-Activity): Schedule activity is its own page under Schedule.
  if (props.view === 'activity') return <ActivityCorp {...props} />;
  return <PremiumHomeView {...props} view={props.view} />;
}
