'use client';

import {useId,useRef,useState} from 'react';
import {addDays,formatTimeRange} from '@/lib/date-utils';
import {useRouter} from 'next/navigation';
import {assignPlanOpeningAction,movePlanOpeningAction} from '@/app/app/schedule/build-week/actions';
import type {PlanOpening} from '@/lib/data/build-week.server';
import type {PlanApplicant,PlanPerson} from '@/lib/data/schedule-plan-requests.server';
import {CorpBody,CorpButton,CorpButtonLink,CorpCard,CorpField,CorpPill,CorpTime} from './corp/corp';
import type {SaturdayCoverageNote} from '@/lib/scheduling/saturday-coverage';
import {BCallout} from './owner-b/b-kit';
import {SchedulePlanSelect} from './schedule-plan-select';
import styles from './build-week.module.css';

const copy = {
  en:{title:'Unassigned shifts',location:'Location for unassigned shifts',empty:'There are no unassigned shifts at this location.',intro:'Assign someone here, or let eligible employees request a spot.',private:'Private draft',
    requests:'Open for requests',assign:'Assign someone',person:'Employee',choose:'Choose someone',approve:'Approve request',
    open:'Open for requests',close:'Close opening',closeSpots:'Close remaining spots',confirmClose:'Close the remaining spots? Pending requests will close too.',
    cancel:'Cancel',save:'Save assignment',saving:'Saving…',saved:'Saved. Publish the schedule when you’re ready to share the assignment.',
    opened:'This opening is available for requests.',closed:'Opening closed.',changed:'This opening changed. Review the latest details.',
    error:'Couldn’t confirm the change. Check this opening before trying again.',warning:'Review schedule warnings',
    confirm:'Assign anyway',blocked:'This assignment conflicts with a scheduling rule. Review their hours or choose someone else.',
    overtime:'This adds projected overtime.',target:'This exceeds the employee’s target hours.', preference:'This is outside their preferred hours.',usual:'This week’s availability wasn’t confirmed. NEVORA used their usual hours.',
    rest:(end:string,start:string,gap:string,limit:string)=>'The shifts leave '+gap+' of rest from '+end+' to '+start+'. The minimum is '+limit+'. Choose someone else or change the shift hours.',
    saturday:'Saturday needs coverage',findCover:'Find cover',
    morePeople:(count:number)=>count+' more',
    saturdayHistory:(date:string)=>'Requested other shifts this week. No Saturday request yet. No assignment on '+date+'.',
    nobody:'No eligible employees at this location.',wait:'No pending requests.',inactive:'Inactive',
    approvalBlockers:{EMPLOYEE_INACTIVE:'This employee can’t be assigned to this opening.',
      LOCATION_NOT_ELIGIBLE:'This employee is no longer eligible at this location.',
      POSITION_INELIGIBLE:'This employee no longer qualifies for this position.'},
    spots:(count:number)=>count===1?'1 spot left':count+' spots left',hours:(value:number)=>new Intl.NumberFormat('en-US').format(value)+' projected hours'},
  es:{title:'Turnos sin asignar',location:'Localidad de los turnos sin asignar',empty:'No hay turnos sin asignar en esta localidad.',intro:'Asigna a alguien o permite que el personal elegible solicite un espacio.',private:'Borrador privado',
    requests:'Abierto para solicitudes',assign:'Asignar a alguien',person:'Empleado',choose:'Elegir a alguien',approve:'Aprobar solicitud',
    open:'Abrir para solicitudes',close:'Cerrar turno',closeSpots:'Cerrar espacios restantes',confirmClose:'¿Cerrar los espacios restantes? También se cerrarán las solicitudes pendientes.',
    cancel:'Cancelar',save:'Guardar asignación',saving:'Guardando…',saved:'Se guardó. Publica el horario cuando quieras compartir la asignación.',
    opened:'Ya se pueden solicitar espacios en este turno.',closed:'Se cerró el turno.',changed:'Este turno cambió. Revisa los detalles actualizados.',
    error:'No se pudo confirmar el cambio. Revisa el turno antes de volver a intentar.',warning:'Revisar avisos del horario',
    confirm:'Asignar de todas formas',blocked:'Esta asignación no cumple con una regla del horario. Revisa sus horas o elige a otra persona.',
    overtime:'Este turno añade horas extra proyectadas.',target:'Este turno supera las horas previstas del empleado.',preference:'Este turno se sale de sus horas preferidas.',usual:'No se confirmó la disponibilidad de esta semana. NEVORA usó sus horas habituales.',
    rest:(end:string,start:string,gap:string,limit:string)=>'Hay '+gap+' de descanso entre '+end+' y '+start+'. El mínimo es de '+limit+'. Elige a otra persona o cambia las horas del turno.',
    saturday:'Falta cubrir el sábado',findCover:'Buscar cobertura',
    morePeople:(count:number)=>count===1?'1 persona más':count+' personas más',
    saturdayHistory:(date:string)=>'Otros turnos solicitados esta semana. Sin solicitud para el sábado ni turno asignado el '+date+'.',
    nobody:'No hay personal elegible en esta localidad.',wait:'No hay solicitudes pendientes.',inactive:'Inactivo',
    approvalBlockers:{EMPLOYEE_INACTIVE:'No se puede asignar a esta persona a este turno.',
      LOCATION_NOT_ELIGIBLE:'Esta persona ya no puede trabajar en esta localidad.',
      POSITION_INELIGIBLE:'Esta persona ya no cumple con los requisitos del puesto.'},
    spots:(count:number)=>count===1?'Queda 1 espacio':'Quedan '+count+' espacios',hours:(value:number)=>new Intl.NumberFormat('es-PR').format(value)+' horas proyectadas'},
} as const;

