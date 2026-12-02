'use client';
import NextLink,{useLinkStatus} from 'next/link';
import {useContext,useEffect,useRef,useState,type ComponentProps} from 'react';
import {AppRouterContext} from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type {PrefetchKind} from 'next/dist/client/components/router-reducer/router-reducer-types';
import {useAppNavigation} from './app-navigation';
import type {NavigationAttempt,NavigationCoordinator} from '@/lib/navigation-coordinator';

type Props=Omit<ComponentProps<typeof NextLink>,'legacyBehavior'|'passHref'>&{
 /** Prefetch on intent instead of on sight: "full" loads the whole page ahead of the tap (the tab bar), "auto" its loading
  * shell (the sidebar). */
 intent?:'full'|'auto';
 /** Owner Profile waiting states (Dec 1, 2026): this link shows that its page is on its way (it keeps its pressed look and
  * the shell's progress bar runs until the page arrives), and offline it stays on the page and says why instead of
  * leaving the app for the browser's offline page. Opt-in, so pages adopt it one at a time. */
 waits?:boolean;
};
/** Sent when a waiting link is pressed offline; the shell asks the user to reconnect and open it again. */
export const OFFLINE_LINK_EVENT='nv:offline-link';
function Waiting(){
 const {pending}=useLinkStatus(),mark=useRef<HTMLSpanElement>(null);
 // The link itself reports that it's busy, for screen readers, until its page arrives.
 useEffect(()=>{
  const link=mark.current?.closest('a');
  if(!pending||!link)return;
  link.setAttribute('aria-busy','true');
  return()=>link.removeAttribute('aria-busy');
 },[pending]);
 return pending?<span ref={mark} className="c-nav-pending nv-link-pending" aria-hidden="true"/>:null;
}
/** Offline, a press that would load another page stays here (a hash on this page, or a press something else already
 * handled, such as Back going back in history, is left alone). */
function holdOffline(event:{defaultPrevented:boolean;preventDefault:()=>void;currentTarget:HTMLAnchorElement}){
 if(event.defaultPrevented||typeof navigator==='undefined'||navigator.onLine!==false)return;
 const target=new URL(event.currentTarget.href,window.location.href),here=new URL(window.location.href);
 if(target.origin===here.origin&&target.pathname===here.pathname&&target.search===here.search)return;
 event.preventDefault();
 window.dispatchEvent(new CustomEvent(OFFLINE_LINK_EVENT));
}
type IntentEvents=Pick<Props,'onPointerEnter'|'onFocus'|'onTouchStart'>;
/** Gap closure (Nov 23, 2026, lead): the tab bar and the sidebar are on screen on every page, so links that prefetched on
 * sight fetched every destination again after each access-frame renewal (router.refresh clears the router cache): 36
 * extra page reads a minute on Payroll export at 390. With an intent they prefetch when the pointer enters, on focus, or
 * when a touch starts, which on a phone comes before the tap's click. */
export function intentProps(prefetch:(href:string,options:{kind:PrefetchKind})=>void,href:string,intent:'full'|'auto',events:IntentEvents){
 const warm=()=>prefetch(href,{kind:intent as PrefetchKind});
 return {
  prefetch:false as const,
  onPointerEnter:((event)=>{events.onPointerEnter?.(event);warm();}) satisfies NonNullable<IntentEvents['onPointerEnter']>,
  onFocus:((event)=>{events.onFocus?.(event);warm();}) satisfies NonNullable<IntentEvents['onFocus']>,
  onTouchStart:((event)=>{events.onTouchStart?.(event);warm();}) satisfies NonNullable<IntentEvents['onTouchStart']>,
 };
}
/** A plain Next link that prefetches on intent unless its caller chose `prefetch` explicitly. Phase 2 speed fix (Dec 1,
 * 2026): links in the shared B and corporate kits, Home's shortcuts and the shell's brand and Help links still prefetched
 * on sight, so every access-frame renewal (router.refresh clears the router cache) fetched them again: 9 extra page
 * renders every ~10 s on an idle Owner Home at 1440. Same intent rule as the tab bar and sidebar above. */
export function IntentLink({intent='auto',...rest}:Props){
 const router=useContext(AppRouterContext);
 const props=rest.prefetch!==undefined||typeof rest.href!=='string'?rest:{...rest,...intentProps((href,options)=>router?.prefetch(href,options),rest.href,intent,rest)};
 return <NextLink {...props}/>;
}
function Completion({attempt,coordinator}:{readonly attempt:NavigationAttempt|null;readonly coordinator:NavigationCoordinator}){
 const {pending}=useLinkStatus();
 useEffect(()=>{if(attempt)coordinator.observe(attempt,pending);},[attempt,coordinator,pending]);
 return null;
}
export function NavigationLink({children,onNavigate,onClickCapture,intent,waits,onClick,...rest}:Props){
 // The router useRouter() reads, without its throw: outside the app router (static renders, tests) nothing is prefetched.
 const coordinator=useAppNavigation(),destination=useRef<string|null>(null),router=useContext(AppRouterContext);
 const clicked:Props['onClick']=waits?event=>{onClick?.(event);holdOffline(event);}:onClick;
 const props={...(intent&&typeof rest.href==='string'?{...rest,...intentProps((href,options)=>router?.prefetch(href,options),rest.href,intent,rest)}:rest),onClick:clicked};
 const mark=waits?<Waiting/>:null;
 const [attempt,setAttempt]=useState<NavigationAttempt|null>(null);
 if(!coordinator)return <NextLink {...props} onNavigate={onNavigate} onClickCapture={onClickCapture}>{children}{mark}</NextLink>;
 return <NextLink {...props} onClickCapture={event=>{
  onClickCapture?.(event);destination.current=event.currentTarget.href;
 }} onNavigate={event=>{
  let prevented=false;
  onNavigate?.({...event,preventDefault:()=>{prevented=true;event.preventDefault();}});
  if(prevented||!destination.current)return;
  const target=new URL(destination.current,window.location.href);
  if(target.origin!==window.location.origin)return;
  setAttempt(coordinator.begin(window.location.pathname+window.location.search,target.pathname+target.search,'link'));
 }}>{children}{mark}{attempt&&<Completion attempt={attempt} coordinator={coordinator}/>}</NextLink>;
}
