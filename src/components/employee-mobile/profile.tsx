'use client';

import {firstReleasePathAvailable} from '@/lib/first-release';
import { englishOnlyRelease } from '@/lib/i18n/release-language';
import {useEffect,useState,useSyncExternalStore,type ReactNode} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {CaretLeftIcon} from '@phosphor-icons/react/dist/ssr/CaretLeft';
import {EmployeeAccountView,useEmployeeAccountRead} from '../employee-account-panel';
import {EmployeeProfileB} from '../employee-b/account-b-client';
import {ProfileSignInId} from './profile-view';
import {shown} from '../employee-b/account-host';
import {QuietHeader,QuietNav,QuietPage} from '../quiet/quiet';
import {CorpCard,CorpNav,CorpPage,CorpRow,CorpRows,CorpTitle} from '../corp/corp';
import {LANGUAGE_FOCUS,useProfileLanguageChange} from './use-profile-language-change';
import {markProfileReturn} from '../employee-b/account-b-client';
import {passkeysFlagOn} from '../../lib/passkeys/client';
import type {AuthLang} from '../../lib/auth-copy';
import {useEmployeeMobile} from './use-mobile';
import {usePortalLang} from '@/lib/i18n/portal-lang';
import {EmployeeAccountBack} from './account-back';
import {profileCopy} from './profile-copy';
import {accountCopy} from '../employee-b/account-copy';
import {PASSWORD_CHANGE_PATH} from '../../lib/auth/password-change';
import {passwordChangeCopy} from '../../app/app/profile/password/copy';
import {PortalSignout} from '../portal-signout';
import {useProfileAlertStatus} from './use-profile-alert-status';
import './requests.css';
import './profile.css';
import './account-corp.css';

/** Board E-Profile, "Display": the account language as a segmented control. */
export function EmployeeProfilePreferences({lang}:{lang:AuthLang}){
 const portalLang=usePortalLang(),t=profileCopy[portalLang],both=accountCopy(portalLang).profile.languageBoth;
 const {pick,busy,failed}=useProfileLanguageChange();
 if (englishOnlyRelease()) return null;
 // Employee Profile fixes (Dec 1, 2026): no card label (the card held only this row); the title is in both languages; the
 // hint speaks only while saving or after a failure, from a status region that is always there; busy buttons ignore
 // presses but keep focus; reapplying the visible language keeps the page in place.
 return <CorpCard id="profile-display" ariaLabel={both}>
  <CorpRows>
   <li><div className="c-row c-row--one em-account-pref">
    <span className="c-row__main"><span className="c-row__title c-row__title--b" id="em-profile-language">{both}</span><span className="c-row__detail"><span id="em-profile-language-hint" className={failed?'em-lang-failed':undefined} role="status">{busy?t.languageSaving:failed?t.languageFailed:''}</span></span></span>
    <div className="c-seg em-account-seg" role="group" aria-labelledby="em-profile-language" aria-describedby="em-profile-language-hint" aria-busy={busy||undefined}>
     {([['en','English'],['es','Español']] as const).map(([value,name])=><button key={value} type="button" lang={value} aria-pressed={lang===value} aria-disabled={busy||undefined} onClick={()=>{if(!busy)void pick(value,lang);}}>{name}</button>)}
    </div>
   </div></li>
  </CorpRows>
 </CorpCard>;
}

const subscribeNothing=()=>()=>{};

import {employeeMemos,memoText} from "@/lib/employee-memos/model";

type Props={memos?:boolean;authority:string;lang:AuthLang;policies:boolean;/** A Lead (desktop adds Calendar and alerts). */lead?:boolean;
 /** The signed-in name the shell already shows (review B6, NV-285): Name says it while the profile read is unavailable. */name?:string;
 /** The Employee ID this person signs in with, from the page's session (inspection Nov 14, BR-13). */employeeId?:string};
