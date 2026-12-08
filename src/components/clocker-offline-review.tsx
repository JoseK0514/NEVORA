'use client';
import {visibleWindowBlur} from '@/lib/offline-hold';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {addDays,weekStartFor} from '@/lib/date-utils';
import {BAvatar,BCard,BList,BRow,BState} from './owner-b/b-kit';
import {clockerOwnerCopy,clockerOwnerWhen,type ClockerOwnerLang} from './clocker-owner-copy';

/** Offline punches to check (Dec 8, 2026; Codex contract "Clocker during outages", GET /api/owner/clocker-recovery/offline).
 * A tablet saved these during an outage and NEVORA held them instead of adding them to hours, so each row says who, what,
 * when the tablet saved it, when it reached NEVORA and why it was held, with one quiet way to fix that person's week.
 * Read only: nothing here changes hours. Like the help requests above it, the list clears when the window is left and is
 * read again on return. */
export type OfflineReviewItem={commandId:string;employeeId:string;employeeName:string;locationId:string;locationName:string;deviceName:string;
 action:string;tabletRecordedAt:string;receivedAt:string;reason:string};
type Read={state:'ready';items:OfflineReviewItem[];more:boolean}|{state:'offline'|'failed'|'denied'};

/** The server sends Postgres text ("2026-12-08 13:36:00.123+00"); Safari parses only ISO, so the space and short offset are
 * normalised before any date is read. */
export function offlineInstant(value:string):string{
 const iso=value.trim().replace(' ','T').replace(/([+-]\d\d)$/,'$1:00');
 return Number.isFinite(Date.parse(iso))?new Date(iso).toISOString():value;
}
/** The fix opens that person's correction form on the week the tablet saved the punch, in the workplace's time zone. */
export function offlineFixHref(item:OfflineReviewItem,timeZone:string):string{
 const at=new Date(offlineInstant(item.tabletRecordedAt));
 if(!Number.isFinite(at.getTime()))return '/app/timecards';
 const day=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(at);
 const start=weekStartFor(day);
 return `/app/timecards/corrections/new/${encodeURIComponent(item.employeeId)}?start=${start}&end=${addDays(start,6)}`;
}
export function parseOfflineReview(value:unknown):Read{
 const v=value as {state?:unknown;items?:unknown;more?:unknown};
 if(v?.state!=='ready'||!Array.isArray(v.items)||v.items.length>100)throw Error('Invalid offline review');
 for(const item of v.items as Record<string,unknown>[])for(const key of ['commandId','employeeId','employeeName','locationName','deviceName','action','tabletRecordedAt','receivedAt','reason'])
  if(typeof item?.[key]!=='string')throw Error('Invalid offline review');
 return {state:'ready',items:v.items as OfflineReviewItem[],more:v.more===true};
}

export function ClockerOfflineReview({timeZone,lang='en',initial}:{timeZone:string;lang?:ClockerOwnerLang;
 /** Tests only: the first read (the screen otherwise loads on mount). */
 initial?:Read}){
 const t=clockerOwnerCopy[lang];
 const actions:Record<string,string>={CLOCK_IN:t.actionClockIn,CLOCK_OUT:t.actionClockOut,START_BREAK:t.actionStartBreak,END_BREAK:t.actionEndBreak};
 const [read,setRead]=useState<Read|null>(initial??null),[loading,setLoading]=useState(!initial);
 const sequence=useRef(0);
 // Drops any read still on its way (leaving the window, or the card going away), so a late answer never reappears.
 const forget=useCallback(()=>{sequence.current++;},[]);
 const load=useCallback(async()=>{
  const generation=++sequence.current;setLoading(true);
  let next:Read;
  if(!navigator.onLine)next={state:'offline'};
  else try{
   const response=await fetch('/api/owner/clocker-recovery/offline',{credentials:'same-origin',cache:'no-store',headers:{'x-nevora-clocker-recovery':'1'}});
   next=response.status===401||response.status===403?{state:'denied'}:response.ok?parseOfflineReview(await response.json()):{state:'failed'};
  }catch{next={state:navigator.onLine?'failed':'offline'};}
  if(generation===sequence.current){setRead(next);setLoading(false);}
 },[]);
 useEffect(()=>{
  if(initial)return;
  const active=()=>{if(document.visibilityState==='visible')void load();};
  const pause=(event?:Event)=>{if(visibleWindowBlur(event))return;forget();setRead(null);setLoading(true);};
  for(const name of ['pageshow','online'])window.addEventListener(name,active);for(const name of ['blur','pagehide','offline'])window.addEventListener(name,pause);
  document.addEventListener('visibilitychange',active);active();
  return()=>{forget();for(const name of ['pageshow','online'])window.removeEventListener(name,active);for(const name of ['blur','pagehide','offline'])window.removeEventListener(name,pause);document.removeEventListener('visibilitychange',active);};
 },[initial,load,forget]);

 const ready=read?.state==='ready'?read:null;
 const row=(item:OfflineReviewItem)=>{
  const action=actions[item.action]??t.actionOther;
  const saved=offlineInstant(item.tabletRecordedAt),arrived=offlineInstant(item.receivedAt);
  return <BRow key={item.commandId} lead={<BAvatar name={item.employeeName}/>} title={`${item.employeeName} · ${action}`}
   // Why NEVORA held it reads first (ink); when and where follow in the row's grey meta.
   sub={<span className="ck-offline-why" data-offline-reason={item.reason}>{t.offlineReasons[item.reason]??t.offlineReasonOther}</span>}
   extra={<span className="b-row__s">{t.offlineSaved} <time dateTime={saved}>{clockerOwnerWhen(saved,timeZone,lang)}</time>, {t.offlineArrived} <time dateTime={arrived}>{clockerOwnerWhen(arrived,timeZone,lang)}</time>{` · ${t.requestLine(item.locationName,item.deviceName)}`}</span>}
   trail={<Link className="b-btn b-btn--quiet ck-text" href={offlineFixHref(item,timeZone)} aria-label={t.offlineFixFor(item.employeeName,action)}>{t.fixInTimecards}</Link>}/>;
 };
 return <BCard id="clocker-offline-review" title={t.offlinePunchesTitle} count={ready?.items.length?ready.items.length:undefined}
  chip={<button type="button" className="b-btn b-btn--quiet ck-text" disabled={loading} onClick={()=>void load()}>{t.refresh}</button>}>
  {loading?<BState kind="loading" title={t.offlineLoading}/>
   :ready?ready.items.length?<><p className="b-note ck-offline-intro">{t.offlineIntro}</p><BList label={t.offlineList}>{ready.items.map(row)}</BList>{ready.more?<p className="b-note ck-offline-more">{t.offlineMore}</p>:null}</>
    :<BState kind="empty" title={t.offlineEmptyTitle} line={t.offlineEmptyBody}/>
   :read?.state==='offline'?<BState kind="offline" title={t.offlineYouTitle} line={t.offlineYouBody}/>
   :read?.state==='denied'?<BState kind="locked" alert title={t.sessionTitle} line={t.offlineSessionBody}><Link className="b-btn b-btn--ghost" href="/login">{t.signIn}</Link></BState>
   :<BState kind="failed" alert title={t.offlineFailedTitle} line={t.offlineFailedBody}><button type="button" className="b-btn b-btn--ghost" onClick={()=>void load()}>{t.refresh}</button></BState>}
 </BCard>;
}
