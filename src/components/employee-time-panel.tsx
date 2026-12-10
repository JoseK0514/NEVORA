'use client';

import {keepWhole} from '@/lib/keep-whole';
import Link from 'next/link';
import {NavIcon} from './nav-icon';
import { CaretDownIcon, ClockIcon, CoffeeIcon, MapPinIcon, MinusIcon, PlusIcon, ReceiptIcon } from '@phosphor-icons/react';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createEmployeeTimeController,fetchEmployeeTime,type EmployeeTimePanelState} from '../lib/employee-time-client';
import {formatRecordedDuration,type EmployeeTimeEntry} from '../lib/employee-time';
import {EmployeeCorrectionCenter,EmployeeCorrectionRecoveryContext,EmployeeEntryCorrection} from './employee-time-corrections';
import type {CorrectionRequestCommand} from '@/lib/time-corrections/validation';
import {employeeButtonClass} from './employee-corporate-ui';
import {timeZoneLabel} from '../lib/time-zone-label';
import {HoldHeight} from './kit/hold-height';
import {SheetRow} from './quiet/quiet-sheet';
import {usePresentation} from './presentation-context';
import {usePortalLang,type PortalLang} from '@/lib/i18n/portal-lang';
import {employeeTimeCopy,type EmployeeTimeCopy} from './employee-time-copy';
import {LOCALE} from './employee-b/es-format';
import {CaretLeftIcon} from '@phosphor-icons/react/dist/ssr/CaretLeft';
import {CaretRightIcon} from '@phosphor-icons/react/dist/ssr/CaretRight';

