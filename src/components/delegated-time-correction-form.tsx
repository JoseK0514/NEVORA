'use client';
import { visibleWindowBlur } from '@/lib/offline-hold';
import Link from 'next/link';
import type {Period} from '@/lib/timecards/project';
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {localDateTimeToInstant,formatBusinessDateTimeInput,formatBusinessDateTime} from '@/lib/business-time';
import {createPrivateSnapshotController} from '@/lib/private-snapshot-client';
import {fetchDelegatedTimeCorrections,submitDelegatedTimeCorrection} from '@/lib/time-corrections/client';
import {parseDelegatedTimeCorrections,type DelegatedTimeCorrections} from '@/lib/time-corrections/delegated';
import { parseCorrectionRequestCommand } from '@/lib/time-corrections/validation';
import {delegatedJournalKey,pendingDelegated,rememberDelegated,forgetDelegated} from '@/lib/time-corrections/delegated-recovery';
import {CorrectionComparison} from './time-correction-context';
import styles from './management-close-form.module.css';
import selectedStyles from './delegated-selected-shift.module.css';
import {timeZoneLabel} from '@/lib/time-zone-label';
import {BBusyLabel,BDoneMark} from './owner-b/b-kit';
import {momentsCopy} from './owner-b/moments-copy';
import {WarningCircleIcon} from '@phosphor-icons/react/dist/ssr/WarningCircle';
import {usePortalLang} from '@/lib/i18n/portal-lang';
import {DELEGATED_TIME_CORRECTION_COPY} from './delegated-time-correction-copy';
const foreground=()=>document.visibilityState!=='hidden'&&navigator.onLine;
export function DelegatedTimeCorrectionForm({employeeId,actorId,authority,recoveryScope,period,assignmentId,viewerIsOwner=false,returnHref='/app/timecards',fromTimeExports=false}:{viewerIsOwner?:boolean;returnHref?:string;fromTimeExports?:boolean;employeeId:string;actorId:string;authority:string;recoveryScope:string;period?:Period;assignmentId?:string}){
 const lang=usePortalLang(),M=momentsCopy(lang),t=DELEGATED_TIME_CORRECTION_COPY[lang],failures=t.failures;
 // Owner's own time changes (Dec 8, 2026): an Owner fixing their own hours decides it, so it needs no other reviewer and
 // is approved as it's saved.
 const own=viewerIsOwner&&employeeId===actorId;
 const id=useId(),journal=delegatedJournalKey(typeof window==='undefined'?'':window.location.origin,recoveryScope,actorId,employeeId);
 const [attempt,setAttempt]=useState(()=>pendingDelegated(journal)),[view,setView]=useState<DelegatedTimeCorrections|null>(null),[choice,setChoice]=useState(''),[location,setLocation]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState(''),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[phase,setPhase]=useState<'idle'|'saving'|'unknown'|'saved'|'applied'>(attempt?'unknown':'idle'),[message,setMessage]=useState(''),[receipt,setReceipt]=useState<string|null>(null);
 // Review B #17: the field at fault says what is wrong, under it (client-side only: nothing is sent while it shows).
 const [endError,setEndError]=useState(false);
 const pending=useRef(attempt),current=useRef(view),epoch=useRef(0),sending=useRef(false),post=useRef<AbortController|null>(null),controller=useRef<ReturnType<typeof createPrivateSnapshotController<DelegatedTimeCorrections>>|null>(null);
 // Server refreshes reconstruct the period object even when the person and calendar dates are unchanged.
 const periodStart=period?.startDate,periodEnd=period?.endDate;
 useEffect(()=>{
  const selectedPeriod=periodStart&&periodEnd?{startDate:periodStart,endDate:periodEnd}:undefined;
  let active=true,baseline='';
  const clear=()=>{setChoice('');setLocation('');setStart('');setEnd('');setReason('');setConfirmed(false);setEndError(false);};
  const invalidate=()=>{epoch.current++;post.current?.abort();sending.current=false;};
  const panel=createPrivateSnapshotController<DelegatedTimeCorrections>(state=>{
   if(!active)return;current.current=state.snapshot;setView(state.snapshot);
   if(state.snapshot?.state==='ready'){
    const next=JSON.stringify([state.snapshot.shiftContext,state.snapshot.authority,state.snapshot.targets,state.snapshot.locations,state.snapshot.requests.map(r=>[r.id,r.revision,r.currentAdjustmentId])]);
    if(baseline&&next!==baseline)clear();
    if(next!==baseline&&state.snapshot.shiftContext&&!pending.current){const c=state.snapshot.shiftContext;setChoice('missing');setLocation(c.locationId);setStart(c.date+'T');setEnd(c.date+'T');}
    baseline=next;
   }else {clear();baseline='';if(state.snapshot?.state==='unavailable'){invalidate();setPhase(pending.current?'unknown':'idle');}}
  },signal=>fetchDelegatedTimeCorrections(employeeId,actorId,authority,recoveryScope,signal,selectedPeriod,assignmentId),value=>{const parsed=parseDelegatedTimeCorrections(value,employeeId,recoveryScope);if(parsed.state==='ready'&&assignmentId&&parsed.shiftContext?.assignmentId!==assignmentId)throw Error('Shift context changed');return parsed;},reason=>({state:'unavailable',reason}),()=> 'read_failed');
  controller.current=panel;
  const pause=(event?:Event)=>{if(visibleWindowBlur(event))return;invalidate();current.current=null;setView(null);clear();setPhase(pending.current?'unknown':'idle');setMessage('');panel.pause();};
  const resume=(event?:Event)=>{if(event?.type==='focus'&&event.target!==window)return;pause();if(foreground())panel.start();};
  const visibility=()=>document.visibilityState==='hidden'?pause():resume();
  queueMicrotask(()=>{if(active)resume();});document.addEventListener('visibilitychange',visibility);for(const event of ['blur','pagehide','offline'])window.addEventListener(event,pause);for(const event of ['pageshow','online','storage'])window.addEventListener(event,resume);
  return()=>{active=false;invalidate();panel.stop();controller.current=null;document.removeEventListener('visibilitychange',visibility);for(const event of ['blur','pagehide','offline'])window.removeEventListener(event,pause);for(const event of ['pageshow','online','storage'])window.removeEventListener(event,resume);};
 },[employeeId,actorId,authority,recoveryScope,periodStart,periodEnd,assignmentId]);
 const ready=view?.state==='ready'?view:null;
 const shift=ready?.shiftContext;
 const targets=ready?.targets??[],replacement=ready?.requests.find(r=>'adjustment:'+r.currentAdjustmentId===choice&&r.kind==='MISSING_ENTRY'&&r.status==='APPROVED'),target=targets.find(t=>JSON.stringify([t.kind,t.timeEntryId,t.breakEntryId])===choice);
 // Eligibility here covers a new missing entry at a single location. Prior punches and adjustments can span locations.
 const review = ready?.reviewPreflight;
 const missingSite = shift?.locationId || location;
 const hasNoReviewer = choice === 'missing' && !!missingSite && review?.status === 'ready'
  && review.scope === 'new_missing_entry' && !review.independentlyReviewableLocationIds.includes(missingSite);
 const noWorkspaceReviewer = review?.status === 'ready' && review.hasOtherReviewerInWorkspace === false;
 const needsReviewer = !own && (hasNoReviewer || noWorkspaceReviewer) && !shift?.blocked;
 const hasPendingRequest = ready?.requests.some(request =>
  request.status === 'PENDING' && (!missingSite || request.locationId === missingSite)
 );
 function choose(value:string){setEndError(false);setChoice(value);setReason('');setConfirmed(false);setStart('');setEnd('');setLocation('');if(!ready)return;const selected=ready.targets.find(t=>JSON.stringify([t.kind,t.timeEntryId,t.breakEntryId])===value),old=ready.requests.find(r=>'adjustment:'+r.currentAdjustmentId===value&&r.status==='APPROVED');const context=selected?.context??old?.context;if(context?.state==='confirmed'){setStart(formatBusinessDateTimeInput(context.startAt,ready.timeZone));setEnd(formatBusinessDateTimeInput(context.endAt,ready.timeZone));}if(old)setLocation(old.locationId);}
 async function send(event?:FormEvent){
  event?.preventDefault();if(sending.current||!foreground()||current.current?.state!=='ready')return;
  let command=pending.current;
  if(!command){
   if(shift?.blocked||needsReviewer||!confirmed||!ready||(!target&&choice!=='missing'&&!replacement))return;
   try{command=parseCorrectionRequestCommand({operationId:crypto.randomUUID(),...(target?{kind:target.kind,timeEntryId:target.timeEntryId,...(target.breakEntryId?{breakEntryId:target.breakEntryId}:{})}:{kind:'MISSING_ENTRY',locationId:location,...(shift?{assignmentId:shift.assignmentId}:{}),...(replacement?.currentAdjustmentId?{targetAdjustmentId:replacement.currentAdjustmentId,expectedBaseRevision:replacement.revision}:{})}),proposedStartAt:localDateTimeToInstant(start,ready.timeZone),proposedEndAt:localDateTimeToInstant(end,ready.timeZone),reason:reason.trim()});}
   catch{if(start&&end&&end<=start){setEndError(true);setMessage('');}else setMessage(t.chooseValid);return;}
   rememberDelegated(journal,command);pending.current=command;setAttempt(command);
  }
  const own=++epoch.current,original=command,abort=new AbortController();post.current=abort;sending.current=true;setPhase('saving');setMessage(own?t.savingFix:t.sending);const timeout=setTimeout(()=>abort.abort(),20000);
  try{
   const result=await submitDelegatedTimeCorrection(employeeId,original,actorId,authority,abort.signal);if(own!==epoch.current||!foreground())return;
   if(result.state==='approved'&&own){forgetDelegated(journal,original.operationId);pending.current=null;setAttempt(null);setPhase('applied');setReceipt(result.requestId);setReason('');setConfirmed(false);setMessage('');window.dispatchEvent(new Event('nevora:time-correction-changed'));return;}
   if(result.state==='pending'){forgetDelegated(journal,original.operationId);pending.current=null;setAttempt(null);setPhase('saved');setReceipt(result.requestId);setReason('');setConfirmed(false);setMessage('');window.dispatchEvent(new Event('nevora:time-correction-changed'));return;}
   if(result.state==='blocked'||result.state==='conflict'||result.state==='invalid'){forgetDelegated(journal,original.operationId);pending.current=null;setAttempt(null);setPhase('idle');setConfirmed(false);setMessage(result.state==='blocked'?(failures[result.reason]??t.reviewTimecard):result.state==='conflict'?t.conflict:t.checkTimes);controller.current?.refresh();return;}
   if(result.state==='unavailable'&&result.httpStatus){current.current=null;setView(null);setReason('');setStart('');setEnd('');setConfirmed(false);controller.current?.pause();}
   setPhase('unknown');setMessage(t.unconfirmedAccess);
  }catch{if(own===epoch.current&&foreground()){setPhase('unknown');setMessage(t.unconfirmed);}}
  finally{clearTimeout(timeout);if(own===epoch.current){sending.current=false;post.current=null;}}
 }
 const first=ready?.employeeName.trim().split(/\s+/)[0]??'';
 // Review B #18: a sent request replaces the form. It is not approved, so it carries no done mark: the title, who reviews
 // it, and the one step on.
 // The Owner's own fix is already on their timecard: the done mark, what changed, and the way back to it.
 if(phase==='applied'&&ready)return <section className={styles.form+' c-dcorr'} aria-label={t.sectionLabel}>
  <div className="c-dcorr__sent" role="status"><BDoneMark/><h2 className="c-dcorr__t">{t.ownSaved}</h2><p className="c-dcorr__s">{t.ownSavedLine}</p>
   <Link className="c-btn c-btn--md" href={returnHref}>{t.backToTimecard}</Link></div>
 </section>;
 if(phase==='saved'&&ready)return <section className={styles.form+' c-dcorr'} aria-label={t.sectionLabel}>
  <div className="c-dcorr__sent" role="status"><h2 className="c-dcorr__t">{M.delegatedSent}</h2><p className="c-dcorr__s">{M.delegatedSentLine(first)}</p>
   {viewerIsOwner
    ? <Link className="c-btn c-btn--md" href={'/app/timecards/corrections#correction-'+receipt}>{M.seeCorrections}</Link>
    : <Link className="c-btn c-btn--md" href={returnHref}>{fromTimeExports ? t.backToExports : t.backToTime}</Link>}</div>
 </section>;
 return <section className={styles.form+' c-dcorr'} aria-label={t.sectionLabel}>
  {!ready?view?.state==='unavailable'?<p role="status">{t.unavailable}</p>
   // Review B #19: while the current information is read, the card holds the form's shape (the kit's placeholder bars).
   :<div className="c-dcorr__load" data-b-load="" role="status"><span className="b-sr">{M.loading}</span>{[0,1,2].map(row=><span key={row} className="c-dcorr__loadrow" aria-hidden="true"><span className="b-skel b-skel--short"/><span className="b-skel c-dcorr__loadfield"/></span>)}</div>:<>
   <p className="c-dcorr__intro">{own?t.fixingYours:<>{t.correctingFor} <strong>{ready.employeeName}</strong></>}{t.inZone(lang === 'es' ? timeZoneLabel(ready.timeZone).replace(/ time$/, '') : timeZoneLabel(ready.timeZone))}</p>
   {!shift?.blocked && !needsReviewer && !attempt ? <p id={id+'-reviewer'} className="c-dcorr__s">{own?t.ownSaves:t.reviewer}</p> : null}
   {shift?<div className={selectedStyles.context}><p><strong>{t.shiftDate(shift.date)}</strong><span>{ready.locations.find(l=>l.id===shift.locationId)?.name}</span></p><p>{t.actualHours}</p></div>:null}
   {shift?.blocked&&!attempt?<p role="status">{shift.blocked==='finalized'?failures.finalized_period:t.pendingShift} {shift.requestId&&viewerIsOwner?<Link href={'/app/timecards/corrections#correction-'+shift.requestId}>{M.seeCorrections}</Link>:null}</p>:null}
   {phase==='saved'?null:attempt?<><p>{t.originalUnconfirmed}</p><p>{attempt.reason}</p></>:<form className={styles.form} onSubmit={send}>
    <fieldset className={styles.fields} disabled={phase==='saving'||!!shift?.blocked}>
     {!shift && !noWorkspaceReviewer?<div className="c-field"><label className="c-field__label" htmlFor={id+'-target'}>{t.timeToCorrect}</label><select id={id+'-target'} className="c-in" value={choice} onChange={e=>choose(e.target.value)} required><option value="">{t.chooseTime}</option><option value="missing">{t.missingTime}</option>{targets.map(item=><option key={JSON.stringify([item.kind,item.timeEntryId,item.breakEntryId])} value={JSON.stringify([item.kind,item.timeEntryId,item.breakEntryId])}>{item.kind==='BREAK_BOUNDARY'?t.break:t.clockInOut} · {formatBusinessDateTime(item.recordedStartAt,ready.timeZone,lang)}</option>)}{ready.requests.filter(r=>r.kind==='MISSING_ENTRY'&&r.status==='APPROVED'&&r.currentAdjustmentId).map(r=><option key={r.id} value={'adjustment:'+r.currentAdjustmentId}>{t.approvedMissing} · {formatBusinessDateTime(r.proposedStartAt,ready.timeZone,lang)}</option>)}</select></div>:null}
     {target&&!noWorkspaceReviewer?<CorrectionComparison lang={lang} recordedStartAt={target.recordedStartAt} recordedEndAt={target.recordedEndAt} context={target.context} zone={ready.timeZone}/>:null}
     {!shift&&!noWorkspaceReviewer&&(choice==='missing'||replacement)?<div className="c-field"><label className="c-field__label" htmlFor={id+'-location'}>{t.location}</label><select className="c-in" id={id+'-location'} value={location} onChange={e=>{setLocation(e.target.value);setConfirmed(false);}} disabled={!!replacement} required><option value="">{t.chooseLocation}</option>{ready.locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></div>:null}
     {needsReviewer && review?.status === 'ready' ? <div className={selectedStyles.context} role="status">
      <p><strong>{noWorkspaceReviewer ? t.noWorkspaceReviewer : t.noReviewer}</strong></p>
      {hasPendingRequest ? <p>{t.existingAtSite}</p> : review.targetCanSelfRequest
       ? <p>{shift || !noWorkspaceReviewer ? t.askEmployee(first) : t.askEmployeeForCorrection(first)} {viewerIsOwner ? t.ownerCanReview : t.employeeRequestCanBeReviewed}</p>
       : <p>{viewerIsOwner ? t.setupReviewer : t.askOwnerForReviewer}</p>}
      {viewerIsOwner && (hasPendingRequest || review.targetCanSelfRequest)
       ? <Link className="c-link" href="/app/timecards/corrections">{t.openQueue}</Link>
       : viewerIsOwner ? <Link className="c-link" href="/app/employees">{t.goToTeam}</Link> : null}
     </div> : <>
     {shift?<>
      <div className={selectedStyles.times}>{(['start','end'] as const).map(part=>{const value=part==='start'?start:end,set=part==='start'?setStart:setEnd;return <div className="c-field" key={part}>
       <label className="c-field__label" htmlFor={id+'-'+part+'-time'}>{part==='start'?t.startTime:t.endTime}</label>
       <input className="c-in" id={id+'-'+part+'-time'} type="time" value={value.split('T')[1]||''} aria-invalid={part==='end'&&endError||undefined} aria-describedby={part==='end'&&endError?id+'-end-error':undefined} onChange={e=>{set((part==='start'?shift.date:value.split('T')[0]||shift.date)+'T'+e.target.value);setConfirmed(false);setEndError(false);}} required/>
      </div>;})}</div>
      <details className={selectedStyles.endDate}>
       <summary>{end.split('T')[0]&&end.split('T')[0]!==shift.date?t.endDateSummary(end.split('T')[0]):t.differentEndDate}</summary>
       <div className="c-field"><label className="c-field__label" htmlFor={id+'-end-date'}>{t.endDate}</label><input className="c-in" id={id+'-end-date'} type="date" min={shift.date} value={end.split('T')[0]||shift.date} onChange={e=>{setEnd(e.target.value+'T'+(end.split('T')[1]||''));setConfirmed(false);setEndError(false);}} required/></div>
      </details>
      {endError?<p className="c-field__error" id={id+'-end-error'} role="alert"><WarningCircleIcon weight="fill" aria-hidden="true"/>{M.endAfterStart}</p>:null}
     </>:<>
     <div className="c-field"><label className="c-field__label" htmlFor={id+'-start'}>{t.proposedStart}</label><input className="c-in" id={id+'-start'} type="datetime-local" value={start} onChange={e=>{setStart(e.target.value);setConfirmed(false);setEndError(false);}} required/></div>
     <div className="c-field"><label className="c-field__label" htmlFor={id+'-end'}>{t.proposedEnd}</label><input className="c-in" id={id+'-end'} type="datetime-local" value={end} aria-invalid={endError||undefined} aria-describedby={endError?id+'-end-error':undefined} onChange={e=>{setEnd(e.target.value);setConfirmed(false);setEndError(false);}} required/>
      {endError?<p className="c-field__error" id={id+'-end-error'} role="alert"><WarningCircleIcon weight="fill" aria-hidden="true"/>{M.endAfterStart}</p>:null}</div>
     </>}
     <div className="c-field"><label className="c-field__label" htmlFor={id+'-reason'}>{t.reason}</label><textarea className="c-in" id={id+'-reason'} value={reason} onChange={e=>{setReason(e.target.value);setConfirmed(false);}} required maxLength={500} rows={3}/></div>
     <label className={styles.confirmation}><input type="checkbox" aria-describedby={shift?.blocked ? undefined : id+'-reviewer'} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>{t.verified}</span></label>
     </>}
    </fieldset>
    {message&&phase!=='saving'?<p className="c-field__error" role="status"><WarningCircleIcon weight="fill" aria-hidden="true"/>{message}</p>:null}
    {!needsReviewer && <button className="c-btn c-btn--full" type="submit" aria-busy={phase==='saving'||undefined} disabled={phase==='saving'||!!shift?.blocked||!confirmed||!choice||!start.split('T')[1]||!end.split('T')[1]||!reason.trim()}><BBusyLabel busy={phase==='saving'}>{own?t.saveFix:t.send}</BBusyLabel></button>}
   </form>}
  </>}
  {message&&(phase==='saving'||!ready||!!attempt)?<p role="status" className={phase==='saving'?'c-sr':undefined}>{message}</p>:null}
  {attempt?<button className="c-btn c-btn--secondary" type="button" disabled={!ready||phase==='saving'} onClick={()=>void send()}>{t.retry}</button>:null}
  {/* Review B #17: the form itself has no refresh link; the way to read again stays where there is no form. */}
  {attempt||view?.state==='unavailable'?<button className="c-link" type="button" disabled={phase==='saving'} onClick={()=>{if(foreground())controller.current?.start();}}>{t.refresh}</button>:null}
 </section>;
}
