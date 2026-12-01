'use client';

import {useEffect,useRef,useState,type ReactNode} from 'react';
import {PRIVATE_SESSION_ENDED,PORTAL_SIGNOUT_SIGNAL} from '@/lib/private-snapshot-client';
import {CorpBody,CorpButton,CorpCard,CorpPage} from '../corp/corp';

const interval = 8000;
type Access = 'checking' | 'ready' | 'unavailable' | 'denied';

export function EmployeePrivateDocument({endpoint,authority,lang,denied,children}:{
  endpoint:string; authority:string; lang:'en'|'es'; denied:ReactNode; children:ReactNode;
}) {
  const [view,setView]=useState<{access:Access;opened:boolean}>({access:'checking',opened:false});
  const retry=useRef<()=>void>(()=>{});
  const spanish=lang==='es';

  useEffect(()=>{
    let terminal=false;
    let active:AbortController|undefined;
    let timer:ReturnType<typeof setTimeout>|undefined;
    function clear(){
      clearTimeout(timer);
      active?.abort();
      active=undefined;
    }
    function end(){
      terminal=true;
      clear();
      setView({access:'denied',opened:false});
    }
    function pause(){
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
        if ([401,403,404].includes(response.status)) {end();return;}
        if (response.status!==204) throw Error('Access check unavailable');
        setView({access:'ready',opened:true});
      } catch {
        if (active===controller) setView(previous=>({...previous,access:'unavailable'}));
      } finally {
        clearTimeout(deadline);
        if (active===controller) {
          active=undefined;
          timer=setTimeout(()=>void check(),interval);
        }
      }
    }
    function resume(){void check();}
    function visibility(){if (document.visibilityState==='hidden') pause();else resume();}
    function storage(event:StorageEvent){if (event.key===PORTAL_SIGNOUT_SIGNAL) end();}
    retry.current=resume;
    document.addEventListener('visibilitychange',visibility);
    for (const event of ['focus','pageshow','online']) window.addEventListener(event,resume);
    for (const event of ['pagehide','offline']) window.addEventListener(event,pause);
    for (const event of ['nevora:signout',PRIVATE_SESSION_ENDED]) window.addEventListener(event,end);
    window.addEventListener('storage',storage);
    resume();
    return ()=>{
      terminal=true;
      clear();
      document.removeEventListener('visibilitychange',visibility);
      for (const event of ['focus','pageshow','online']) window.removeEventListener(event,resume);
      for (const event of ['pagehide','offline']) window.removeEventListener(event,pause);
      for (const event of ['nevora:signout',PRIVATE_SESSION_ENDED]) window.removeEventListener(event,end);
      window.removeEventListener('storage',storage);
    };
  },[endpoint,authority]);

  if (view.access==='denied') return denied;
  return <>
    {view.opened&&<div hidden={view.access!=='ready'} inert={view.access!=='ready'} style={view.access==='ready'?{display:'contents'}:undefined}>{children}</div>}
    {view.access!=='ready'&&<CorpPage className="c-page--narrow" lang={lang}>
      <CorpCard><CorpBody>
        <p role="status">{view.access==='checking'
          ? spanish?'Verificando el acceso…':'Checking access…'
          : spanish?'No se pudo verificar el acceso.':'Couldn’t verify access.'}</p>
        {view.access==='unavailable'&&<CorpButton kind="secondary" onClick={()=>retry.current()}>
          {spanish?'Volver a intentar':'Try again'}
        </CorpButton>}
      </CorpBody></CorpCard>
    </CorpPage>}
  </>;
}
