'use client';

import {useEffect,useLayoutEffect,useRef,useState,useTransition,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {usePortalLang} from '@/lib/i18n/portal-lang';

/** Preserve the roster's direct-child layout and hold its stale controls during a week change. */
export function ScheduleWeekNavigation({children}:{children:ReactNode}) {
 const router=useRouter(),lang=usePortalLang();
 const [,startTransition]=useTransition();
 const [pending,setPending]=useState(false);
 const marker=useRef<HTMLSpanElement>(null),focus=useRef<string|null>(null),destination=useRef<string|null>(null);
 useEffect(()=>{
  const page=marker.current?.closest('main');
  if(!page)return;
  const navigate=(event:Event)=>{
   const click=event as MouseEvent;
   const link=(event.target as Element).closest<HTMLAnchorElement>('a[data-week-navigation]');
   if(!link||click.button!==0||click.metaKey||click.ctrlKey||click.altKey||click.shiftKey||event.defaultPrevented)return;
   event.preventDefault();event.stopPropagation();
   focus.current=link.dataset.weekNavigation??null;destination.current=new URL(link.href).searchParams.get('week');
   setPending(true);
   startTransition(()=>router.push(link.href,{scroll:false}));
  };
  page.addEventListener('click',navigate,true);
  return()=>page.removeEventListener('click',navigate,true);
 },[router]);
 useLayoutEffect(()=>{
  const page=marker.current?.closest('main');
  if(pending){
   const heldSurfaces=new Map<HTMLElement,{inert:boolean;busy:string|null}>();
   const hold=()=>{
    const roster=page?.querySelector<HTMLElement>('.cm-roster');
    if(roster?.dataset.rosterWeek===destination.current&&roster.closest('.c-page')?.getClientRects().length){setPending(false);return;}
    // The route header can also open actions scoped to the old week.
    for(const surface of page?.querySelectorAll<HTMLElement>('.c-page.c-sched, .b-screen, .cm-roster')??[]){
     if(heldSurfaces.has(surface))continue;
     heldSurfaces.set(surface,{inert:surface.inert,busy:surface.getAttribute('aria-busy')});
     surface.inert=true;
     surface.setAttribute('aria-busy','true');
    }
   };
   hold();
   const observer=new MutationObserver(hold);
   if(page)observer.observe(page,{childList:true,subtree:true,attributes:true,attributeFilter:['data-roster-week','style']});
   return()=>{
    observer.disconnect();
    for(const [surface,previous] of heldSurfaces){
     surface.inert=previous.inert;
     if(previous.busy===null)surface.removeAttribute('aria-busy');
     else surface.setAttribute('aria-busy',previous.busy);
    }
   };
  }
  if(!focus.current)return;
  if(!page)return;
  const restore=()=>{
   if(page.querySelector<HTMLElement>('.cm-roster')?.dataset.rosterWeek!==destination.current)return false;
   const target=[...page.querySelectorAll<HTMLElement>('[data-week-navigation]')].find(link=>link.dataset.weekNavigation===focus.current&&link.getClientRects().length>0&&!link.closest('[inert]'));
   const fallback=[...page.querySelectorAll<HTMLElement>('.b-week__date, .c-sched-week__label')].find(label=>label.getClientRects().length>0&&!label.closest('[inert]'));
   if(!target&&!fallback)return false;
   if(target)target.focus({preventScroll:true});
   else if(fallback){fallback.tabIndex=-1;fallback.focus({preventScroll:true});}
   return true;
  };
  restore();
  // The access frame may still be renewing after the router commits. Hand focus over only when its fresh grid appears.
  const observer=new MutationObserver(()=>{restore();});
  observer.observe(page,{childList:true,subtree:true,attributes:true,attributeFilter:['inert','style']});
  const stop=()=>{focus.current=null;observer.disconnect();};
  page.addEventListener('pointerdown',stop,{once:true});page.addEventListener('keydown',stop,{once:true});
  return()=>{observer.disconnect();page.removeEventListener('pointerdown',stop);page.removeEventListener('keydown',stop);};
 },[pending]);
 return <>{children}<span hidden ref={marker}/><p role="status" className={pending?'b-sr c-nav-pending':'b-sr'} data-week-navigation-status="">{pending?(lang==='es'?'Cargando semana…':'Loading week…'):''}</p></>;
}
