'use client';
import {useRef,useState,type ReactNode} from 'react';
import {TIMECARD_HISTORY_PAGE_SIZE,parseTimecardHistoryPage,type TimecardHistory,type TimecardItem} from '@/lib/timecards/read-model';
export function TimecardHistoryPages({item,actorId,lang,children}:{item:TimecardItem;actorId:string;lang:'en'|'es';children:(history:TimecardHistory[])=>ReactNode}) {
  const [page,setPage]=useState({history:item.history,nextBeforeRevision:item.historyPaging?.nextBeforeRevision??null});
  const [before,setBefore]=useState(item.revision+1);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const pending=useRef(false);
  const heading=useRef<HTMLDivElement>(null);
  const t=lang==='es'?{versions:'Versiones de la tarjeta',older:'Ver versiones anteriores',newer:'Ver versiones recientes',loading:'Cargando versiones…',failed:'No se pudieron cargar las versiones. Inténtalo de nuevo.'}:
    {versions:'Timecard versions',older:'View older versions',newer:'View newer versions',loading:'Loading versions…',failed:'Versions couldn’t be loaded. Try again.'};
  async function load(cursor:number) {
    if(pending.current)return;
    pending.current=true;setBusy(true);setFailed(false);
    const request={employeeId:item.card.employeeId,startDate:item.card.startDate,endDate:item.card.endDate,revision:item.revision,beforeRevision:cursor};
    try {
      const response=await fetch('/api/timecards/history',{method:'POST',credentials:'same-origin',cache:'no-store',
        headers:{'content-type':'application/json','x-nevora-timecards':'1','x-nevora-actor':actorId},body:JSON.stringify(request)});
      if(!response.ok)throw Error('History unavailable');
      setPage(parseTimecardHistoryPage(await response.json(),request));setBefore(cursor);
      requestAnimationFrame(()=>heading.current?.focus());
    }catch{setFailed(true);}finally{pending.current=false;setBusy(false);}
  }
  return <><div ref={heading} role="group" aria-label={t.versions} tabIndex={-1}>{children(page.history)}</div>
    {busy&&<p role="status">{t.loading}</p>}{failed&&<p role="alert">{t.failed}</p>}
    {before<item.revision+1&&<button type="button" className="b-btn b-btn--quiet" disabled={busy} onClick={()=>void load(Math.min(item.revision+1,before+TIMECARD_HISTORY_PAGE_SIZE))}>{t.newer}</button>}
    {page.nextBeforeRevision!==null&&<button type="button" className="b-btn b-btn--quiet" disabled={busy} onClick={()=>void load(page.nextBeforeRevision!)}>{t.older}</button>}
  </>;
}
