'use client';

import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {PRIVATE_SESSION_ENDED,PORTAL_SIGNOUT_SIGNAL} from '@/lib/private-snapshot-client';
import {CorpBody,CorpButton,CorpCard,CorpPage} from '../corp/corp';

const interval = 8000;
/** Employee Profile inspection (Dec 1, 2026): one slow or failed access check used to hide the page mid-edit. A shown
 * page now stays through this many failed checks in a row and the next one hides it. A refusal still hides it. */
export const PRIVATE_DOCUMENT_TOLERATED_FAILURES = 2;
type Access = 'checking' | 'ready' | 'unavailable' | 'denied';
type View = {access: Access; opened: boolean; failures: number};

/** A page inside the document holds it open while it must stay on screen: while a save is in flight, and while it
 * shows typed values after the session ended. A failed check or a refused one waits for the release; signing out in
 * this or another tab does not. Returns the release. */
const Hold = createContext<() => () => void>(() => () => {});
export const usePrivateDocumentHold = () => useContext(Hold);

/** What a finished access check does to the page (pure, for tests). */
export function nextPrivateAccess(current: View, outcome: 'ready' | 'failed' | 'denied'): View {
  if (outcome === 'denied') return {access: 'denied', opened: false, failures: 0};
  if (outcome === 'ready') return {access: 'ready', opened: true, failures: 0};
  const failures = current.failures + 1;
  return current.access === 'ready' && failures <= PRIVATE_DOCUMENT_TOLERATED_FAILURES
    ? {...current, failures} : {...current, access: 'unavailable', failures};
}

export function EmployeePrivateDocument({endpoint,authority,lang,denied,frame,children}:{
  endpoint:string; authority:string; lang:'en'|'es'; denied:ReactNode; children:ReactNode;
  /** The page's own band (its Direction B hero) and page class, kept while access is checked, so the frame doesn't
   * jump when the page arrives. Without it the check is a plain card. */
  frame?: {heading: ReactNode; className?: string};
}) {
  const [view,setView]=useState<View>({access:'checking',opened:false,failures:0});
  const retry=useRef<()=>void>(()=>{});
  const holds=useRef(0);
  const deferred=useRef<(()=>void)|null>(null);
  const spanish=lang==='es';

  const hold=useCallback(()=>{
    holds.current+=1;
    let released=false;
    return ()=>{
      if (released) return;
      released=true;
      holds.current-=1;
      const apply=deferred.current;
      if (holds.current===0&&apply) {
        deferred.current=null;
        apply();
      }
    };
  },[]);

  useEffect(()=>{
    let terminal=false;
    let active:AbortController|undefined;
    let timer:ReturnType<typeof setTimeout>|undefined;
    function later(change:()=>void){
      if (holds.current>0) deferred.current=change;
      else change();
    }
    function clear(){
      clearTimeout(timer);
      active?.abort();
      active=undefined;
    }
    function deny(){
      terminal=true;
      deferred.current=null;
      clear();
      setView(previous=>nextPrivateAccess(previous,'denied'));
    }
    /** Signed out here or in another tab: the private page goes at once. */
    function signedOut(){deny();}
    /** The server refused a check or a read: the page goes once nothing holds it. */
    function refused(){
      clear();
      later(deny);
    }
    function pause(){
      if (holds.current>0) return;
      clear();
      if (!terminal) setView(previous=>({...previous,access:'checking'}));
    }
    async function check(){
      if (terminal||active||document.visibilityState==='hidden') return;
      clearTimeout(timer);
      const controller=new AbortController();
      const deadline=setTimeout(()=>controller.abort(),4000);
      active=controller;
      try {
        const response=await fetch(endpoint,{
          method:'HEAD',credentials:'same-origin',cache:'no-store',redirect:'error',
          headers:{'X-Nevora-Employee-View':authority},
          signal:controller.signal,
        });
        if (active!==controller) return;
        if ([401,403,404].includes(response.status)) {refused();return;}
        if (response.status!==204) throw Error('Access check unavailable');
        deferred.current=null;
        setView(previous=>nextPrivateAccess(previous,'ready'));
      } catch {
        if (active===controller) later(()=>setView(previous=>nextPrivateAccess(previous,'failed')));
      } finally {
        clearTimeout(deadline);
        if (active===controller) {
          active=undefined;
          if (!terminal) timer=setTimeout(()=>void check(),interval);
        }
      }
    }
    function resume(){void check();}
    function visibility(){if (document.visibilityState==='hidden') pause();else resume();}
    function storage(event:StorageEvent){if (event.key===PORTAL_SIGNOUT_SIGNAL) signedOut();}
    retry.current=resume;
    document.addEventListener('visibilitychange',visibility);
    for (const event of ['focus','pageshow','online']) window.addEventListener(event,resume);
    for (const event of ['pagehide','offline']) window.addEventListener(event,pause);
    window.addEventListener('nevora:signout',signedOut);
    window.addEventListener(PRIVATE_SESSION_ENDED,refused);
    window.addEventListener('storage',storage);
    resume();
    return ()=>{
      terminal=true;
      deferred.current=null;
      clear();
      document.removeEventListener('visibilitychange',visibility);
      for (const event of ['focus','pageshow','online']) window.removeEventListener(event,resume);
      for (const event of ['pagehide','offline']) window.removeEventListener(event,pause);
      window.removeEventListener('nevora:signout',signedOut);
      window.removeEventListener(PRIVATE_SESSION_ENDED,refused);
      window.removeEventListener('storage',storage);
    };
  },[endpoint,authority]);

  if (view.access==='denied') return denied;
  const status=<CorpCard><CorpBody>
    <p role="status">{view.access==='checking'
      ? spanish?'Verificando el acceso…':'Checking access…'
      : spanish?'No se pudo verificar el acceso.':'Couldn’t verify access.'}</p>
    {view.access==='unavailable'&&<CorpButton kind="secondary" onClick={()=>retry.current()}>
      {spanish?'Volver a intentar':'Try again'}
    </CorpButton>}
  </CorpBody></CorpCard>;
  return <>
    {view.opened&&<div hidden={view.access!=='ready'} inert={view.access!=='ready'} style={view.access==='ready'?{display:'contents'}:undefined}>
      <Hold.Provider value={hold}>{children}</Hold.Provider>
    </div>}
    {view.access!=='ready'&&<CorpPage className={frame?.className?`c-page--narrow ${frame.className}`:'c-page--narrow'} lang={lang}>
      {frame?.heading??null}
      {frame?<div className="b-keep eb-keep">{status}</div>:status}
    </CorpPage>}
  </>;
}
