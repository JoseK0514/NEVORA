import {redirect} from 'next/navigation';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {readOperationalEmployeeProfile} from '@/lib/company-access/operational-read.server';
import {scopedObservation} from '@/lib/company-access/observation';
import {readPageLang} from '@/lib/i18n/page-lang.server';
import {OperationalUnavailable} from '@/components/company-access/operational-unavailable';
import {ScopedReadFrame} from '@/components/company-access/scoped-read-frame';
import {CorpBody,CorpButtonLink,CorpCard,CorpPage,CorpTitle} from '@/components/corp/corp';
import {FocusOnArrival} from '@/components/kit/focus-on-arrival';
import {SheetMarker} from '@/components/team/team-forms';
import {EmployeeCoreProfileForm} from '@/components/employee-core-profile-form';
import {employeeTeamCopy} from '@/components/employee-team-copy';
import {saveOwnProfileAction} from '../../employees/actions';
import {isSelfServiceRole} from '@/lib/auth/permissions';
import {readOwnEmployeeContact} from '@/lib/data/employee-profile.server';
import {profileContactCopy} from '@/components/employee-mobile/profile-contact-copy';
import {EmployeeContactForm} from './employee-contact-form';
import {EmployeePrivateDocument} from '@/components/employee-mobile/private-document';
import {employeeViewAuthority} from '@/lib/employee-view-authority.server';
import {EMPLOYEE_CONTACT_API} from '@/lib/employee-contact';
import './employee-contact.css';

export default async function EditOwnProfile({searchParams}: {searchParams?: Promise<{field?: string}>} = {}) {
  const proof = await requireSessionMutationProof();
  if (isSelfServiceRole(proof.employee.role)) {
    const [initial,lang]=await Promise.all([readOwnEmployeeContact(proof),readPageLang()]);
    if (!initial) return <OperationalUnavailable title={profileContactCopy[lang].edit}
      reason="read_failed" lang={lang} />;
    const authority=employeeViewAuthority(proof,'profile');
    const copy=profileContactCopy[lang];
    return <EmployeePrivateDocument key={authority} endpoint={EMPLOYEE_CONTACT_API} authority={authority} lang={lang} denied={
      <CorpPage className="c-page--narrow" lang={lang}>
        <CorpTitle title={copy.sessionEnded}/>
        <CorpCard><CorpBody><CorpButtonLink href="/login">{copy.signIn}</CorpButtonLink></CorpBody></CorpCard>
      </CorpPage>
    }>
      <EmployeeContactForm initial={initial} actorId={proof.employee.id} lang={lang}/>
    </EmployeePrivateDocument>;
  }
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
