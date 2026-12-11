'use client';
import {useId,useRef,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {PlusIcon} from '@phosphor-icons/react/dist/ssr/Plus';
import {WarningCircleIcon} from '@phosphor-icons/react/dist/ssr/WarningCircle';
import {CorpBody,CorpCard,CorpRows} from '@/components/corp/corp';
import {BBusyLabel,BDoneMark,BState} from '@/components/owner-b/b-kit';
import {parsePlanningCommand} from '@/lib/employee-planning';
import {isValidIsoDate} from '@/lib/date-utils';
import type {PortalLang} from '@/lib/i18n/portal-lang';
import {OWN_TIME_OFF_COPY,type OwnTimeOffCopy} from './own-time-off-copy';

/** One saved row of the Owner's own time off (the read of GET /api/workforce/leave/mine, trimmed to what is shown). */
export type OwnTimeOffRow = {id:string;startDate:string;endDate:string;startTime?:string;endTime?:string;status:'PENDING'|'APPROVED'|'DENIED'|'CANCELLED';ownChange?:true;reason?:string};
type Draft = {partial:boolean;startDate:string;endDate:string;startTime:string;endTime:string;note:string};
const empty:Draft = {partial:false,startDate:'',endDate:'',startTime:'09:00',endTime:'12:00',note:''};
type Problem = {field?:'startDate'|'endDate'|'endTime';message:string;tone:'red'|'amber'};

const day=(date:string,lang:PortalLang,year=false)=>new Intl.DateTimeFormat(lang==='es'?'es-PR':'en-US',{weekday:'short',month:'short',day:'numeric',...(year?{year:'numeric'}:{}),timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
const clock=(time:string,lang:PortalLang)=>{const [h,m]=time==='24:00'?[0,0]:time.split(':').map(Number);return new Intl.DateTimeFormat(lang==='es'?'es-PR':'en-US',{hour:'numeric',minute:'2-digit',timeZone:'UTC'}).format(Date.UTC(2026,0,1,h,m));};
/** "Mon, Dec 14" or "Mon, Dec 14 – Wed, Dec 16", the way the iPhone list says it. */
export function ownDates(row:Pick<OwnTimeOffRow,'startDate'|'endDate'>,lang:PortalLang){
  return row.startDate===row.endDate?day(row.startDate,lang):`${day(row.startDate,lang)} – ${day(row.endDate,lang)}`;
}
export function ownDetail(row:OwnTimeOffRow,t:OwnTimeOffCopy,lang:PortalLang){
  const when=row.startTime&&row.endTime?`${clock(row.startTime,lang)} – ${clock(row.endTime,lang)}`:t.allDayRow;
  const state=row.status==='CANCELLED'?t.cancelled:t.approved;
  return [when,state,row.ownChange&&row.status==='APPROVED'?t.ownChange:null].filter(Boolean).join(' · ');
}
/** The server's answer, in words. A reply that never came keeps the same request, so saving again saves it once. */
export function ownProblem(status:number|null,body:unknown,t:OwnTimeOffCopy):Problem{
  const e=t.errors,reason=body&&typeof body==='object'&&'reason' in body?String((body as {reason:unknown}).reason):'';
  if(status===null)return {message:e.offline,tone:'amber'};
  if(status===409)return {message:reason==='pto_overlap'?e.pto_overlap:reason==='pto_balance'?e.pto_balance:reason==='pto-policy'?e.pto_policy:e.conflict,tone:'red'};
  if(status===400)return {message:e.invalid,tone:'red'};
  if(status===403)return {message:body&&typeof body==='object'&&(body as {state?:unknown}).state==='disabled'?e.disabled:e.denied,tone:'red'};
  return {message:e.unknown,tone:'amber'};
}

/** The Owner's own time off: what's saved, and a form to add more. An Owner decides for the company, so what they save is
 * approved at once (Codex contract, Dec 8, 2026): no Waiting, nothing to withdraw. The server checks the dates, paid time
 * off and overlaps; what it answers is what this page says. */
export function OwnTimeOff({rows,enabled,lang}:{rows:readonly OwnTimeOffRow[]|null;enabled:boolean;lang:PortalLang}){
  const t=OWN_TIME_OFF_COPY[lang],router=useRouter(),id=useId();
  const [open,setOpen]=useState(false),[draft,setDraft]=useState<Draft>(empty),[saving,setSaving]=useState(false);
  const [problem,setProblem]=useState<Problem|null>(null),[saved,setSaved]=useState<string|null>(null),[retrying,setRetrying]=useState(false);
  // The request ID is made once per time off and kept until the server answers, so a retry is the same request.
  const requestId=useRef<string|null>(null),sent=useRef<string|null>(null),addButton=useRef<HTMLButtonElement>(null),firstChoice=useRef<HTMLButtonElement>(null),doneTitle=useRef<HTMLHeadingElement>(null);
  const change=(patch:Partial<Draft>)=>{setDraft(d=>({...d,...patch}));if(!sent.current){requestId.current=null;}setProblem(null);};
  const close=()=>{setOpen(false);setDraft(empty);setProblem(null);requestId.current=null;sent.current=null;requestAnimationFrame(()=>addButton.current?.focus());};
  // A field that needs fixing takes focus, so its error is read with it.
  const refuse=(found:Problem)=>{setProblem(found);requestAnimationFrame(()=>document.querySelector<HTMLElement>('#own-time-off-form [aria-invalid="true"]')?.focus());};
  async function save(event:FormEvent){
    event.preventDefault();if(saving)return;
    const d=draft,e=t.errors;
    if(!isValidIsoDate(d.startDate)){refuse({field:'startDate',message:d.partial?e.chooseDate:e.chooseStart,tone:'red'});return;}
    if(!d.partial&&!isValidIsoDate(d.endDate)){refuse({field:'endDate',message:e.chooseEnd,tone:'red'});return;}
    if(!d.partial&&d.endDate<d.startDate){refuse({field:'endDate',message:e.endAfterStart,tone:'red'});return;}
    if(d.partial&&!(d.startTime&&d.endTime&&(d.endTime==='24:00'||d.startTime<d.endTime))){refuse({field:'endTime',message:e.endTime,tone:'red'});return;}
    requestId.current??=crypto.randomUUID();
    const command=parsePlanningCommand({kind:'request',requestId:requestId.current,startDate:d.startDate,endDate:d.partial?d.startDate:d.endDate,
      startTime:d.partial?d.startTime:null,endTime:d.partial?d.endTime:null,note:d.note.trim()});
    if(!command||command.kind!=="request"){setProblem({message:e.invalid,tone:"red"});return;}
    sent.current=requestId.current;setSaving(true);setProblem(null);
    let status:number|null=null,body:unknown=null;
    try{
      const response=await fetch('/api/workforce/leave',{method:'POST',headers:{'Content-Type':'application/json','x-nevora-workforce':'1'},body:JSON.stringify(command),cache:'no-store'});
      status=response.status;body=await response.json().catch(()=>null);
    }catch{status=typeof navigator!=='undefined'&&!navigator.onLine?null:0;}
    setSaving(false);
    const ok=status===200&&!!body&&typeof body==='object'&&(body as {state?:unknown}).state==='saved'&&(body as {requestId?:unknown}).requestId===command.requestId;
    if(ok){
      const dates=ownDates({startDate:d.startDate,endDate:d.partial?d.startDate:d.endDate},lang);
      requestId.current=null;sent.current=null;setOpen(false);setDraft(empty);setSaved(dates);
      requestAnimationFrame(()=>doneTitle.current?.focus());router.refresh();return;
    }
    const found=ownProblem(status,body,t);
    // A refusal ends this request; the next save is a new one. An unanswered one keeps its ID.
    if(found.tone==='red'){requestId.current=null;sent.current=null;}
    setProblem(found);
  }
  async function retryRead(){setRetrying(true);router.refresh();await new Promise(r=>setTimeout(r,600));setRetrying(false);}
  const fieldError=(field:Problem['field'])=>problem?.field===field?{'aria-invalid':true as const,'aria-describedby':`${id}-${field}-error`}:{};
  const errorLine=(field:Problem['field'])=>problem&&problem.field===field?<p className="c-field__error" id={`${id}-${field}-error`} role="alert"><WarningCircleIcon weight="fill" aria-hidden="true"/>{problem.message}</p>:null;
  const list=rows?[...rows].sort((a,b)=>b.startDate.localeCompare(a.startDate)):null;

  return <>
    {saved?<CorpCard as="div"><CorpBody><div className="c-own-off__done" role="status">
      <BDoneMark/><h2 className="c-own-off__done-t" ref={doneTitle} tabIndex={-1}>{t.savedTitle}</h2><p className="c-own-off__done-s">{t.savedLine(saved)}</p>
    </div></CorpBody></CorpCard>:null}
    {!enabled?<CorpCard as="div"><CorpBody><div className="c-own-off__off" role="status"><p className="c-own-off__done-t">{t.turnedOff}</p><p className="c-own-off__done-s">{t.turnedOffLine}</p></div></CorpBody></CorpCard>
    :open?<CorpCard id="own-time-off-form" label={t.formLabel}><CorpBody>
      <form className="c-own-off__form" noValidate onSubmit={save} aria-busy={saving||undefined}>
        <fieldset className="c-own-off__fields" disabled={saving}>
          <legend className="c-sr">{t.formLabel}</legend>
          <div className="c-seg c-own-off__seg" role="group" aria-label={t.howLong}>
            <button ref={firstChoice} type="button" aria-pressed={!draft.partial} onClick={()=>change({partial:false})}>{t.allDay}</button>
            <button type="button" aria-pressed={draft.partial} onClick={()=>change({partial:true})}>{t.partOfDay}</button>
          </div>
          {draft.partial?<>
            <div className="c-field"><label className="c-field__label" htmlFor={`${id}-date`}>{t.date}</label>
              <input className="c-in" id={`${id}-date`} type="date" value={draft.startDate} onChange={e=>change({startDate:e.target.value})} required {...fieldError('startDate')}/>{errorLine('startDate')}</div>
            <div className="c-own-off__pair">
              <div className="c-field"><label className="c-field__label" htmlFor={`${id}-start`}>{t.start}</label>
                <input className="c-in" id={`${id}-start`} type="time" value={draft.startTime} onChange={e=>change({startTime:e.target.value})} required/></div>
              <div className="c-field"><label className="c-field__label" htmlFor={`${id}-end`}>{t.end}</label>
                <input className="c-in" id={`${id}-end`} type="time" value={draft.endTime==='24:00'?'00:00':draft.endTime} onChange={e=>change({endTime:e.target.value==='00:00'?'24:00':e.target.value})} required {...fieldError('endTime')}/></div>
            </div>{errorLine('endTime')}
          </>:<div className="c-own-off__pair">
            <div className="c-field"><label className="c-field__label" htmlFor={`${id}-from`}>{t.from}</label>
              <input className="c-in" id={`${id}-from`} type="date" value={draft.startDate} onChange={e=>change({startDate:e.target.value,endDate:!draft.endDate||draft.endDate<e.target.value?e.target.value:draft.endDate})} required {...fieldError('startDate')}/>{errorLine('startDate')}</div>
            <div className="c-field"><label className="c-field__label" htmlFor={`${id}-to`}>{t.to}</label>
              <input className="c-in" id={`${id}-to`} type="date" min={draft.startDate||undefined} value={draft.endDate} onChange={e=>change({endDate:e.target.value})} required {...fieldError('endDate')}/>{errorLine('endDate')}</div>
          </div>}
          <div className="c-field"><label className="c-field__label" htmlFor={`${id}-note`}>{t.note} <span className="c-own-off__opt">{t.optional}</span></label>
            <textarea className="c-in" id={`${id}-note`} rows={3} maxLength={250} autoComplete="off" value={draft.note} onChange={e=>change({note:e.target.value})}/></div>
        </fieldset>
        {problem&&!problem.field?<p className="c-field__error c-own-off__problem" data-tone={problem.tone} role={problem.tone==='red'?'alert':'status'}><WarningCircleIcon weight="fill" aria-hidden="true"/>{problem.message}</p>:null}
        <div className="c-own-off__actions">
          <button className="c-btn" type="submit" aria-busy={saving||undefined} disabled={saving}><BBusyLabel busy={saving} busyLabel={t.saving}>{t.save}</BBusyLabel></button>
          <button className="c-btn c-btn--secondary" type="button" disabled={saving} onClick={close}>{t.cancel}</button>
        </div>
        <p className="c-own-off__meta">{t.saveLine}</p>
      </form>
    </CorpBody></CorpCard>
    :<div className="c-own-off__add"><button ref={addButton} className="c-btn" type="button" onClick={()=>{setOpen(true);setSaved(null);requestAnimationFrame(()=>firstChoice.current?.focus());}}><PlusIcon weight="bold" aria-hidden="true"/>{t.add}</button><p className="c-own-off__meta c-own-off__phone-note">{t.lead}</p></div>}
    {list===null?<CorpCard as="div"><CorpBody><BState kind="failed" title={t.failedTitle} line={t.failedLine} action={{label:t.tryAgain,onClick:retryRead,busy:retrying}}/></CorpBody></CorpCard>
    :list.length?<CorpCard id="own-time-off-saved" label={t.saved} count={list.length}><CorpRows label={t.saved}>
      {list.map(row=><li key={row.id}><div className="c-row" id={`own-time-off-${row.id}`}>
        <span className="c-row__main"><span className="c-row__title">{ownDates(row,lang)}</span>
          <span className="c-row__detail"><span>{ownDetail(row,t,lang)}</span></span>
          {row.reason?<span className="c-row__detail c-own-off__note"><span>{row.reason}</span></span>:null}</span>
      </div></li>)}
    </CorpRows></CorpCard>
    :enabled?<CorpCard as="div"><CorpBody><BState kind="empty" silent title={t.emptyTitle} line={t.emptyLine}/></CorpBody></CorpCard>:null}
  </>;
}
