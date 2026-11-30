'use client';

import {useId,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {assignPlanOpeningAction,movePlanOpeningAction} from '@/app/app/schedule/build-week/actions';
import type {PlanOpening} from '@/lib/data/build-week.server';
import type {PlanApplicant,PlanPerson} from '@/lib/data/schedule-plan-requests.server';
import {CorpBody,CorpButton,CorpCard,CorpField,CorpPill,CorpTime} from './corp/corp';
import styles from './build-week.module.css';

const copy = {
  en:{title:'Unassigned shifts',intro:'Assign someone here, or let eligible employees request a spot.',private:'Private draft',
    requests:'Open for requests',assign:'Assign someone',person:'Employee',choose:'Choose someone',approve:'Approve request',
    open:'Open for requests',close:'Close opening',confirmClose:'Close the remaining spots? Pending requests will close too.',
    cancel:'Cancel',save:'Save assignment',saving:'Saving…',saved:'Saved. Publish the schedule when you’re ready to share the assignment.',
    opened:'This opening is available for requests.',closed:'Opening closed.',changed:'This opening changed. Review the latest details.',
    error:'Couldn’t confirm the change. Check this opening before trying again.',warning:'Review schedule warnings',
    confirm:'Assign anyway',blocked:'This assignment conflicts with a scheduling rule. Review their hours or choose someone else.',
    nobody:'No eligible employees at this location.',wait:'No pending requests.',inactive:'Inactive',
    spots:(count:number)=>count===1?'1 spot left':count+' spots left',hours:(value:number)=>value+' projected hours'},
  es:{title:'Turnos sin asignar',intro:'Asigna a alguien o permite que el personal elegible solicite un espacio.',private:'Borrador privado',
    requests:'Abierto para solicitudes',assign:'Asignar a alguien',person:'Empleado',choose:'Elegir a alguien',approve:'Aprobar solicitud',
    open:'Abrir para solicitudes',close:'Cerrar turno',confirmClose:'¿Cerrar los espacios restantes? También se cerrarán las solicitudes pendientes.',
    cancel:'Cancelar',save:'Guardar asignación',saving:'Guardando…',saved:'Se guardó. Publica el horario cuando quieras compartir la asignación.',
    opened:'Ya se pueden solicitar espacios en este turno.',closed:'Se cerró el turno.',changed:'Este turno cambió. Revisa los detalles actualizados.',
    error:'No se pudo confirmar el cambio. Revisa el turno antes de volver a intentar.',warning:'Revisar avisos del horario',
    confirm:'Asignar de todas formas',blocked:'Esta asignación no cumple con una regla del horario. Revisa sus horas o elige a otra persona.',
    nobody:'No hay personal elegible en esta localidad.',wait:'No hay solicitudes pendientes.',inactive:'Inactivo',
    spots:(count:number)=>count===1?'Queda 1 espacio':'Quedan '+count+' espacios',hours:(value:number)=>value+' horas proyectadas'},
} as const;

type Language = keyof typeof copy;

function OpeningRow({opening,people,applicants,position,lang,intakeOpen,onSaved}:{
  opening:PlanOpening;people:PlanPerson[];applicants:PlanApplicant[];position?:string;lang:Language;
  intakeOpen:boolean;onSaved:(message:string)=>void;
}) {
  const w=copy[lang], router=useRouter(), personId=useId();
  const [mode,setMode]=useState<'assign'|'close'|null>(null);
  const [employee,setEmployee]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [warning,setWarning]=useState<{employeeId:string;request:boolean;messages:string[];hours:number[]}>();
  const inFlight=useRef(false);
  const operation=useRef<{id:string;key:string}>(null);
  const origin=useRef<HTMLButtonElement|null>(null);
  const heading=new Intl.DateTimeFormat(lang==='es'?'es-PR':'en-US',{
    weekday:'short',month:'short',day:'numeric',timeZone:'UTC',
  }).format(new Date(opening.date+'T12:00:00Z'));

  function reset() {
    setMode(null);
    setError('');
    setWarning(undefined);
    requestAnimationFrame(()=>origin.current?.focus());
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
        setWarning({employeeId,request,messages:result.messages,hours:result.hours});
      } else if (result.status==='saved') {
        operation.current=null;
        reset();
        onSaved(w.saved);
        router.refresh();
      } else {
        setWarning(undefined);
        setError(result.code==='changed'?w.changed:result.code==='invalid'?(lang==='en'&&result.message?result.message:w.blocked):w.error);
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
        reset();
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

  return <li className={styles.row} aria-busy={busy||undefined}>
    <div className={styles.rowHeading}>
      <div><strong>{heading}</strong>{' · '}<CorpTime start={opening.startTime} end={opening.endTime} lang={lang}/>{position?' · '+position:''}</div>
      <CorpPill tone={opening.state==='REQUESTS'?'green':'neutral'}>{opening.state==='REQUESTS'?w.requests:w.private} · {w.spots(opening.remaining)}</CorpPill>
    </div>
    <div className={styles.actions}>
      <CorpButton type="button" kind="secondary" disabled={busy} onClick={event=>{
        origin.current=event.currentTarget;setWarning(undefined);setMode('assign');
        requestAnimationFrame(()=>document.getElementById(personId)?.focus());
      }}>{w.assign}</CorpButton>
      {opening.state==='PRIVATE'&&intakeOpen&&opening.canOpen?
        <CorpButton type="button" kind="secondary" disabled={busy} onClick={()=>void move('REQUESTS')}>{w.open}</CorpButton>:null}
      <CorpButton type="button" kind="secondary" disabled={busy} onClick={event=>{
        origin.current=event.currentTarget;setWarning(undefined);setMode('close');
      }}>{w.close}</CorpButton>
    </div>
    {mode==='assign'?<form className={styles.stack} onSubmit={event=>{event.preventDefault();void assign(employee,false);}}>
      {people.length?<CorpField label={w.person} htmlFor={personId}>
        <select className="c-in" id={personId} value={employee} required disabled={busy} onChange={event=>{
          setEmployee(event.target.value);setWarning(undefined);
        }}>
          <option value="">{w.choose}</option>
          {people.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
        </select>
      </CorpField>:<p>{w.nobody}</p>}
      <div className={styles.actions}>
        {people.length?<CorpButton type="submit" disabled={!employee||busy}>{w.save}</CorpButton>:null}
        <CorpButton type="button" kind="secondary" disabled={busy} onClick={reset}>{w.cancel}</CorpButton>
      </div>
    </form>:null}
    {mode==='close'?<div className={styles.stack}>
      <p>{w.confirmClose}</p>
      <div className={styles.actions}>
        <CorpButton type="button" disabled={busy} onClick={()=>void move('CLOSED')}>{w.close}</CorpButton>
        <CorpButton type="button" kind="secondary" disabled={busy} onClick={reset}>{w.cancel}</CorpButton>
      </div>
    </div>:null}
    {opening.state==='REQUESTS'?(applicants.length?<ul className={styles.list}>
      {applicants.map(applicant=><li key={applicant.employeeId} className={styles.rowHeading}>
        <span>{applicant.name}{applicant.active?'':' · '+w.inactive}</span>
        <CorpButton type="button" kind="secondary" disabled={busy||!applicant.active}
          aria-label={w.approve+' · '+applicant.name} onClick={event=>{
            origin.current=event.currentTarget;setMode(null);void assign(applicant.employeeId,true);
          }}>{w.approve}</CorpButton>
      </li>)}
    </ul>:<p className={styles.quiet}>{w.wait}</p>):null}
    {warning?<div className={styles.stack} role="group" aria-label={w.warning}>
      <p role="status">{w.warning}{warning.hours.length?' · '+w.hours(warning.hours[0]):''}</p>
      {lang==='en'?<ul>{warning.messages.map((message,index)=><li key={index}>{message}</li>)}</ul>:null}
      <div className={styles.actions}>
        <CorpButton type="button" disabled={busy} onClick={()=>void assign(warning.employeeId,warning.request,true)}>{w.confirm}</CorpButton>
        <CorpButton type="button" kind="secondary" disabled={busy} onClick={reset}>{w.cancel}</CorpButton>
      </div>
    </div>:null}
    {busy?<p role="status">{w.saving}</p>:null}
    {error?<p role="alert">{error}</p>:null}
  </li>;
}

export function PlanOpenings({openings,locations,positions,applicants,people,intakeOpen,lang}:{
  openings:PlanOpening[];locations:{id:string;name:string}[];positions:{id:string;name:string}[];
  applicants:PlanApplicant[];people:PlanPerson[];intakeOpen:boolean;lang:Language;
}) {
  const [message,setMessage]=useState('');
  const w=copy[lang];
  if (!openings.length&&!message) return null;
  return <CorpCard id="week-openings" label={w.title}>
    <CorpBody><div className={styles.stack}>
      <p role="status">{message}</p>
      {openings.length?<p className={styles.quiet}>{w.intro}</p>:null}
      {locations.map(location=>{
        const group=openings.filter(opening=>opening.locationId===location.id);
        if (!group.length) return null;
        return <div className={styles.stack} key={location.id}>
          <h3>{location.name}</h3>
          <ul className={styles.list}>{group.map(opening=><OpeningRow key={opening.id} opening={opening} lang={lang}
            intakeOpen={intakeOpen} position={positions.find(position=>position.id===opening.positionId)?.name}
            applicants={applicants.filter(person=>person.openingId===opening.id)}
            people={people.filter(person=>person.locationIds.includes(location.id)&&(!opening.positionId||person.positionIds.includes(opening.positionId)))}
            onSaved={setMessage}/>)}</ul>
        </div>;
      })}
    </div></CorpBody>
  </CorpCard>;
}
