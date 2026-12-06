import {CorpButtonLink, CorpCard, CorpEmpty, CorpNav, CorpPage, CorpPill, CorpRow, CorpRows, CorpTitle} from '@/components/corp/corp';
import {OperationalUnavailable} from '@/components/company-access/operational-unavailable';
import {ScopedReadFrame} from '@/components/company-access/scoped-read-frame';
import {requireRoles} from '@/lib/auth/permissions';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {scopedObservation} from '@/lib/company-access/observation';
import {readPageLang} from '@/lib/i18n/page-lang.server';
import {readRecordedNoShows} from '@/lib/timecards/recorded-no-shows.server';
import {attendanceHistoryCopy} from './copy';

export async function generateMetadata() {
  return {title: attendanceHistoryCopy[await readPageLang()].title};
}

export default async function EmployeeAttendancePage({params, searchParams}: {
  params: Promise<{employeeId: string}>;
  searchParams: Promise<{before?: string | string[]}>;
}) {
  await requireRoles(['OWNER']);
  const [{employeeId}, {before}, proof, lang] = await Promise.all([
    params, searchParams, requireSessionMutationProof(), readPageLang(),
  ]);
  const t = attendanceHistoryCopy[lang];
  const profileHref = '/app/employees/'+encodeURIComponent(employeeId);
  const historyHref = profileHref+'/attendance';
  const source = await readRecordedNoShows(proof, employeeId, typeof before === 'string' ? before : undefined);
  if (source.state === 'unavailable' || !source.data) {
    return <OperationalUnavailable title={t.unavailable} lang={lang}
      reason={source.state === 'unavailable' ? source.reason : 'access_denied'} />;
  }
  const {name, records, next, hasNewer} = source.data;
  const dateFormat = new Intl.DateTimeFormat(lang === 'es' ? 'es-PR' : 'en-US', {
    dateStyle: 'long', timeZone: 'UTC',
  });
  return <ScopedReadFrame observation={scopedObservation(source)}>
    <CorpPage className="c-page--narrow" labelledBy="attendance-title">
      <CorpNav back={{href: profileHref, label: t.profile}} />
      <CorpTitle id="attendance-title" title={t.title} sub={name} focusTarget />
      <CorpCard ariaLabel={t.title} footer={next || hasNewer ? <>
        {hasNewer ? <CorpButtonLink href={historyHref} kind="secondary">{t.latest}</CorpButtonLink> : null}
        {next ? <CorpButtonLink href={historyHref+'?before='+encodeURIComponent(next)} kind="secondary">{t.older}</CorpButtonLink> : null}
      </> : undefined}>
        {records.length ? <CorpRows label={t.intro}>
          {records.map(({sequence, date, location, punchNeedsReview}) =>
            <li key={sequence}><CorpRow title={dateFormat.format(new Date(date+'T12:00:00Z'))}
              detail={location} value={punchNeedsReview ? <CorpPill tone="neutral">{t.review}</CorpPill> : undefined} /></li>)}
        </CorpRows> : <CorpEmpty title={hasNewer ? t.pageEmpty : t.empty} body={t.intro} />}
      </CorpCard>
    </CorpPage>
  </ScopedReadFrame>;
}
