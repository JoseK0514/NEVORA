import { withOperationalCompany } from "@/lib/company-access/operational-scope.server";
import { OperationalUnavailable } from "@/components/company-access/operational-unavailable";
import { requireSessionMutationProof } from "@/lib/auth/session";
import { CorpNav, CorpPage, CorpTitle } from "@/components/corp/corp";
import { MANAGER_ROLES, requireRoles } from "@/lib/auth/permissions";
import { listLocations } from "@/lib/data/employees";
import { listCoverageWindows, listLocationStaffingSettings } from "@/lib/data/schedule-health";
import { formatTime, formatTimeRange } from "@/lib/date-utils";
import { readPortalLanguage } from "@/lib/activation/language.server";
import { scheduleSettingsLinks, settingsWords } from "../settings/settings-navigation";
import { getWorkspace } from "@/lib/data/workspaces";
import { businessDate } from "@/lib/business-time";
import { isValidWeekStart, weekStartFor } from "@/lib/date-utils";
import { times } from "../schedule-copy";
import { shiftTimesCopy, type ShiftTimesLang } from "./shift-times-copy";
import { groupShiftTimes, timeChoices } from "./shift-times-model";
import { ShiftTimesCard } from "./shift-times-editor";
import "./shift-times.css";

export const metadata = { title: "Shift times" };

/** Shift times (Jose, Nov 29, 2026): each location's shifts (start, end, people, days), set once. The week's empty seats,
 * Fill the week and the staffing warning all read these. Stored as the same per-day coverage windows as before. */
export default async function ShiftTimesPage({searchParams}: {searchParams?: Promise<{week?: string; rosterReturn?: string}>} = {}) {
  await requireRoles(MANAGER_ROLES);
  const proof = await requireSessionMutationProof();
  let lang: ShiftTimesLang = "en";
  try { lang = (await readPortalLanguage(proof)).language; } catch { /* English */ }
  const t = shiftTimesCopy[lang];
  const source = await withOperationalCompany(proof, async () => {
    const [locations, windows, staffing] = await Promise.all([listLocations(), listCoverageWindows(), listLocationStaffingSettings()]);
    return { locations, windows, staffing };
  });
  if (source.state === "unavailable") return <OperationalUnavailable lang={lang} title={t.unavailable} reason={source.reason} />;
  const { locations, windows, staffing } = source.data;
  const params = await searchParams ?? {};
  const workspace = await getWorkspace();
  const week = params.week && isValidWeekStart(params.week) ? params.week : weekStartFor(businessDate(new Date(),workspace.timeZone));
  const navigation = scheduleSettingsLinks(week,params.rosterReturn);
  const active = locations.filter(location => location.active !== false);
  const defaults = new Map(staffing.flatMap(setting => setting.minimumStaffPerShift ? [[setting.locationId, setting.minimumStaffPerShift] as const] : []));
  const groups = groupShiftTimes(windows, defaults);
  const labels: Record<string, string> = {};
  for (const list of groups.values()) for (const shift of list) labels[`${shift.startTime}|${shift.endTime}`] = times(formatTimeRange(shift.startTime, shift.endTime), lang);
  for (const value of new Set([...timeChoices(), ...timeChoices(true)])) labels[`opt|${value}`] = times(formatTime(value), lang);
  const first = active.find(location => (groups.get(location.id) ?? []).length);
  return <CorpPage className="c-st c-page--narrow" labelledBy="shift-times-title" lang={lang === "es" ? "es" : undefined}>
    <CorpNav back={{ href: navigation.settings, label: settingsWords[lang].back }} title={t.title} titleId="shift-times-title" phoneOnly />
    <CorpTitle title={t.title} wide />
    <p className="c-rf-help">{settingsWords[lang].timesHelp}</p>
    {active.length ? active.map(location => {
      const shifts = groups.get(location.id) ?? [];
      const copyFrom = !shifts.length && first && first.id !== location.id ? { name: first.name, shifts: groups.get(first.id) ?? [] } : undefined;
      return <ShiftTimesCard key={location.id} locationId={location.id} locationName={location.name} shifts={shifts} copyFrom={copyFrom} lang={lang} labels={labels} />;
    }) : <p className="c-st__empty">{t.noLocations}</p>}
  </CorpPage>;
}