type Language = keyof typeof copy;

function OpeningRow({opening,people,applicants,position,lang,intakeOpen,canPublish,saturdayNote,onSaved}:{
  opening:PlanOpening;people:PlanPerson[];applicants:PlanApplicant[];position?:string;lang:Language;
  intakeOpen:boolean;canPublish:boolean;saturdayNote?:SaturdayCoverageNote;onSaved:(message:string)=>void;
}) {
  const w=copy[lang], router=useRouter(), personId=useId();
  const [mode,setMode]=useState<'assign'|'close'|null>(null);
  const [employee,setEmployee]=useState('');
  const [posted,setPosted]=useState(false);
  const state=posted?'REQUESTS':opening.state;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [warning,setWarning]=useState<{employeeId:string;request:boolean;messages:string[];codes:string[];hours:number[]}>();
  const inFlight=useRef(false);
  const operation=useRef<{id:string;key:string}>(null);
  const origin=useRef<HTMLButtonElement|null>(null);
  const closeQuestion=useRef<HTMLParagraphElement>(null);
  const closeId=personId+'-close';
  const errorId=personId+'-error';
  const heading=new Intl.DateTimeFormat(lang==='es'?'es-PR':'en-US',{
    weekday:'short',month:'short',day:'numeric',timeZone:'UTC',
  }).format(new Date(opening.date+'T12:00:00Z'));

  function reset(restoreFocus=true) {
    setMode(null);
    setError('');
    setWarning(undefined);
    if (restoreFocus) requestAnimationFrame(()=>origin.current?.focus());
  }

  async function assign(employeeId:string,request:boolean,confirm=false) {
    if (inFlight.current||!employeeId) return;
    const key=employeeId+':'+request;
    if (operation.current?.key!==key) operation.current={id:crypto.randomUUID(),key};
    inFlight.current=true;
    setBusy(true);
    setError('');
    try {
      const result=await assignPlanOpeningAction(opening.id,employeeId,operation.current.id,request,confirm);
      if (result.status==='warnings') {
        setWarning({employeeId,request,messages:result.messages,codes:result.codes,hours:result.hours});
      } else if (result.status==='saved') {
        operation.current=null;
        reset(false);
        onSaved(w.saved);
        router.refresh();
      } else {
        setWarning(undefined);
        const details=result.details;
        if (result.issue==='MIN_REST' && typeof details?.actualRestMinutes==='number' && typeof details.requiredRestMinutes==='number'
          && typeof details.previousEndLocal==='string' && typeof details.nextStartLocal==='string') {
          const formatter=new Intl.DateTimeFormat(lang==='es'?'es-PR':'en-US',{weekday:'short',hour:'numeric',minute:'2-digit',timeZone:'UTC'});
          const duration=(minutes:number)=>Math.floor(minutes/60)+' h'+(minutes%60?' '+minutes%60+' min':'');
          setError(w.rest(formatter.format(new Date(details.previousEndLocal+'Z')),formatter.format(new Date(details.nextStartLocal+'Z')),
            duration(details.actualRestMinutes),duration(details.requiredRestMinutes)));
        } else setError(result.code==='changed'?w.changed:result.code==='invalid'?(lang==='en'&&result.message?result.message:w.blocked):w.error);
        if (result.code==='changed') router.refresh();
      }
    } catch {
      setError(w.error);
    } finally {
      inFlight.current=false;
      setBusy(false);
    }
  }

  async function move(state:'REQUESTS'|'CLOSED') {
    if (inFlight.current) return;
    inFlight.current=true;
    setBusy(true);
    setError('');
    try {
      const result=await movePlanOpeningAction(opening.id,state);
      if (result.status==='saved') {
        if (state==='REQUESTS') setPosted(true);
        reset(false);
        onSaved(state==='REQUESTS'?w.opened:w.closed);
        router.refresh();
      } else {
        setError(result.code==='changed'?w.changed:w.error);
        if (result.code==='changed') router.refresh();
      }
    } catch {
      setError(w.error);
    } finally {
      inFlight.current=false;
      setBusy(false);
    }
  }

  function openAssignment(event:React.MouseEvent<HTMLButtonElement>) {
    origin.current=event.currentTarget;
    setWarning(undefined);
    setMode('assign');
    requestAnimationFrame(()=>document.getElementById(personId)?.focus());
  }

  const coverage=saturdayNote?.people;
  const locale=lang==='es'?'es-PR':'en-US';
  const names=coverage?.slice(0,3).map(person=>person.name)??[];
  if(coverage&&coverage.length>names.length)names.push(w.morePeople(coverage.length-names.length));
  const suggested=new Set(coverage?.map(person=>person.id));
  const assignmentOptions=coverage?[
    ...people.filter(person=>suggested.has(person.id)),
    ...people.filter(person=>!suggested.has(person.id)),
  ]:people;
  const previousSaturday=coverage?new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',timeZone:'UTC'}).format(
    new Date(addDays(opening.week,-2)+'T12:00:00Z'),
  ):'';

  return <li><div className={`${styles.row} ${styles.openingDetails}`}>
    <div className={styles.rowHeading}>
      <div><strong>{heading}</strong>{' · '}<CorpTime lang={lang}>{formatTimeRange(opening.startTime,opening.endTime)}</CorpTime>{position?' · '+position:''}</div>
      <CorpPill tone={state==='REQUESTS'?'green':'neutral'}><span className={styles.statusLabel}>{state==='REQUESTS'?w.requests:w.private} · {w.spots(opening.remaining)}</span></CorpPill>
    </div>
    {coverage?<BCallout tone="teal" title={w.saturday}>
      <p><strong>{new Intl.ListFormat(locale).format(names)}</strong></p>
      <p>{w.saturdayHistory(previousSaturday)}</p>
    </BCallout>:null}
    <div className={styles.actions}>
      <CorpButton type="button" kind={coverage?'primary':'secondary'} disabled={busy} onClick={openAssignment}>
        {coverage?w.findCover:w.assign}
      </CorpButton>
      {state==='PRIVATE'&&intakeOpen&&canPublish&&opening.canOpen?
        <CorpButton type="button" kind="secondary" disabled={busy} onClick={()=>void move('REQUESTS')}>{w.open}</CorpButton>:null}
      {state==='PRIVATE'||canPublish?<CorpButton type="button" kind="secondary" disabled={busy} onClick={event=>{
        origin.current=event.currentTarget;setWarning(undefined);setMode('close');
        requestAnimationFrame(()=>closeQuestion.current?.focus());
      }}>{w.close}</CorpButton>:null}
    </div>
    {mode==='assign'?<form className={styles.stack} onSubmit={event=>{event.preventDefault();void assign(employee,false);}}>
      {people.length?<CorpField label={w.person} htmlFor={personId}>
        <SchedulePlanSelect id={personId} value={employee} required disabled={busy} invalid={error?true:undefined}
          describedBy={error?errorId:undefined}
          onChange={value=>{setEmployee(value);setWarning(undefined);}}
          options={[{value:'',label:w.choose},...assignmentOptions.map(person=>({value:person.id,label:person.name}))]}/>
      </CorpField>:<p>{w.nobody}</p>}
      <div className={styles.actions}>
        {people.length?<CorpButton type="submit" disabled={busy}>{w.save}</CorpButton>:null}
        <CorpButton type="button" kind="secondary" disabled={busy} onClick={()=>reset()}>{w.cancel}</CorpButton>
      </div>
    </form>:null}
    {mode==='close'?<div className={styles.stack} role="group" aria-labelledby={closeId}
      onKeyDown={event=>{if (event.key==='Escape'&&!busy) {event.stopPropagation();reset();}}}>
      <p id={closeId} ref={closeQuestion} tabIndex={-1}>{w.confirmClose}</p>
      <div className={styles.actions}>
        <CorpButton type="button" kind="danger" disabled={busy} onClick={()=>void move('CLOSED')}>{w.closeSpots}</CorpButton>
        <CorpButton type="button" kind="secondary" disabled={busy} onClick={()=>reset()}>{w.cancel}</CorpButton>
      </div>
    </div>:null}
    {state==='REQUESTS'?(applicants.length?<ul className={styles.applicants}>
      {applicants.map(applicant=><li key={applicant.employeeId} className={styles.rowHeading}>
        <div>
          <span>{applicant.name}</span>
          {applicant.approvalBlocker ? <p className={styles.quiet}>{w.approvalBlockers[applicant.approvalBlocker]}</p>
            : applicant.active ? null : <p className={styles.quiet}>{w.inactive}</p>}
        </div>
        <CorpButton type="button" kind="secondary" disabled={busy||!applicant.active||!!applicant.approvalBlocker||!canPublish}
          aria-label={w.approve+' · '+applicant.name} onClick={event=>{
            origin.current=event.currentTarget;setMode(null);void assign(applicant.employeeId,true);
          }}>{w.approve}</CorpButton>
      </li>)}
    </ul>:<p className={styles.quiet}>{w.wait}</p>):null}
    {warning?<div className={styles.stack} role="group" aria-label={w.warning}>
      <p role="status">{w.warning}{warning.hours.length?' · '+w.hours(warning.hours[0]):''}</p>
      <ul>{warning.codes.map((code,index)=><li key={index}>{code==='PROJECTED_OVERTIME_REVIEW'?w.overtime:
        code==='TARGET_HOURS_EXCEEDED'?w.target:code==='PREFERENCE_NOT_MET'?w.preference:code==='AVAILABILITY_NOT_SUBMITTED'?w.usual:lang==='en'?warning.messages[index]:w.warning}</li>)}</ul>
      <div className={styles.actions}>
        <CorpButton type="button" disabled={busy} onClick={()=>void assign(warning.employeeId,warning.request,true)}>{w.confirm}</CorpButton>
        <CorpButton type="button" kind="secondary" disabled={busy} onClick={()=>reset()}>{w.cancel}</CorpButton>
      </div>
    </div>:null}
    <p role="status" className={busy?undefined:'c-sr'}>{busy?w.saving:''}</p>
    <p id={errorId} role="alert" className={error?styles.feedback:'c-sr'}>{error}</p>
  </div></li>;
}