/** Board E-Profile: Personal info, Display and Security cards under "‹ More · Profile and settings", on every width.
 * Calendar, passkeys and device alerts are their own pages. Help and Privacy live on More. */
export function EmployeeProfilePage({authority,lang,policies,lead,name,employeeId,memos}:Props){
 const router=useRouter(),[ending,setEnding]=useState(false),t=profileCopy[usePortalLang()];
 const passkeys=useSyncExternalStore(subscribeNothing,passkeysFlagOn,passkeysFlagOn);
 useEffect(()=>{const end=()=>setEnding(true);window.addEventListener('nevora:signout',end);return()=>window.removeEventListener('nevora:signout',end);},[]);
 useEffect(()=>{
  // Older links (Schedule's "Add shifts to your calendar") point at Profile's calendar section, now its own page.
  if(location.hash==='#employee-calendar-title'){router.replace('/app/profile/calendar');return;}
  // Back from a page Profile opened (its back link or the browser's Back) focuses the row that opened it; after a
  // language change the page reloads with focus on the language just chosen.
  let target:string|null=null;
  const hash=location.hash.replace(/^#b-/,'#');
  if(/^#profile-(account-deletion|passkeys|phone|email|contact|calendar-link|alerts-link|password|memos|memos-link)$/.test(hash))target=hash.slice(1).replace('profile-contact','profile-phone').replace(/^profile-memos$/,'profile-memos-link');
  let language:string|null=null;
  try{language=sessionStorage.getItem(LANGUAGE_FOCUS);sessionStorage.removeItem(LANGUAGE_FOCUS);}catch{language=null;}
  if(!target&&!language)return;
  // The row on screen: the phone screen's (b-…) or this layout's.
  // Rows that come from the profile read (Phone, Email) appear only once it arrives: keep looking for up to 4s.
  let frame=0,tries=0;
  const attempt=()=>{
   const element=target?shown(document.getElementById(target),document.getElementById('b-'+target)):[...document.querySelectorAll<HTMLButtonElement>(`button[lang="${language}"][aria-pressed]`)].find(button=>button.offsetParent!==null);
   if(element){element.focus();return;}
   if(++tries<240)frame=requestAnimationFrame(attempt);
  };
  frame=requestAnimationFrame(attempt);
  return()=>cancelAnimationFrame(frame);
 },[router]);
 return <CorpPage className="em-account c-page--narrow" labelledBy="profile-title">
  <CorpNav phoneOnly back={{href:'/app/more',label:t.more}} title={t.title} titleId="profile-title"/>
  <CorpTitle wide title={t.title}/>
  <noscript><p className="c-note">{t.noscript}</p></noscript>
  <ProfileBody key={authority} authority={authority} lang={lang} passkeys={passkeys} policies={policies} ending={ending} lead={lead} name={name} employeeId={employeeId} memos={memos}/>
 </CorpPage>;
}

/** One own read for both presentations: the phone screen (Direction B) and the cards tablets and desktop show. Keyed by
 * the authority, as the panel was. */
function ProfileBody({authority,lang,passkeys,policies,ending,lead,name,employeeId,memos}:{memos?:boolean;authority:string;lang:AuthLang;passkeys:boolean;policies:boolean;ending:boolean;lead?:boolean;name?:string;employeeId?:string}){
 const portalLang=usePortalLang();
 const {state,refresh}=useEmployeeAccountRead('profile',authority),t=profileCopy[portalLang],tools=accountCopy(portalLang).profile;
 const alertStatus=useProfileAlertStatus(portalLang);
 return <>
  <EmployeeProfileB state={state} onRetry={refresh} lang={lang} passkeys={passkeys} policies={policies} ending={ending} lead={lead} name={name} employeeId={employeeId} memos={memos} alertStatus={alertStatus}/>
  {ending?<p className="c-note" role="status">{t.signingOut}</p>:<>
   <ProfileSignInId.Provider value={employeeId}><EmployeeAccountView kind="profile" state={state} onRetry={refresh} quiet employeeMobile/></ProfileSignInId.Provider>
   <EmployeeProfilePreferences lang={lang}/>
   <CorpCard id="profile-calendar-alerts" label={firstReleasePathAvailable("/app/profile/device-alerts") ? tools.calendarAlerts : tools.calendar}>
    <CorpRows>
     <li><CorpRow id="profile-calendar-link" href="/app/profile/calendar?from=profile" title={tools.addCalendar} detail={tools.calendarSub} chevron onLinkClick={markProfileReturn}/></li>
     {firstReleasePathAvailable("/app/profile/device-alerts") ? <li><CorpRow id="profile-alerts-link" href="/app/profile/device-alerts?from=profile" title={tools.alerts} detail={alertStatus} chevron onLinkClick={markProfileReturn}/></li> : null}
    </CorpRows>
   </CorpCard>
   {memos?<CorpCard id="profile-memos"><CorpRows><li><CorpRow id="profile-memos-link" href={employeeMemos} title={memoText(lang,"My memos","Mis memorandos")} detail={tools.memosSub} chevron prefetch={false} onLinkClick={markProfileReturn}/></li></CorpRows></CorpCard>:null}
   <CorpCard id="profile-security" label={t.security}>
    <CorpRows>
     <li><CorpRow id="profile-password" href={PASSWORD_CHANGE_PATH} title={passwordChangeCopy[portalLang].title} prefetch={false} chevron onLinkClick={markProfileReturn}/></li>
     {passkeys?<li><CorpRow id="profile-passkeys" href="/app/profile/passkeys" title={t.passkeys} detail={tools.passkeysSub} bold onLinkClick={markProfileReturn}/></li>:null}
    </CorpRows>
   </CorpCard>
   {/* Deleting the account stays separate from routine security actions. */}
   {policies?<CorpCard id="profile-account" label={tools.account}><CorpRows><li><CorpRow id="profile-account-deletion" href="/app/account/delete" title={t.deleteAccount} detail={accountCopy(portalLang).deleteSub} bold danger onLinkClick={markProfileReturn}/></li></CorpRows></CorpCard>:null}
   <PortalSignout><button type="submit" className="c-btn c-btn--secondary c-btn--full">{accountCopy(portalLang).signOut}</button></PortalSignout>
  </>}
 </>;
}

/** A pushed account page (calendar, passkeys, alerts): the phone header and the desktop title, then its cards. */
export function EmployeeAccountFrame({title,back,right,children,className}:{title:string;back:{href:string;label:string};right?:ReactNode;children:ReactNode;className?:string}){
 return <CorpPage className={className?`em-account c-page--narrow ${className}`:'em-account c-page--narrow'} labelledBy="account-page-title">
  <CorpNav phoneOnly back={back} title={title} titleId="account-page-title" right={right}/>
  <CorpTitle wide title={title} actions={right}/>
  <EmployeeAccountBack.Provider value={back}>{children}</EmployeeAccountBack.Provider>
 </CorpPage>;
}

export function EmployeeProfileDocumentFrame({title,sub,back,backLabel,children}:{title:string;sub:string;back:string;backLabel?:string;children:ReactNode}){
 const mobile=useEmployeeMobile(),t=profileCopy[usePortalLang()];
 return <QuietPage className={`q-doc em-profile-document${mobile?' em-requests':''}`}>
  <header className="em-request-heading">{mobile?<><Link className="em-request-back" href={back}><CaretLeftIcon size={18} weight="bold" aria-hidden="true"/>{backLabel??t.profile}</Link><h1>{title}</h1><p>{sub}</p></>:<><QuietNav back={{href:back,label:backLabel??t.profile}}/><QuietHeader title={title} sub={sub}/></>}</header>
  <article className="em-document-body">{children}</article>
 </QuietPage>;
}