const status=(entry:EmployeeTimeEntry|null,t:EmployeeTimeCopy=employeeTimeCopy())=>!entry?t.offClock:entry.state==='ON_BREAK'?t.onBreak:t.clockedIn;
/** "Puerto Rico time" / "Hora de Puerto Rico". */
const zoneLabel=(zone:string,lang:PortalLang)=>lang==='en'?timeZoneLabel(zone):employeeTimeCopy(lang).zone(timeZoneLabel(zone).replace(/ time$/,''));
/** Freshness needs minutes, not seconds: "Oct 15, 7:31 PM". */
function checked(at:string,zone:string,lang:PortalLang='en'){return keepWhole(new Intl.DateTimeFormat(LOCALE[lang],{timeZone:zone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).format(new Date(at)));}
// P3-WR-15: the clock-in time reads like the entry list ("6:12 AM"), with the date only when it wasn't today.
function clockedInAt(at:string,zone:string,today:string,lang:PortalLang='en'){
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
 return keepWhole(new Intl.DateTimeFormat(LOCALE[lang],{timeZone:zone,...(day===today?{}:{month:'short' as const,day:'numeric' as const}),hour:'numeric',minute:'2-digit',hour12:true}).format(new Date(at)));
}
/** TC-P3-23: punch times to the minute, like every other time a person reads. */
function stamp(at:string,zone:string,lang:PortalLang='en'){return keepWhole(new Intl.DateTimeFormat(LOCALE[lang],{timeZone:zone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).format(new Date(at)));}
/** TC-P3-09/23: "3h 40m" never splits across lines. */
const duration=(seconds:number)=>keepWhole(formatRecordedDuration(seconds));
function entryDate(at:string,zone:string,lang:PortalLang='en'){return new Intl.DateTimeFormat(LOCALE[lang],{timeZone:zone,weekday:'short',month:'short',day:'numeric'}).format(new Date(at));}
function entryRange(entry:EmployeeTimeEntry,zone:string,lang:PortalLang='en'){
 const clock=new Intl.DateTimeFormat(LOCALE[lang],{timeZone:zone,hour:'numeric',minute:'2-digit',hour12:true});
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
 const end=entry.clockOutAt;
 const endDate=end&&day.format(new Date(end))!==day.format(new Date(entry.clockInAt))?entryDate(end,zone,lang)+', ':null;
 return <><span className="employee-time-entry-clock">{clock.format(new Date(entry.clockInAt))}</span>{' – '}{endDate}<span className="employee-time-entry-clock">{end?clock.format(new Date(end)):employeeTimeCopy(lang).now}</span></>;
}
function EntryDetails({entry,zone}:{entry:EmployeeTimeEntry;zone:string}){
 const lang=usePortalLang(),t=employeeTimeCopy(lang);
 return <details className="employee-time-entry">
  <summary>
   <span className="employee-time-entry-date" aria-hidden="true"><span>{new Intl.DateTimeFormat(LOCALE[lang],{timeZone:zone,weekday:'short'}).format(new Date(entry.clockInAt))}</span><b>{new Intl.DateTimeFormat(LOCALE[lang],{timeZone:zone,day:'numeric'}).format(new Date(entry.clockInAt))}</b></span>
   <span className="employee-time-entry-label"><strong><time dateTime={entry.clockInAt}>{keepWhole(entryDate(entry.clockInAt,zone,lang))}</time></strong><small className="employee-time-entry-range">{entryRange(entry,zone,lang)}</small><small className="employee-time-entry-location"><MapPinIcon size={14} weight="bold" aria-hidden="true" />{entry.locationName}</small>{entry.recordedOffline?<small className="employee-time-entry-offline" data-recorded-offline="">{t.recordedOffline}</small>:null}</span>
   <span className="employee-time-entry-total">{duration(entry.elapsedSeconds)}<small>{entry.clockOutAt?t.completed:t.inProgress}</small></span>
   <span className="employee-time-disclosure" aria-hidden="true"><PlusIcon className="entry-expand" size={18} weight="bold"/><MinusIcon className="entry-collapse" size={18} weight="bold"/></span>
  </summary>
  <div className="employee-time-punches">
   <dl><div><dt>{t.clockIn}</dt><dd><time dateTime={entry.clockInAt}>{stamp(entry.clockInAt,zone,lang)}</time></dd></div>
   {entry.breaks.map(b=><div className="employee-time-break" key={b.id}><dt>{b.name??t.breakWord}</dt><dd><time dateTime={b.startAt}>{stamp(b.startAt,zone,lang)}</time><span> → {b.endAt?<time dateTime={b.endAt}>{stamp(b.endAt,zone,lang)}</time>:t.inProgress}</span><small>{duration(b.elapsedSeconds)}{t.recordedBreak}</small></dd></div>)}
   <div><dt>{t.clockOut}</dt><dd>{entry.clockOutAt?<time dateTime={entry.clockOutAt}>{stamp(entry.clockOutAt,zone,lang)}</time>:t.notRecordedYet}</dd></div></dl>
   <p>{keepWhole(t.elapsed(formatRecordedDuration(entry.elapsedSeconds),formatRecordedDuration(entry.breakSeconds)))}</p>
   {entry.recordedOffline?<p data-recorded-offline-note="">{t.offlineNote}</p>:null}
   <EmployeeEntryCorrection entry={entry} zone={zone}/>
  </div>
 </details>;
}

export function EmployeeTimeView({state,compact=false,corporate=false,onRefresh}:{state:EmployeeTimePanelState;compact?:boolean;corporate?:boolean;onRefresh:()=>void}){
 const {time,paused,refreshing}=state;
 const payTools=usePresentation().modules.payStatements;
 const lang=usePortalLang(),t=employeeTimeCopy(lang);
 const ready=!paused&&time?.state==='ready'?time:null;
 const denied=time?.state==='unavailable'&&time.reason==='access_denied';
 const current=ready?.current??null;
 const placeholder=!ready&&!compact&&!paused&&!denied&&time?.state!=='unavailable';
 const unavailable=!denied&&time?.state==='unavailable';
 const title=paused?t.updatesPaused:denied?t.sessionEnded:unavailable?t.couldntLoadRecords:t.loadingRecorded;
 const controls=<div className="employee-time-controls">
  {denied?<Link className={corporate?employeeButtonClass('primary','employee-time-refresh'):'employee-time-refresh'} href="/login">{t.signIn}</Link>:<button className={corporate?employeeButtonClass(unavailable?'primary':'quiet','employee-time-refresh'):'employee-time-refresh'} type="button" aria-label={unavailable?t.tryAgainLabel:refreshing?t.refreshingLabel:t.refreshLabel} aria-busy={refreshing||undefined} onClick={onRefresh} disabled={paused||refreshing}><NavIcon name="refresh" size={16}/>{unavailable?t.tryAgain:t.refresh}</button>}
  {compact?<Link className="employee-time-link" href="/app/my-time">{t.myTime} <NavIcon name="arrowRight" size={16}/></Link>:null}
 </div>;
 const content=<>
  <div className="employee-time-current-heading"><h2>{compact?<NavIcon name="clock" size={18}/>:<span className="my-time-section-icon"><ClockIcon size={20} weight="duotone" aria-hidden="true"/></span>}{compact?t.clockStatus:t.currentStatus}</h2>{ready?<span data-state={current?.state??'OFF_CLOCK'} className={'employee-time-badge'+(current?.state==='ON_BREAK'?' on-break':'')}>{status(current,t)}</span>:<span className="employee-time-badge" aria-hidden="true">–</span>}</div>
  {ready?<>
   {current?<div className="employee-time-current-copy"><strong>{current.locationName}</strong><p>{t.clockedInAt} <time dateTime={current.clockInAt}>{clockedInAt(current.clockInAt,ready.timeZone,ready.date,lang)}</time></p><p><b>{duration(current.elapsedSeconds)}</b>{t.sinceClockIn}{current.state==='ON_BREAK'?<>{'\u00a0· '}<b>{duration(current.breaks.at(-1)!.elapsedSeconds)}</b>{t.onBreakSuffix}</>:null}</p></div>:<p className="employee-time-empty">{t.noOpenEntry}</p>}
  </>:compact&&!paused&&!denied&&!unavailable?<p className="employee-time-empty employee-time-hold" role="status">{/* P3-ST-01: Home's card loads at the height of its usual ready line (an invisible stand-in), so it doesn't shrink 12px when the punches arrive. */}<span className="employee-time-hold__sizer" aria-hidden="true">{t.noOpenEntry}</span><span>{title}</span></p>
  :<div className="employee-time-message" role="status"><strong>{title}</strong>{/* P3-ST-02: on Home the band already says updates are paused, so the clock card keeps its ready height. */}{compact&&paused?null:<p>{paused?t.returnOnline:denied?t.signInAgain:unavailable?t.checkConnection:t.checkingPunches}</p>}</div>}
  <p className="employee-time-note">{t.useClocker}</p>
  {/* P3-ST-06: while loading, the full footer has the ready footer's lines (an invisible stand-in for the zone line), so it doesn't change height. */}
  <footer className="employee-time-footer"><small className={corporate&&(ready||placeholder)?'employee-corporate-desktop-copy':undefined}>{ready?<><span>{t.updated} <time dateTime={ready.observedAt}>{checked(ready.observedAt,ready.timeZone,lang)}</time></span>{!compact?<><span>{zoneLabel(ready.timeZone,lang)}</span><span>{t.updatesEvery}</span></>:null}</>:placeholder?<><span className="employee-time-footer-placeholder" aria-hidden="true">{t.updated} <time>{t.placeholderStamp}</time></span><span className="employee-time-footer-placeholder" aria-hidden="true">{t.localAreaTime}</span><span className="employee-time-footer-placeholder" aria-hidden="true">{t.updatesEvery}</span></>:t.recordedOnly}</small>
   {/* P3-ST-06: the corporate footer keeps its freshness line and Record details row while loading, so it doesn't grow. */}
   {corporate&&!ready&&!compact&&!paused&&!denied&&time?.state!=='unavailable'?<div className="employee-corporate-freshness" aria-hidden="true"><p>{t.updatedDash}</p></div>:null}
   {corporate&&ready&&!compact?<div className="employee-corporate-freshness">
    <p>{t.updated} <time dateTime={ready.observedAt}>{checked(ready.observedAt,ready.timeZone,lang)}</time></p>
   </div>:null}{controls}
   {corporate&&!ready&&!compact&&!paused&&!denied&&time?.state!=='unavailable'?<details className="employee-corporate-record-details" aria-hidden="true"><summary tabIndex={-1}>{t.recordDetails} <CaretDownIcon size={16} weight="bold" aria-hidden="true"/></summary></details>:null}
   {corporate&&ready&&!compact?<details className="employee-corporate-record-details"><summary>{t.recordDetails} <CaretDownIcon size={16} weight="bold" aria-hidden="true"/></summary><div><p>{t.updated} <time dateTime={ready.observedAt}>{stamp(ready.observedAt,ready.timeZone,lang)}</time></p><p>{zoneLabel(ready.timeZone,lang)} · {t.updatesEvery}</p></div></details>:null}</footer>
 </>;
 if(compact)return <div className="employee-clock-compact">{content}</div>;
 const overview=<>
  <section className="employee-view-surface employee-time-current">{content}</section>
  {ready?
   <section className="employee-view-surface employee-time-today" aria-labelledby="employee-time-today-title">
    <header className="employee-time-section-heading"><h2 id="employee-time-today-title">{t.today}</h2><time dateTime={ready.date}>{new Intl.DateTimeFormat(LOCALE[lang],{timeZone:'UTC',month:'long',day:'numeric',year:'numeric'}).format(new Date(ready.date+'T12:00:00Z'))}</time></header>
    <dl className="employee-time-metrics"><div><dt><ClockIcon size={16} weight="bold" aria-hidden="true"/>{t.recordedTime}</dt><dd>{duration(ready.today.recordedSeconds)}</dd></div><div><dt><CoffeeIcon size={16} weight="bold" aria-hidden="true"/>{t.breakTime}</dt><dd>{duration(ready.today.breakSeconds)}</dd></div></dl>
    <p className="employee-time-note">{payTools ? t.todaysTotals : t.recordedHoursIncludeBreaks}</p>
    {ready.today.entries.length?<div className="employee-time-entries">{ready.today.entries.map(e=><EntryDetails key={e.id} entry={e} zone={ready.timeZone}/>)}</div>:<p className="employee-time-empty">{t.noPunchesToday}</p>}
   </section>:null}
 </>;
 // While loading, what sits under the status keeps its space but stays hidden: a clocked-in status is taller than the
 // loading line, so anything visible under it would jump when it arrives.
 // P3-ST-14: paused, offline, a failed refresh or an ended session keep the page at its last ready height, so the
 // cards below don't vanish from under the reader and the scroll position holds.
 return <HoldHeight className="employee-time-panel" holding={!ready} data-time-loading={placeholder?'true':undefined}>
  {corporate?<div className="employee-time-overview">{overview}</div>:overview}
  {ready?<>
   <section className="employee-view-surface employee-time-recent" aria-labelledby="employee-time-recent-title">
    <header className="employee-time-section-heading"><h2 id="employee-time-recent-title"><span className="my-time-section-icon"><ReceiptIcon size={20} weight="duotone" aria-hidden="true"/></span>{t.recentEntries}</h2><span className="my-time-history-count">{t.entries(ready.recent.total)}</span></header>
    {ready.recent.entries.length?<><p className="employee-time-note">{ready.recent.entries.length===ready.recent.total?t.showingAll(ready.recent.total):t.showingSome(ready.recent.entries.length,ready.recent.total)}{t.mostRecentFirst}</p><div className="employee-time-entries">{ready.recent.entries.map(e=><EntryDetails key={e.id} entry={e} zone={ready.timeZone}/>)}</div></>:<p className="employee-time-empty">{t.noEarlierEntries}</p>}
   </section>
   <EmployeeCorrectionCenter zone={ready.timeZone}/>
  </>:null}
 </HoldHeight>;
}

/** My time in the v5 "One look" (Jose approved round 2 "exactly like this" on Oct 24, 2026; mockup E12). Back to Pay, the
 * clock status under the title, today's totals as rows, today's and earlier entries (each opens its punches and its
 * correction as a sheet), then corrections. Same reads, refresh, pause and privacy rules as the view above. */
export type MyTimeContext={todayLabel:string;payLine?:string};
function EntrySheetRow({entry,zone}:{entry:EmployeeTimeEntry;zone:string}){
 const lang=usePortalLang(),t=employeeTimeCopy(lang);
 return <SheetRow sheetTitle={t.timeEntry} title={<><time dateTime={entry.clockInAt}>{keepWhole(entryDate(entry.clockInAt,zone,lang))}</time></>} detail={<>{entryRange(entry,zone,lang)} · {entry.locationName}{entry.recordedOffline?<> · <span data-recorded-offline="">{t.recordedOffline}</span></>:null}</>} value={duration(entry.elapsedSeconds)}>
  <div className="q-hd"><h1>{keepWhole(entryDate(entry.clockInAt,zone,lang))}</h1><p>{entry.locationName} · {entry.clockOutAt?t.completed:t.inProgress}</p></div>
  <ul className="q-list" style={{marginTop:16}}>
   <li><div className="q-row q-row--one"><span className="q-rt"><b>{t.clockIn}</b></span><span className="q-rv q-rv--l"><time dateTime={entry.clockInAt}>{stamp(entry.clockInAt,zone,lang)}</time></span></div></li>
   {entry.breaks.map(b=><li key={b.id}><div className="q-row"><span className="q-rt"><b>{b.name??t.breakWord}</b><i><time dateTime={b.startAt}>{stamp(b.startAt,zone,lang)}</time> → {b.endAt?<time dateTime={b.endAt}>{stamp(b.endAt,zone,lang)}</time>:t.inProgress}</i></span><span className="q-rv">{duration(b.elapsedSeconds)}</span></div></li>)}
   <li><div className="q-row q-row--one"><span className="q-rt"><b>{t.clockOut}</b></span><span className="q-rv q-rv--l">{entry.clockOutAt?<time dateTime={entry.clockOutAt}>{stamp(entry.clockOutAt,zone,lang)}</time>:t.notRecordedYet}</span></div></li>
  </ul>
  <p className="q-help">{keepWhole(t.elapsed(formatRecordedDuration(entry.elapsedSeconds),formatRecordedDuration(entry.breakSeconds)))}</p>
  {entry.recordedOffline?<p className="q-help" data-recorded-offline-note="">{t.offlineNote}</p>:null}
  <div className="q-entryfix"><EmployeeEntryCorrection entry={entry} zone={zone}/></div>
 </SheetRow>;
}
export function EmployeeTimeSignatureView({state,onRefresh,context}:{state:EmployeeTimePanelState;onRefresh:()=>void;context:MyTimeContext}){
 const {time,paused,refreshing}=state;
 const payTools=usePresentation().modules.payStatements;
 const ready=!paused&&time?.state==='ready'?time:null;
 const denied=time?.state==='unavailable'&&time.reason==='access_denied';
 const unavailable=!denied&&time?.state==='unavailable';
 const current=ready?.current??null;
 const lang=usePortalLang(),t=employeeTimeCopy(lang);
 const todayLabel=ready?new Intl.DateTimeFormat(LOCALE[lang],{timeZone:'UTC',weekday:'long',month:'short',day:'numeric'}).format(new Date(ready.date+'T12:00:00Z')):context.todayLabel;
 const word=ready?status(current,t):paused?t.updatesPaused:denied?t.sessionEnded:unavailable?t.couldntLoadTime:t.loadingRecorded;
 const where=current&&ready?<> · {current.locationName}{t.since}<time dateTime={current.clockInAt}>{clockedInAt(current.clockInAt,ready.timeZone,ready.date,lang)}</time></>:null;
 return <div className="q-page q-mytime" data-nv-page="">
  <div className="q-nav">{payTools && <Link className="q-nav__l" href="/app/my-pay"><CaretLeftIcon weight="bold" className="q-ic q-ic--s" aria-hidden="true"/>{t.pay}</Link>}<span/><span/></div>
  <div className="q-hd"><h1>{t.myTime}</h1><p role="status"><span data-state={ready?current?.state??'OFF_CLOCK':undefined} className="q-mytime__state">{todayLabel} · <span>{word}</span></span>{where}</p></div>
  <HoldHeight holding={!ready} memory="my-time-quiet">
   {ready?<>
    <ul className="q-list" style={{marginTop:16}}>
     <li><div className="q-row q-row--one"><span className="q-rt"><b>{t.workedToday}</b></span><span className="q-rv q-rv--l">{duration(ready.today.recordedSeconds)}</span></div></li>
     <li><div className="q-row q-row--one"><span className="q-rt"><b>{t.onBreak}</b></span><span className="q-rv q-rv--l">{current?.state==='ON_BREAK'?<>{duration(current.breaks.at(-1)!.elapsedSeconds)}{t.nowSep}</>:null}{duration(ready.today.breakSeconds)}</span></div></li>
     <li><Link className="q-row q-row--one" href="/app/timecards"><span className="q-rt"><b>{t.thisWeek}</b></span><span className="q-rv q-rv--l">{t.timecards}</span><CaretRightIcon weight="bold" className="q-chev" aria-hidden="true"/></Link></li>
    </ul>
    <div className="q-grp"><h2 id="employee-time-today-title">{t.today}</h2></div>
    {ready.today.entries.length?<ul className="q-list" aria-labelledby="employee-time-today-title">{ready.today.entries.map(e=><EntrySheetRow key={e.id} entry={e} zone={ready.timeZone}/>)}</ul>:<p className="q-empty">{t.noPunchesToday}</p>}
    <p className="q-help">{payTools ? t.totalsIncludeBreaks : t.recordedHoursIncludeBreaks}</p>
    {ready.recent.entries.length?<>
     <div className="q-grp"><h2 id="employee-time-recent-title">{t.earlierEntries}</h2></div>
     <ul className="q-list" aria-labelledby="employee-time-recent-title">{ready.recent.entries.map(e=><EntrySheetRow key={e.id} entry={e} zone={ready.timeZone}/>)}</ul>
     {ready.recent.entries.length<ready.recent.total?<p className="q-help">{t.showingOf(ready.recent.entries.length,ready.recent.total)}</p>:null}
    </>:null}
    <div className="q-corrections"><EmployeeCorrectionCenter zone={ready.timeZone}/></div>
    <p className="q-help">{payTools && context.payLine?<>{context.payLine}. </>:null}{t.updated} <time dateTime={ready.observedAt}>{new Intl.DateTimeFormat(LOCALE[lang],{timeZone:ready.timeZone,hour:'numeric',minute:'2-digit'}).format(new Date(ready.observedAt))}</time> · {zoneLabel(ready.timeZone,lang)}.</p>
   </>:<div role="status" style={{marginTop:24}}>
    <p className="q-empty">{paused?t.returnOnline:denied?t.signInAgain:unavailable?t.checkConnection:t.checkingPunches}</p>
    {denied?<Link className="q-btn q-btn--sec" href="/login">{t.signIn}</Link>:unavailable?<button className="q-btn q-btn--sec" type="button" aria-busy={refreshing||undefined} onClick={onRefresh} disabled={paused||refreshing}>{t.tryAgain}</button>:null}
   </div>}
  </HoldHeight>
  <p className="q-help">{t.punchesFromClocker}</p>
 </div>;
}

export function EmployeeTimePanel({compact=false,corporate=false,authority,signature}:{compact?:boolean;corporate?:boolean;authority?:string;signature?:MyTimeContext}){
 const [state,setState]=useState<EmployeeTimePanelState>({time:null,refreshing:true,paused:false});
 const [commands,setCommands]=useState<Record<string,CorrectionRequestCommand>>({});
 const authorityLost=useRef(false);
 const update=useCallback((key:string,command:CorrectionRequestCommand|null)=>{
  if(command&&authorityLost.current)return;
  setCommands(current=>{
  const next={...current};if(command)next[key]=command;else delete next[key];return next;
  });
 },[]);
 const controller=useRef<ReturnType<typeof createEmployeeTimeController>|null>(null);
 useEffect(()=>{
  const time=createEmployeeTimeController(next=>{
   setState(next);
   if(next.time){
    authorityLost.current=next.time.state==='unavailable'&&next.time.reason==='access_denied';
    if(authorityLost.current)setCommands({});
   }
  },signal=>fetchEmployeeTime(signal,authority));controller.current=time;let mounted=true;
  // Clear first on re-entry/account-change signals; no earlier self data is reused.
  const sync=()=>{time.pause();if(document.visibilityState!=='hidden'&&navigator.onLine)time.start();};
  const pause=()=>time.pause();
  document.addEventListener('visibilitychange',sync);window.addEventListener('online',sync);window.addEventListener('offline',pause);
  window.addEventListener('pagehide',pause);window.addEventListener('pageshow',sync);window.addEventListener('focus',sync);window.addEventListener('storage',sync);
  void Promise.resolve().then(()=>{if(mounted)sync();});
  return ()=>{mounted=false;time.stop();controller.current=null;document.removeEventListener('visibilitychange',sync);window.removeEventListener('online',sync);window.removeEventListener('offline',pause);window.removeEventListener('pagehide',pause);window.removeEventListener('pageshow',sync);window.removeEventListener('focus',sync);window.removeEventListener('storage',sync);};
 },[authority]);
 return <EmployeeCorrectionRecoveryContext.Provider value={{commands,update,authority}}>{signature&&!compact?<EmployeeTimeSignatureView state={state} context={signature} onRefresh={()=>controller.current?.refresh()}/>:<EmployeeTimeView state={state} compact={compact} corporate={corporate} onRefresh={()=>controller.current?.refresh()}/>}</EmployeeCorrectionRecoveryContext.Provider>;
}
