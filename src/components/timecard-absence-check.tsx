'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {absenceRequestHref,parseAbsenceCheck,type AbsenceCheck,type AbsenceSelection} from '@/lib/timecards/absence-check';
export type TimecardAbsenceCheckProps=AbsenceSelection&{actorId:string;lang:'en'|'es'};
const copy={en:{older:'This older shift has a callout that could not be matched safely. Review the employee’s request history and leave this timecard in review.',open:'Didn’t work this shift?',loading:'Checking for a callout…',none:'No pending callout matches this shift. Leave this timecard in review.',found:'A pending callout matches this shift. Review the request before closing the timecard.',link:'Review callout',failed:'The callout check didn’t finish. Try again.',stale:'This shift’s review changed. Refresh the timecard before continuing.',retry:'Try again'},es:{older:'Este turno anterior tiene un aviso de ausencia que no se pudo verificar. Revisa el historial de solicitudes de la persona y deja esta tarjeta de tiempo en revisión.',open:'¿No trabajó este turno?',loading:'Buscando un aviso de ausencia…',none:'No hay un aviso de ausencia pendiente para este turno. Deja esta tarjeta de tiempo en revisión.',found:'Hay un aviso de ausencia pendiente para este turno. Revisa la solicitud antes de cerrar la tarjeta de tiempo.',link:'Revisar aviso de ausencia',failed:'No se pudo verificar el aviso de ausencia. Intenta de nuevo.',stale:'La revisión de este turno cambió. Actualiza la tarjeta de tiempo antes de continuar.',retry:'Intentar de nuevo'}};
/** Read-only disclosure. Closing, retirement and selection changes discard private results. */
export function TimecardAbsenceCheck(props:TimecardAbsenceCheckProps){
 const {actorId,employeeId,startDate,endDate,assignmentId,locationId}=props;
 const selectionKey=JSON.stringify([actorId,employeeId,startDate,endDate,assignmentId,locationId]);
 // Keyed inner boundary synchronously removes an old assignment's private link.
 return <AbsenceDisclosure key={selectionKey} {...props}/>;
}
function AbsenceDisclosure({actorId,lang,employeeId,startDate,endDate,assignmentId,locationId}:TimecardAbsenceCheckProps){
 const t=copy[lang],id=useId();
 const [open,setOpen]=useState(false),[attempt,setAttempt]=useState(0),[result,setResult]=useState<AbsenceCheck|null>(null);
 const generation=useRef(0);
 useEffect(()=>{
  if(!open)return;
  const mine=++generation.current,abort=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  const current=()=>generation.current===mine&&!abort.signal.aborted;
  const retire=()=>{++generation.current;abort.abort();if(timer)clearTimeout(timer);setResult(null);setOpen(false);};
  const hidden=()=>{if(document.visibilityState==='hidden')retire();};
  window.addEventListener('pagehide',retire);window.addEventListener('blur',retire);window.addEventListener('offline',retire);window.addEventListener('storage',retire);document.addEventListener('visibilitychange',hidden);
  setResult(null);
  const started=performance.now();
  timer=setTimeout(()=>{if(current()){abort.abort();setResult({state:'unavailable'});}},15000);
  void(async()=>{
   try{
    const response=await fetch(`/api/timecards/absence-check?${new URLSearchParams({employeeId,startDate,endDate,assignmentId,locationId})}`,{credentials:'same-origin',cache:'no-store',headers:{'x-nevora-timecards':'1','x-nevora-actor':actorId},signal:abort.signal});
    const body=await response.json();if(!current())return;
    const value=parseAbsenceCheck(body);if(!response.ok||value.state==='unavailable')throw Error('Unavailable');
    if(timer)clearTimeout(timer);
    if(value.state==='ready'){
     const remaining=value.validForMs-(performance.now()-started);if(remaining<=0)throw Error('Expired');
     timer=setTimeout(()=>{if(current()){setResult(null);setOpen(false);}},remaining);
    }
    setResult(value);
   }catch{if(current()){if(timer)clearTimeout(timer);setResult({state:'unavailable'});}}
  })();
  return()=>{++generation.current;abort.abort();if(timer)clearTimeout(timer);window.removeEventListener('pagehide',retire);window.removeEventListener('blur',retire);window.removeEventListener('offline',retire);window.removeEventListener('storage',retire);document.removeEventListener('visibilitychange',hidden);};
 },[open,attempt,actorId,employeeId,startDate,endDate,assignmentId,locationId]);
 return <div className="timecard-absence-check">
  <button type="button" className="b-btn b-btn--ghost" aria-expanded={open} aria-controls={id} onClick={()=>{setResult(null);setOpen(!open);}}>{t.open}</button>
  {open?<div id={id}>
   <p role="status">{!result?t.loading:result.state==='older'?t.older:result.state==='stale'?t.stale:result.state==='unavailable'?t.failed:result.requestId?t.found:t.none}</p>
   {result?.state==='ready'&&result.requestId?<a className="b-btn b-btn--ghost" href={absenceRequestHref(result.requestId)}>{t.link}</a>:null}
   {result?.state==='unavailable'?<button type="button" className="b-btn b-btn--ghost" onClick={()=>setAttempt(n=>n+1)}>{t.retry}</button>:null}
  </div>:null}
 </div>;
}
