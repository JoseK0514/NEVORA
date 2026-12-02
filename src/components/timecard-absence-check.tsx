'use client';
import {useEffect, useId, useState} from 'react';
import {absenceRequestHref,parseAbsenceCheck,type AbsenceCheck,type AbsenceSelection} from '@/lib/timecards/absence-check';
export type TimecardAbsenceCheckProps=AbsenceSelection&{actorId:string;lang:'en'|'es'};
const copy={en:{older:'This older shift has a can’t-work request that could not be matched safely. Review the employee’s request history and leave this timecard in review.',open:'Check for a can’t-work request',loading:'Checking for a can’t-work request…',none:'No pending can’t-work request matches this shift.',found:'A pending can’t-work request matches this shift. Review the request before closing the timecard.',link:'Review can’t-work request',failed:'The can’t-work check didn’t finish. Try again.',stale:'This shift’s review changed. Refresh the timecard before continuing.',retry:'Try again'},es:{older:'Este turno anterior tiene una solicitud de no puedo trabajar que no se pudo verificar. Revisa el historial de solicitudes de la persona y deja esta tarjeta de tiempo en revisión.',open:'Buscar una solicitud de no puedo trabajar',loading:'Buscando una solicitud de no puedo trabajar…',none:'No hay una solicitud de no puedo trabajar pendiente para este turno.',found:'Hay una solicitud de no puedo trabajar pendiente para este turno. Revisa la solicitud antes de cerrar la tarjeta de tiempo.',link:'Revisar solicitud de no puedo trabajar',failed:'No pudimos verificar la solicitud de no puedo trabajar. Inténtalo de nuevo.',stale:'La revisión de este turno cambió. Actualiza la tarjeta de tiempo antes de continuar.',retry:'Intentar de nuevo'}};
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
 useEffect(() => {
   if (!open) return;
   const controller = new AbortController();
   const {signal} = controller;
   const started = performance.now();
   let timer = setTimeout(() => {
     controller.abort();
     setResult({state: 'unavailable'});
   }, 15000);

   function closeDisclosure() {
     controller.abort();
     clearTimeout(timer);
     setResult(null);
     setOpen(false);
   }
   function onVisibilityChange() {
     if (document.visibilityState === 'hidden') closeDisclosure();
   }
   const retirementEvents = ['pagehide', 'blur', 'offline', 'storage'] as const;
   for (const event of retirementEvents) window.addEventListener(event, closeDisclosure);
   document.addEventListener('visibilitychange', onVisibilityChange);

   async function check() {
     try {
       const params = new URLSearchParams({employeeId, startDate, endDate, assignmentId, locationId});
       const response = await fetch('/api/timecards/absence-check?' + params, {
         credentials: 'same-origin', cache: 'no-store', signal,
         headers: {'x-nevora-timecards': '1', 'x-nevora-actor': actorId},
       });
       if (!response.ok) throw Error('Callout lookup failed');
       const value = parseAbsenceCheck(await response.json());
       if (signal.aborted) return;
       clearTimeout(timer);
       if (value.state === 'ready') {
         const remaining = value.validForMs - (performance.now() - started);
         if (remaining <= 0) throw Error('Callout lookup expired');
         timer = setTimeout(closeDisclosure, remaining);
       }
       setResult(value);
     } catch {
       if (signal.aborted) return;
       clearTimeout(timer);
       setResult({state: 'unavailable'});
     }
   }
   void check();
   return () => {
     controller.abort();
     clearTimeout(timer);
     for (const event of retirementEvents) window.removeEventListener(event, closeDisclosure);
     document.removeEventListener('visibilitychange', onVisibilityChange);
   };
 }, [open, attempt, actorId, employeeId, startDate, endDate, assignmentId, locationId]);

 return <div className="timecard-absence-check">
  <button type="button" className="b-btn b-btn--ghost" aria-expanded={open} aria-controls={id} onClick={()=>{setResult(null);setOpen(!open);}}>{t.open}</button>
  {open?<div id={id}>
   <p role="status">{!result?t.loading:result.state==='older'?t.older:result.state==='stale'?t.stale:result.state==='unavailable'?t.failed:result.requestId?t.found:t.none}</p>
   {result?.state==='ready'&&result.requestId?<a className="b-btn b-btn--ghost" href={absenceRequestHref(result.requestId)}>{t.link}</a>:null}
   {result?.state==='unavailable'?<button type="button" className="b-btn b-btn--ghost" onClick={()=>{setResult(null);setAttempt(n=>n+1);}}>{t.retry}</button>:null}
  </div>:<span id={id} hidden/>}
 </div>;
}
