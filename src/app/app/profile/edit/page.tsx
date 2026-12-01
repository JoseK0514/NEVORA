import {redirect} from 'next/navigation';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {readOperationalEmployeeProfile} from '@/lib/company-access/operational-read.server';
import {scopedObservation} from '@/lib/company-access/observation';
import {readPageLang} from '@/lib/i18n/page-lang.server';
import {OperationalUnavailable} from '@/components/company-access/operational-unavailable';
import {ScopedReadFrame} from '@/components/company-access/scoped-read-frame';
import {CorpPage} from '@/components/corp/corp';
import {FocusOnArrival} from '@/components/kit/focus-on-arrival';
import {SheetMarker} from '@/components/team/team-forms';
import {EmployeeCoreProfileForm} from '@/components/employee-core-profile-form';
import {employeeTeamCopy} from '@/components/employee-team-copy';
import {saveOwnProfileAction} from '../../employees/actions';

export default async function EditOwnProfile({searchParams}: {searchParams?: Promise<{field?: string}>} = {}) {
  const proof = await requireSessionMutationProof();
  if (proof.employee.role !== 'OWNER') redirect('/app/profile');
  const [source, lang] = await Promise.all([readOperationalEmployeeProfile(proof, proof.employee.id), readPageLang()]);
  if (source.state !== 'ready') return <OperationalUnavailable title={employeeTeamCopy(lang).editProfile} reason={source.reason} lang={lang} />;
  const field = (await searchParams)?.field;
  // Owner Profile inspection (Dec 1, 2026): Cancel, Done and Open profile return to the row that opened this page, and
  // Profile focuses it (its #hash), so a keyboard or screen-reader user carries on where they left off.
  const returnHref = `/app/profile#${field === "email" || field === "phone" ? `profile-${field}` : "profile-edit"}`;
  return <ScopedReadFrame observation={scopedObservation(source)}>
    <CorpPage className="c-sheetpage c-editemp" labelledBy="person-edit-title">
      <SheetMarker />
      <EmployeeCoreProfileForm personal employee={source.data.profile} locations={[]} actorId={proof.employee.id}
        actorRole={proof.employee.role} action={saveOwnProfileAction} cancelHref={returnHref} />
      {field === "email" || field === "phone" ? <FocusOnArrival targetId={`edit-${field}`} /> : null}
    </CorpPage>
  </ScopedReadFrame>;
}
