import { CalendarMinusIcon } from "@phosphor-icons/react/dist/ssr/CalendarMinus";
import { ArrowsLeftRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowsLeftRight";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/ssr/PencilSimple";
import { CalendarCheckIcon } from "@phosphor-icons/react/dist/ssr/CalendarCheck";
import { firstReleasePathAvailable } from "@/lib/first-release";
import { UsersIcon } from "@phosphor-icons/react/dist/ssr/Users";
import { UserIcon } from "@phosphor-icons/react/dist/ssr/User";
import { CorpCard, CorpNav, CorpPage, CorpRow, CorpRows, CorpSection, CorpTitle } from "@/components/corp/corp";
import type { EnabledModules } from "@/lib/workspace-presentation/modules";
import type { PortalLang } from "@/lib/i18n/portal-lang";
import { ownerHubCopy } from "./owner-hub-copy";
import "./request-hub.css";

/** Navigation only: decisions, authority checks and receipts stay in the owning feature.
 * Closed intake does not hide existing requests or their history (modules.ts). */
export function OwnerRequestHub({ modules, lang }: { modules: EnabledModules; lang: PortalLang }) {
  const t = ownerHubCopy[lang];
  const agreementsHref = "/app/requests/agreements";
  return <CorpPage className="c-page--narrow owner-request-hub" label={t.title} lang={lang}>
    <CorpNav back={{ href: "/app", label: t.home }} title={t.title} titleId="owner-requests-nav" phoneOnly />
    <CorpTitle id="owner-requests-title" title={t.title} wide />
    <CorpSection id="owner-request-review" label={t.review}>
      <CorpCard><CorpRows label={t.review}>
        <li><CorpRow href="/app/requests?tab=pending" title={t.timeOff} detail={modules.timeOff ? t.timeOffDetail : t.timeOffClosed} icon={<CalendarMinusIcon weight="bold" />} chevron /></li>
        <li><CorpRow href="/app/exchange?tab=pending" title={t.shifts} detail={modules.marketplace ? t.shiftsDetail : t.shiftsClosed} icon={<ArrowsLeftRightIcon weight="bold" />} chevron /></li>
        <li><CorpRow href="/app/timecards/corrections" title={t.corrections} detail={t.correctionsDetail} icon={<PencilSimpleIcon weight="bold" />} chevron /></li>
      </CorpRows></CorpCard>
    </CorpSection>
    {/* Owner's own time changes (Dec 8, 2026): the Owner's own time off, saved approved (the iPhone's Requests → Your time off). */}
    {modules.timeOff ? <CorpSection id="owner-request-yours" label={t.yours}>
      <CorpCard><CorpRows label={t.yours}>
        <li><CorpRow href="/app/requests/own-time-off" title={t.yourTimeOff} detail={t.yourTimeOffDetail} icon={<UserIcon weight="bold" />} chevron /></li>
      </CorpRows></CorpCard>
    </CorpSection> : null}
    <CorpSection id="owner-request-history" label={t.history}>
      <CorpCard><CorpRows label={t.history}>
        <li><CorpRow href="/app/requests?tab=approved" title={t.approved} chevron /></li>
        <li><CorpRow href="/app/requests?tab=declined" title={t.declined} chevron /></li>
        <li><CorpRow href="/app/requests?tab=closed&from=requests" title={t.closedTimeOff} chevron /></li>
        <li><CorpRow href="/app/exchange?tab=activity" title={t.shiftHistory} chevron /></li>
      </CorpRows></CorpCard>
    </CorpSection>
    <CorpSection id="owner-request-availability" label={t.availability}>
      <CorpCard><CorpRows label={t.availability}>
        {firstReleasePathAvailable(agreementsHref) ? <li><CorpRow href={agreementsHref} title={t.agreements} detail={t.agreementsDetail} icon={<UsersIcon weight="bold" />} chevron /></li> : null}
        <li><CorpRow href="/app/availability" title={t.weekly} detail={t.weeklyDetail} icon={<CalendarCheckIcon weight="bold" />} chevron /></li>
      </CorpRows></CorpCard>
    </CorpSection>
  </CorpPage>;
}
