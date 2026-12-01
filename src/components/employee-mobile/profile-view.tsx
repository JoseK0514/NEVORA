'use client';

import Link from 'next/link';
import {createContext,useContext} from 'react';
import type {PrivatePanelState} from '../../lib/private-snapshot-client';
import type {EmployeeViewSnapshot} from '../../lib/employee-view';
import {timeZoneLabel} from '../../lib/time-zone-label';
import {EMPLOYEE_CONTACT_PATH} from '../../lib/employee-contact';
import {CorpButton,CorpCard,CorpRow,CorpRows} from '../corp/corp';
import {usePortalLang} from '@/lib/i18n/portal-lang';
import {accountCopy} from '../employee-b/account-copy';
import {profileViewCopy} from './profile-view-copy';
import {markProfileReturn} from '../employee-b/account-b-client';

/** The Employee ID a person signs in with, from the page's session (inspection Nov 14, BR-13). The profile read doesn't
 * carry it, so the page hands it down beside the read; like the rows from the read, it is hidden while the view is paused. */
export const ProfileSignInId=createContext<string|undefined>(undefined);

/** Board E-Profile, "Personal info": the existing finite own read as rows. No proof props or separate cache.
 * The details refresh on focus and reconnect; a quiet Try again shows only when the read failed. */
export function EmployeeMobileProfileView({state,onRetry}:{state:PrivatePanelState<EmployeeViewSnapshot>;onRetry:()=>void}){
 const ready=!state.paused&&state.snapshot?.state==='ready'&&state.snapshot.kind==='profile'?state.snapshot:null;
 const denied=state.snapshot?.state==='unavailable'&&state.snapshot.reason==='access_denied';
 const phase=state.paused?'paused':ready?'ready':denied?'denied':state.refreshing?'loading':'unavailable';
 const signInId=useContext(ProfileSignInId),lang=usePortalLang(),t=profileViewCopy[lang],contact=accountCopy(lang).profile,note=accountCopy(lang).personalNote;
 // A value that can't be shown is said in words ("–" reads as nothing, or "en dash", to a screen reader).
 const value=(text:string|undefined)=>text??contact.unavailable;
 return <div className="em-account-personal" data-private-view="profile" data-profile-state={phase}>
  <CorpCard id="profile-personal" label={t.personalInfo}>
   <CorpRows label={t.workProfile}>
    <li><CorpRow title={t.name} bold one value={value(ready?.profile.name)} valueTone="soft"/></li>
    <li><CorpRow title={t.employeeId} bold detail={t.signInWithId} value={value(state.paused?undefined:signInId)} valueTone="soft"/></li>
    {/* Both contact rows always show (an empty one says so), and each opens the edit page at its own field. */}
    {ready ? <li><CorpRow id="profile-phone" title={contact.contactPhone} bold one value={ready.profile.phone||contact.notAdded} valueTone="soft" href={`${EMPLOYEE_CONTACT_PATH}?field=phone`} prefetch={false} chevron onLinkClick={markProfileReturn}/></li> : null}
    {ready ? <li><CorpRow id="profile-email" title={contact.contactEmail} bold one value={ready.profile.email||contact.notAdded} valueTone="soft" href={`${EMPLOYEE_CONTACT_PATH}?field=email`} prefetch={false} chevron onLinkClick={markProfileReturn}/></li> : null}
    <li><CorpRow title={t.locations} bold one value={ready ? ready.profile.locations.join(' · ') || contact.noLocations : value(undefined)} valueTone="soft"/></li>
    <li><CorpRow title={t.timeZone} bold one value={value(ready?timeZoneLabel(ready.profile.timeZone).replace(/ time$/,''):undefined)} valueTone="soft"/></li>
   </CorpRows>
   {ready?<p className="c-note em-account-personal-note">{note}</p>:null}
   {ready?null:<div className="c-card__body c-card__body--tight em-account-personal-status">
    <p className="c-note" role="status">{state.paused?t.paused:denied?t.denied:state.refreshing?t.checking:t.failed}</p>
    {denied?<Link className="c-link" href="/login">{t.signIn}</Link>:phase==='unavailable'?<CorpButton kind="secondary" size="sm" onClick={onRetry}>{t.tryAgain}</CorpButton>:null}
   </div>}
  </CorpCard>
 </div>;
}
