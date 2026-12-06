import {redirect} from 'next/navigation';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {readOperationalEmployeeProfile} from '@/lib/company-access/operational-read.server';
import {scopedObservation} from '@/lib/company-access/observation';
import {readPageLang} from '@/lib/i18n/page-lang.server';
import {OperationalUnavailable} from '@/components/company-access/operational-unavailable';
import {ScopedReadFrame} from '@/components/company-access/scoped-read-frame';
import {CorpBody,CorpCard,CorpPage} from '@/components/corp/corp';
import {FocusOnArrival} from '@/components/kit/focus-on-arrival';
import {SheetMarker} from '@/components/team/team-forms';
import {EmployeeCoreProfileForm} from '@/components/employee-core-profile-form';
import {employeeTeamCopy} from '@/components/employee-team-copy';
import {saveOwnProfileAction} from '../../employees/actions';
import {isSelfServiceRole} from '@/lib/auth/permissions';
import {readOwnEmployeeContactForEdit} from '@/lib/data/employee-profile.server';
import {profileContactCopy} from '@/components/employee-mobile/profile-contact-copy';
import {EmployeeContactForm} from './employee-contact-form';
import {EmployeePrivateDocument} from '@/components/employee-mobile/private-document';
import {employeeViewAuthority} from '@/lib/employee-view-authority.server';
import {EMPLOYEE_CONTACT_API,EMPLOYEE_CONTACT_PATH} from '@/lib/employee-contact';
import {EmployeeAccountFrame} from '@/components/employee-mobile/profile';
import {EmployeeHeroB} from '@/components/employee-b/account-b';
import {BButtonLink} from '@/components/owner-b/b-kit';
import './employee-contact.css';

export default async function EditOwnProfile({searchParams}: {searchParams?: Promise<{field?: string}>} = {}) {
  const proof = await requireSessionMutationProof();
  if (isSelfServiceRole(proof.employee.role)) {
    const [read,lang,params]=await Promise.all([readOwnEmployeeContactForEdit(proof),readPageLang(),searchParams]);
    const copy=profileContactCopy[lang];
    if (!read) return <OperationalUnavailable title={copy.edit} reason="read_failed" lang={lang} />;
    // Profile's phone and email rows open this page at their field; Back and Cancel return to the row that opened it
    // (#profile-phone, #profile-email, or the Edit row's #profile-contact), which Profile focuses.
    const field=params?.field==='phone'||params?.field==='email'?params.field:undefined;
    const back={href:`/app/profile#profile-${field??'contact'}`,label:copy.profile};
    const authority=employeeViewAuthority(proof,'profile');
    // Employee Profile inspection (Dec 1, 2026): the Direction B sub-page frame Calendar uses (the teal band with the
    // title and "‹ Profile"), here and while access is checked.
    const hero=<EmployeeHeroB title={copy.edit} titleId="b-contact-title" back={back}/>;
    return <EmployeePrivateDocument key={authority} endpoint={EMPLOYEE_CONTACT_API} authority={authority} lang={lang}
      frame={{heading:hero,className:'em-account em-contact-page'}} denied={
      <EmployeeAccountFrame title={copy.edit} back={back} className="em-contact-page">
        {hero}
        <div className="b-keep eb-keep em-contact"><CorpCard><CorpBody>
          <h2 className="em-contact__ended" id="employee-contact-session-ended" tabIndex={-1}>{copy.sessionEnded}</h2>
          <FocusOnArrival targetId="employee-contact-session-ended" />
          <BButtonLink href={`/login?ended=1&returnTo=${encodeURIComponent(EMPLOYEE_CONTACT_PATH)}`}>{copy.signIn}</BButtonLink>
        </CorpBody></CorpCard></div>
      </EmployeeAccountFrame>
    }>
      <EmployeeAccountFrame title={copy.edit} back={back} className="em-contact-page">
        {hero}
        <EmployeeContactForm initial={read.contact} timeZone={read.timeZone} actorId={proof.employee.id} lang={lang} field={field} back={back.href}/>
      </EmployeeAccountFrame>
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