export function PlanOpenings({openings,locations,positions,applicants,people,intakeOpen,lang,preferredLocation,publishLocations,saturdayNotes=[],editPlan}:{
  openings:PlanOpening[];locations:{id:string;name:string}[];positions:{id:string;name:string}[];
  applicants:PlanApplicant[];people:PlanPerson[];intakeOpen:boolean;lang:Language;
  preferredLocation?:string;publishLocations:string[];saturdayNotes?:SaturdayCoverageNote[];editPlan:{href:string;label:string;drafts:Record<string,string>;draftLabel:string};
}) {
  const [message,setMessage]=useState('');
  const confirmation=useRef<HTMLParagraphElement>(null);
  const [selection,setSelection]=useState(preferredLocation??'');
  const locationField=useId();
  const w=copy[lang];
  const selected=locations.find(location=>location.id===selection)??locations.find(location=>openings.some(opening=>opening.locationId===location.id));
  const group=openings.filter(opening=>opening.locationId===selected?.id);
  const editHref=selected&&editPlan.drafts[selected.id];
  const canPublish=!!selected&&publishLocations.includes(selected.id);

  function showConfirmation(nextMessage:string) {
    setMessage(nextMessage);
    requestAnimationFrame(()=>confirmation.current?.focus());
  }

  return <CorpCard id="week-openings" ariaLabel={w.title}>
    <CorpBody><div className={styles.stack}>
      <p ref={confirmation} role="status" aria-atomic="true" tabIndex={-1} className={message?styles.confirmation:"c-sr"}>{message}</p>
      {openings.length?<p className={styles.quiet}>{w.intro}</p>:null}
      {selected&&locations.length>1?<CorpField label={w.location} htmlFor={locationField}>
        <SchedulePlanSelect id={locationField} value={selected.id} onChange={setSelection}
          options={locations.map(location=>({value:location.id,label:location.name}))}/>
      </CorpField>:null}
      {group.length?<ul className={styles.list}>{group.map(opening=><OpeningRow key={opening.id} opening={opening} lang={lang}
        intakeOpen={intakeOpen} canPublish={canPublish} position={positions.find(position=>position.id===opening.positionId)?.name}
        applicants={applicants.filter(person=>person.openingId===opening.id)}
        people={people.filter(person=>person.locationIds.includes(opening.locationId)&&(!opening.positionId||person.positionIds.includes(opening.positionId)))}
        saturdayNote={saturdayNotes.find(note=>note.openingId===opening.id)} onSaved={showConfirmation}/>)}</ul>:<p>{w.empty}</p>}
      <div className={styles.actions}><CorpButtonLink href={editHref||editPlan.href} kind="secondary">{editHref?editPlan.draftLabel:editPlan.label}</CorpButtonLink></div>
    </div></CorpBody>
  </CorpCard>;
}
