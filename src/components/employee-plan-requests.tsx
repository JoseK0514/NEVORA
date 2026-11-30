'use client';

import {useRef,useState} from 'react';
import {formatTimeRange} from '@/lib/date-utils';
import {useRouter} from 'next/navigation';
import {changePlanRequestAction} from '@/app/app/schedule/build-week/actions';
import type {readOwnPlanRequests} from '@/lib/data/schedule-plan-requests.server';
import {CorpBody,CorpButton,CorpCard,CorpPill,CorpTime} from './corp/corp';
import styles from './build-week.module.css';

type Request = Awaited<ReturnType<typeof readOwnPlanRequests>>[number];

const text={
  en:{available:'Available to request',history:'My requests',intro:'Choose a shift you can work. After an Owner or Manager approves it, it will appear on your schedule when published.',
    none:'There are no shifts available to request right now.',pending:'Requested',selected:'Selected · waiting for publication',
    published:'Scheduled',filled:'Shift filled',closed:'Shift no longer available',withdrawn:'Withdrawn',
    request:'Request shift',withdraw:'Withdraw request',busy:'Saving…',requested:'Request sent.',withdrew:'Request withdrawn.',
    changed:'This opening changed. Check its current status.',failed:'Couldn’t confirm the change. Check its status before trying again.',
    blocked:'This shift conflicts with your schedule or availability.'},
  es:{available:'Turnos disponibles',history:'Mis solicitudes',intro:'Elige un turno que puedas trabajar. Cuando un dueño o gerente lo apruebe y publique el horario, verás el turno en tu horario.',
    none:'Ahora mismo no hay turnos disponibles para solicitar.',pending:'Solicitado',selected:'Seleccionado · pendiente de publicación',
    published:'En el horario',filled:'Turno cubierto',closed:'El turno ya no está disponible',withdrawn:'Retirada',
    request:'Solicitar turno',withdraw:'Retirar solicitud',busy:'Guardando…',requested:'Se envió la solicitud.',withdrew:'Se retiró la solicitud.',
    changed:'Este turno cambió. Revisa su estado.',failed:'No se pudo confirmar el cambio. Revisa su estado antes de volver a intentar.',
    blocked:'Este turno coincide con otro turno o se sale de tu disponibilidad.'},
} as const;

type Language=keyof typeof text;

function RequestRow({row,lang,intakeOpen,onSaved}:{row:Request;lang:Language;intakeOpen:boolean;onSaved:(message:string)=>void}) {
  const router=useRouter(),w=text[lang];
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const inFlight=useRef(false);
  const day=new Intl.DateTimeFormat(lang==='es'?'es-PR':'en-US',{
    weekday:'short',month:'short',day:'numeric',timeZone:'UTC',
  }).format(new Date(row.date+'T12:00:00Z'));
  const actionable=row.state==='REQUESTS'&&row.requestable;
  const status=row.requestState==='APPROVED'?(row.published?w.published:row.assignmentExists?w.selected:w.closed)
    : row.requestState==='PENDING'?w.pending
    : row.requestState==='FILLED'?w.filled:row.requestState==='CLOSED'?w.closed:row.requestState==='WITHDRAWN'?w.withdrawn:null;
  const operation=row.requestState==='PENDING'?'WITHDRAW':actionable&&intakeOpen&&(!row.requestState||row.requestState==='WITHDRAWN')?'REQUEST':null;
  async function update() {
    if (!operation||inFlight.current) return;
    inFlight.current=true;
    setBusy(true);
    setError('');
    try {
      const result=await changePlanRequestAction(row.id,operation);
      if (result.status==='saved') {
        onSaved(operation==='REQUEST'?w.requested:w.withdrew);
        router.refresh();
      } else {
        setError(result.code==='changed'?w.changed:result.code==='invalid'?w.blocked:w.failed);
        if (result.code==='changed') router.refresh();
      }
    } catch {
      setError(w.failed);
    } finally {
      inFlight.current=false;
      setBusy(false);
    }
  }

  return <li className={styles.row} aria-busy={busy||undefined}>
    <div className={styles.rowHeading}>
      <strong>{day} · <CorpTime lang={lang}>{formatTimeRange(row.startTime,row.endTime)}</CorpTime></strong>
      {status?<CorpPill tone={row.published?'green':'neutral'}><span className={styles.statusLabel}>{status}</span></CorpPill>:null}
    </div>
    <span>{[row.place,row.position].filter(Boolean).join(' · ')}</span>
    {operation?<div className={styles.actions}>
      <CorpButton type="button" kind={operation==='WITHDRAW'?'secondary':undefined} disabled={busy}
        onClick={()=>void update()}>{busy?w.busy:operation==='WITHDRAW'?w.withdraw:w.request}</CorpButton>
    </div>:null}
    {error?<p role="alert">{error}</p>:null}
  </li>;
}

export function EmployeePlanRequests({requests,intakeOpen,lang}:{requests:Request[];intakeOpen:boolean;lang:Language}) {
  const w=text[lang], [message,setMessage]=useState('');
  const available=requests.filter(row=>!row.requestState), history=requests.filter(row=>row.requestState);
  return <>
    <p className={styles.quiet} role="status">{message}</p>
    <CorpCard label={w.available}><CorpBody>
      {available.length?<><p className={styles.quiet}>{w.intro}</p>
        <ul className={styles.list}>{available.map(row=><RequestRow key={row.id} row={row} intakeOpen={intakeOpen} lang={lang} onSaved={setMessage}/>)}</ul></>
        :<p className={styles.quiet}>{w.none}</p>}
    </CorpBody></CorpCard>
    {history.length?<CorpCard label={w.history}><CorpBody>
      <ul className={styles.list}>{history.map(row=><RequestRow key={row.id} row={row} intakeOpen={intakeOpen} lang={lang} onSaved={setMessage}/>)}</ul>
    </CorpBody></CorpCard>:null}
  </>;
}
