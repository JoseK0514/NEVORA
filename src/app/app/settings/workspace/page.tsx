import { requireRoles } from "@/lib/auth/permissions";
import { requireSessionMutationProof } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/data/workspaces";
import { readWorkforceSettings } from "@/lib/workforce/settings.server";
import { zoneAbbreviation } from "@/lib/time-zone-label";
import { readPayrollCalculationMode } from "@/lib/payroll/calculation-mode";
import { SIGNUP_COPY } from "@/lib/onboarding/signup-copy";
import { CorpBody, CorpCard } from "@/components/corp/corp";
import { PlanningWeekFields } from "@/components/workforce/planning-week";
import { saveWorkspaceProfileAction } from "../actions";
import { SettingsPageB } from "../settings-b";
import { FieldB, SettingsFormB, SettingsFormPendingB, SettingsPhoneSaveB } from "../settings-b-form";
import { ReturnToNext } from "@/components/team/return-to-next";
import { readPageLang } from "@/lib/i18n/page-lang.server";
import { SETTINGS_COPY } from "../settings-copy";
import { copy } from "./page-copy";

export async function generateMetadata() { return { title: SETTINGS_COPY[await readPageLang()].companyProfile }; }
const FORM = "company-profile-form";

export default async function WorkspacePage() {
  await requireRoles(["OWNER"]);
  const proof = await requireSessionMutationProof();
  const [lang, workspace, calendar] = await Promise.all([
    readPageLang(), getWorkspace(), readWorkforceSettings(proof).then(result => result.calendar).catch(() => null),
  ]);
  const t = SETTINGS_COPY[lang], words = copy[lang];
  const commonZones = Object.entries(SIGNUP_COPY[lang].business.zones);
  const otherZones = [...new Set([workspace.timeZone, ...Intl.supportedValuesOf("timeZone")])]
    .filter(zone => !commonZones.some(([common]) => zone === common)).sort();
  return (
    <SettingsFormPendingB><SettingsPageB title={t.companyProfile} lang={lang === "es" ? "es" : undefined} phoneRight={<SettingsPhoneSaveB form={FORM} />}>
      <SettingsFormB id={FORM} action={saveWorkspaceProfileAction} label={t.companyProfile} successTitle={t.companyProfileSaved} showServerSuccess={false} saveOnChange
        reviewedUpdatedAt={workspace.updatedAt} messages={{ name: { missing: t.enterBusinessName } }}>
        <ReturnToNext />
        <div className="c-card__body c-setb-fields">
          <FieldB label={t.businessName} id="workspace-name" name="name" defaultValue={workspace.name} required maxLength={160} autoComplete="organization" autoCapitalize="words" enterKeyHint="next" />
          <FieldB kind="select" label={t.timeZone} id="workspace-timezone" name="timeZone" defaultValue={workspace.timeZone} required help={readPayrollCalculationMode() === "native_provisional" ? `${words.zoneChangeHelp} ${words.nativePayrollHelp}` : words.zoneChangeHelp}>
            {commonZones.map(([zone, name]) => <option key={zone} value={zone}>{zone === "America/Puerto_Rico" ? "Puerto Rico" : name} · {zoneAbbreviation(zone)}</option>)}
            <optgroup label={words.moreZones}>{otherZones.map(zone => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}</optgroup>
          </FieldB>
        </div>
      </SettingsFormB>
      <CorpCard id="profile-week" ariaLabel={t.weekStarts}>
        <CorpBody>
          {calendar ? <PlanningWeekFields startsOn={calendar.startsOn} revision={calendar.revision} canEdit owner="" lang={lang} />
            : <p className="c-note" role="alert">{words.calendarUnavailable}</p>}
        </CorpBody>
      </CorpCard>
    </SettingsPageB></SettingsFormPendingB>
  );
}
