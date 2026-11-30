import { OperationalUnavailable } from '@/components/company-access/operational-unavailable';
import { ScopedReadFrame } from '@/components/company-access/scoped-read-frame';
import { CorpBody, CorpButtonLink, CorpCard, CorpNav, CorpPage, CorpTitle } from '@/components/corp/corp';
import { readPortalLanguage } from '@/lib/activation/language.server';
import { MANAGER_ROLES, requireRoles } from '@/lib/auth/permissions';
import { requireSessionMutationProof } from '@/lib/auth/session';
import { businessDate } from '@/lib/business-time';
import { scopedObservation } from '@/lib/company-access/observation';
import { readWeeklyShiftPlan } from '@/lib/data/weekly-shift-plan.server';
import { getWorkspace } from '@/lib/data/workspaces';
import { isValidWeekStart, weekStartFor } from '@/lib/date-utils';
import { rosterHref, rosterReturnHref, withRosterReturn } from '@/lib/scheduling/roster-return';
import { weekRange, type ScheduleLang } from '../schedule-copy';
import { weeklyPlanCopy } from './copy';
import { WeekPlanEditor } from './week-plan-editor';
import './week-plan.css';

const language = async (): Promise<ScheduleLang> => {
  try { return (await readPortalLanguage(await requireSessionMutationProof())).language; } catch { return 'en'; }
};

export async function generateMetadata() {
  return { title: weeklyPlanCopy[await language()].title };
}

export default async function ScheduleBuildPage({ searchParams }: {
  searchParams: Promise<{ week?: string; locationId?: string; rosterReturn?: string }>;
}) {
  const session = await requireRoles(MANAGER_ROLES);
  const proof = await requireSessionMutationProof();
  const [lang, workspace, params] = await Promise.all([language(), getWorkspace(), searchParams]);
  const t = weeklyPlanCopy[lang];
  const weekStart = params.week && isValidWeekStart(params.week) ? params.week : weekStartFor(businessDate(new Date(), workspace.timeZone));
  const source = await readWeeklyShiftPlan(proof, weekStart);
  if (source.state === 'unavailable') return <OperationalUnavailable lang={lang} title={t.unavailable} reason={source.reason} />;
  if (params.locationId && !source.data.locations.some(location => location.id === params.locationId)) {
    return <OperationalUnavailable lang={lang} title={t.unavailable} reason="access_denied" />;
  }
  const back = rosterReturnHref(params.rosterReturn) ?? rosterHref(weekStart, params.locationId);

  return <ScopedReadFrame observation={scopedObservation(source)}>
    <CorpPage className="c-page--narrow wp" label={t.title} lang={lang === 'es' ? 'es' : undefined}>
      <CorpNav back={{ href: back, label: t.schedule }} title={t.title} phoneOnly />
      <CorpTitle title={t.title} sub={weekRange(weekStart, lang)} wide />
      <p className="wp__mobile-week">{weekRange(weekStart, lang)}</p>
      {source.data.locations.length ? (
        <WeekPlanEditor weekStart={weekStart} locationId={params.locationId} lang={lang}
          locations={source.data.locations} positions={source.data.positions} backHref={back} />
      ) : (
        <CorpCard footer={session.role === 'OWNER' ? <CorpButtonLink href="/app/settings/locations/new">{t.addLocation}</CorpButtonLink>
          : <CorpButtonLink href={back}>{t.schedule}</CorpButtonLink>}>
          <CorpBody>{session.role === 'OWNER' ? t.noLocations : t.noPermittedLocations}</CorpBody>
        </CorpCard>
      )}
      {session.role === 'OWNER' && source.data.locations.length > 0 && (
        <CorpButtonLink kind="secondary" href={withRosterReturn(`/app/schedule/shift-times?week=${weekStart}`, back)}>{t.recurring}</CorpButtonLink>
      )}
    </CorpPage>
  </ScopedReadFrame>;
}
