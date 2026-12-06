'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {
  CorpBody,CorpButton,CorpButtonLink,CorpCard,CorpField,CorpTime,
} from '@/components/corp/corp';
import {BCallout} from '@/components/owner-b/b-kit';
import {reviewBuildWeekAction,saveBuildWeekAction} from '@/app/app/schedule/build-week/actions';
import {addDays,formatTimeRange} from '@/lib/date-utils';
import {expandWeekPattern,shiftPeopleLimit,type BuildWeekPattern,type BuildWeekRow,type BuildWeekReviewRow} from '@/lib/scheduling/build-week';
import type {BuildReviewResult,BuildSaveResult} from '@/lib/data/build-week.server';
import {rosterHref} from '@/lib/scheduling/roster-return';
import {SchedulePlanSelect} from './schedule-plan-select';
import styles from './build-week.module.css';

type Item={id:string;name:string};
export type BuildWeekSeeds=Record<string,BuildWeekPattern[]>;
const empty=():BuildWeekPattern=>({days:[0,1,2,3,4],startTime:'',endTime:'',positionId:null,people:1});
const weekdays=[0,1,2,3,4],weekend=[5,6];
const same=(a:number[],b:number[])=>a.length===b.length&&a.every(day=>b.includes(day));
const intlDate=(lang:string,date:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(
  lang==='es'?'es-PR':'en-US',{...options,timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));

const words={
  en:{
    location:'Location',shift:'Shift',newShift:'Add another shift',remove:'Remove row',
    days:'Days',wd:'Weekdays',we:'Weekend',specific:'Specific days',start:'Start',end:'End',
    nextDay:'Ends the next day',allDay:'All day · ends at midnight the next day',position:'Position (optional)',noPosition:'Any position',people:'People needed',
    override:'Change one day',whichDay:'Day to change',split:'Edit this day separately',
    copy:'Apply to other locations',which:'Shifts to copy',whole:'Full week',copyButton:'Apply to selected locations',
    savedHours:'Use saved shift times',previous:'Start from last week',merge:'Adds these hours to what you’ve entered.',
    review:'Review week',reviewing:'Checking…',edit:'Edit plan',save:'Save draft',saving:'Saving…',return:'Back to Schedule',
    reviewTitle:'Review by location',removeSpots:(n:number)=>n===1?'Remove 1 open spot':'Remove '+n+' open spots',
    removedSpots:(n:number)=>n===1?'Removed 1 open spot':'Removed '+n+' open spots',fixBeforeSave:'Resolve the marked items above to save this plan.',drafts:'Draft openings',privateHelp:'Unassigned shifts stay private until you open them for requests. Assignments are shared when you publish.',
    copied:'Hours copied.',loaded:'Hours added.',picked:(count:number)=>count===1?'1 location in this plan':count+' locations in this plan',
    added:(count:number)=>count===0?'No new openings to add':count===1?'1 opening to add':count+' openings to add',
    saved:(count:number)=>count===0?'No new openings needed':count===1?'1 draft opening saved':count+' draft openings saved',
    count:(r:BuildWeekReviewRow)=>[r.people+' needed',r.assigned?r.assigned+' assigned':'',r.private?r.private+' private':'',r.requests?r.requests+' open for requests':''].filter(Boolean).join(' · '),
    excess:(n:number)=>n+' more than planned. Existing shifts are kept.',
    inactive:(n:number)=>n+' inactive assignees. Check these shifts in Schedule.',
    outside:'Existing shifts outside these hours are kept.',viewDay:'View day in Schedule (opens in a new tab)',openings:'Manage openings',noLocations:'Add a location in Settings to build a week.',
    editScope:'Edit unassigned spots in this private draft.', draftChanged:'The saved draft changed. Reload it to see the latest spots.',
    reloadDraft:'Reload saved draft', spots:'Unassigned spots', saveChanges:'Save changes', updatedDraft:'Draft updated', oldSpots:'Spots to remove', spotLimit:'Up to 40 spots per shift.',
    changed:'The schedule changed. Your entries are still here. Review the week again.',
    limit:'Keep the total at 40 open spots or fewer for each location, date, position and time, including spots open for requests.',
    invalid:'Check each shift’s days, hours, and number of people.',
    duplicate:'Two rows have the same hours, day, and position. Set the number of people in one row.',
    denied:'You no longer have access to one of these locations.',
    unavailable:'The plan couldn’t be confirmed. Try again.',
    locationProblem:'This location is no longer active.',
    positionProblem:'Choose an active position.',
    archivedProblem:'This location’s schedule is archived.',
    timeProblem:'Check the start and end times in this business time zone.',
  },
  es:{
    location:'Localidad',shift:'Turno',newShift:'Añadir otro turno',remove:'Quitar fila',
    days:'Días',wd:'Días de semana',we:'Fin de semana',specific:'Días específicos',start:'Inicio',end:'Fin',
    nextDay:'Termina al día siguiente',allDay:'Todo el día · termina a medianoche del día siguiente',position:'Puesto (opcional)',noPosition:'Cualquier puesto',people:'Personas necesarias',
    override:'Cambiar un día',whichDay:'Día para cambiar',split:'Editar este día por separado',
    copy:'Aplicar en otras localidades',which:'Turnos que se copiarán',whole:'Semana completa',copyButton:'Aplicar en las localidades seleccionadas',
    savedHours:'Usar horas de turno guardadas',previous:'Empezar con la semana pasada',merge:'Añade estas horas a las que ingresaste.',
    review:'Revisar semana',reviewing:'Verificando…',edit:'Editar plan',save:'Guardar borrador',saving:'Guardando…',return:'Volver al horario',
    reviewTitle:'Revisar por localidad',removeSpots:(n:number)=>n===1?'Quitar 1 espacio disponible':'Quitar '+n+' espacios disponibles',
    removedSpots:(n:number)=>n===1?'Se quitó 1 espacio disponible':'Se quitaron '+n+' espacios disponibles',fixBeforeSave:'Corrige los puntos marcados arriba para guardar el plan.',drafts:'Turnos en borrador',privateHelp:'Los turnos sin asignar son privados hasta que los abras para solicitudes. Las asignaciones se comparten al publicar el horario.',
    copied:'Horas copiadas.',loaded:'Horas añadidas.',picked:(count:number)=>count===1?'1 localidad en el plan':count+' localidades en el plan',
    added:(count:number)=>count===0?'No hay turnos nuevos por añadir':count===1?'1 turno por añadir':count+' turnos por añadir',
    saved:(count:number)=>count===0?'El plan no necesita más turnos':count===1?'1 turno guardado en borrador':count+' turnos guardados en borrador',
    count:(r:BuildWeekReviewRow)=>[r.people+' necesarios',r.assigned?r.assigned+' asignados':'',r.private?r.private+' privados':'',r.requests?r.requests+' abiertos':''].filter(Boolean).join(' · '),
    excess:(n:number)=>n+' más de lo previsto. Los turnos se mantienen.',
    inactive:(n:number)=>n+' personas asignadas están inactivas. Revisa sus turnos en el horario.',
    outside:'Se mantienen los turnos fuera de estas horas.',viewDay:'Ver día en el horario (abre en otra pestaña)',openings:'Administrar turnos',noLocations:'Añade una localidad en Ajustes para planificar la semana.',
    editScope:'Edita los espacios sin asignar en este borrador privado.', draftChanged:'El borrador cambió. Vuelve a cargarlo para ver los espacios actuales.',
    reloadDraft:'Volver a cargar el borrador', spots:'Espacios sin asignar', saveChanges:'Guardar cambios', updatedDraft:'Borrador actualizado', oldSpots:'Espacios que se quitarán', spotLimit:'Hasta 40 espacios por turno.',
    changed:'El horario cambió. Tus datos siguen aquí. Revisa la semana de nuevo.',
    limit:'Mantén un máximo de 40 espacios disponibles por localidad, fecha, puesto y horario, incluidos los abiertos para solicitudes.',
    invalid:'Revisa los días, las horas y la cantidad de personas de cada turno.',
    duplicate:'Dos filas tienen las mismas horas, día y puesto. Indica la cantidad de personas en una sola fila.',
    denied:'Ya no tienes acceso a una de estas localidades.',
    unavailable:'No pudimos confirmar el plan. Inténtalo de nuevo.',
    locationProblem:'Esta localidad ya no está activa.',
    positionProblem:'Elige un puesto activo.',
    archivedProblem:'El horario de esta localidad está archivado.',
    timeProblem:'Revisa las horas de inicio y fin en la zona horaria de la empresa.',
  },
};

type Draft=Record<string,BuildWeekPattern[]>;
/** Copy exact days only once. Existing target terms and one-day overrides win. */
function merge(target:BuildWeekPattern[],source:BuildWeekPattern[]) {
  const next=[...target.filter(row=>row.startTime||row.endTime)];
  for (const pattern of source) {
    const days=pattern.days.filter(day=>!next.some(row=>row.days.includes(day)&&row.startTime===pattern.startTime
      &&row.endTime===pattern.endTime&&row.positionId===pattern.positionId));
    if (days.length) next.push({...pattern,days});
  }
  return next;
}

export function BuildWeekForm({week,locations,positions,preferredLocation,back,lang,savedHours,previous,hasOpenings,openingsHref,editLinks,editLabel,editDraft}:
  {week:string;locations:Item[];positions:Item[];preferredLocation:string;back:string;hasOpenings:boolean;openingsHref:string;lang:'en'|'es';
    savedHours:BuildWeekSeeds;previous:BuildWeekSeeds;editLinks:Record<string,string>;editLabel:string;
    editDraft?:{revision:string;rows:BuildWeekPattern[]}}) {
  const w=words[lang],key=useId(),router=useRouter();
  const [location,setLocation]=useState(locations.find(item=>item.id===preferredLocation)?.id ?? locations[0]?.id ?? '');
  const [draft,setDraft]=useState<Draft>(()=>editDraft?{[location]:editDraft.rows}:{});
  const [targets,setTargets]=useState<string[]>([]);
  const [copy,setCopy]=useState('week');
  const [review,setReview]=useState<BuildReviewResult>();
  const [reviewedRows,setReviewedRows]=useState<BuildWeekRow[]>([]);
  const [saving,setSaving]=useState<'review'|'save'|null>(null);
  const [failure,setFailure]=useState('');
  const [notice,setNotice]=useState('');
  const [saved,setSaved]=useState<BuildSaveResult|null>(null);
  const ref=useRef(false),operation=useRef('');
  const errorRegion=useRef<HTMLDivElement>(null);
  useEffect(()=>{if (failure) errorRegion.current?.focus();},[failure]);
  const rows=draft[location] ?? [empty()];
  const picked=new Set([location,...Object.keys(draft).filter(id=>draft[id].some(row=>row.startTime||row.endTime))]);
  const day=(index:number,short=false)=>intlDate(lang,addDays(week,index),{weekday:short?'short':'long'});
  const date=(value:string)=>intlDate(lang,value,{weekday:'short',day:'numeric',month:'short'});
  const name=(id:string)=>locations.find(x=>x.id===id)?.name ?? id;
  const position=(id:string|null)=>positions.find(x=>x.id===id)?.name;
  const clear=()=>{setReview(undefined);setFailure('');setSaved(null);setNotice('');};
  const select=(id:string)=>{setLocation(id);setTargets([]);setCopy('week');};
  const edit=(next:BuildWeekPattern[])=>{clear();setDraft(current=>({...current,[location]:next}));};
  const change=(i:number,patch:Partial<BuildWeekPattern>)=>edit(rows.map((row,index)=>i===index?{...row,...patch}:row));
  const importRows=(source:BuildWeekSeeds)=>{edit(merge(rows,source[location]??[]));setNotice(w.loaded);};
  const split=(i:number,index:number)=>{
    const row=rows[i];
    if (row.days.length<2||!row.days.includes(index)) return;
    edit([...rows.slice(0,i),{...row,days:row.days.filter(day=>day!==index)},{...row,days:[index]},...rows.slice(i+1)]);
  };
  const copyRows=()=>{
    const [kind,value]=copy.split(':');
    const selected=rows[Number(value)];
    const candidates=kind==='row'?(selected?[selected]:[]):kind==='day'
      ? rows.filter(row=>row.days.includes(Number(value))).map(row=>({...row,days:[Number(value)]}))
      : rows;
    const source=candidates.filter(row=>row.startTime&&row.endTime&&row.days.length);
    if (!source.length) return;
    clear();
    setDraft(current=>{
      const next={...current,[location]:rows};
      for (const id of targets) next[id]=merge(current[id]??[],source);
      return next;
    });
    setNotice(w.copied);
  };
  const message=(code:string)=>code==='changed'?(editDraft?w.draftChanged:w.changed):code==='limit'?w.limit:code==='invalid'?w.invalid:code==='duplicate'?w.duplicate:code==='denied'?w.denied:w.unavailable;
  async function submitReview(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ref.current) return;
    ref.current=true;setSaving('review');setFailure('');setNotice('');
    try {
      const all=Object.entries({...draft,[location]:rows}).flatMap(([id,patterns])=>
        expandWeekPattern(week,id,patterns.filter(row=>row.startTime||row.endTime)));
      if (Object.values(draft).some(patterns=>patterns.some(row=>(row.startTime||row.endTime)&&row.days.length===0)) ||
          rows.some(row=>row.days.length===0)) {setFailure(w.invalid);return;}
      const checked=await reviewBuildWeekAction(week,all,editDraft?.revision);
      if (checked.status==='error') {setFailure(message(checked.code));return;}
      operation.current=crypto.randomUUID();setReviewedRows(all);setReview(checked.value);
      requestAnimationFrame(()=>document.getElementById(key+'-review')?.focus());
    } catch {setFailure(w.unavailable);}
    finally {ref.current=false;setSaving(null);}
  }
  async function save() {
    if (!review||review.problems.length||ref.current) return;
    ref.current=true;setSaving('save');setFailure('');
    try {
      const result=await saveBuildWeekAction(week,reviewedRows,review.version,operation.current,editDraft?.revision);
      if (result.status==='error') {
        setFailure(message(result.code));
        if (result.code==='changed'||result.code==='denied') setReview(undefined);
        return;
      }
      setSaved({added:result.added,removed:result.removed});setReview(undefined);router.refresh();
      requestAnimationFrame(()=>document.getElementById(key+'-saved')?.focus());
    } catch {setFailure(w.unavailable);}
    finally {ref.current=false;setSaving(null);}
  }
  function returnToEditor(id=location,dayRow?:BuildWeekReviewRow) {
    select(id);clear();
    const index=(draft[id]??rows).findIndex(row=>dayRow&&row.startTime===dayRow.startTime&&
      (row.endTime===dayRow.endTime||row.startTime==='00:00'&&row.endTime==='00:00'&&dayRow.endTime==='24:00')&&
      row.positionId===dayRow.positionId&&row.days.some(day=>addDays(week,day)===dayRow.date));
    const focusId=index<0?key+'-location':key+'-start-'+index;
    requestAnimationFrame(()=>document.getElementById(focusId)?.focus());
  }

  if (!locations.length) return <CorpCard><CorpBody><p>{w.noLocations}</p></CorpBody></CorpCard>;
  return <div className={styles.stack}>
    <div ref={errorRegion} tabIndex={-1} role="alert" className={failure?undefined:'b-sr'}>
      {failure?<BCallout tone="red">{failure}</BCallout>:null}
    </div>
    {failure===w.draftChanged&&editLinks[location]?<div className={styles.actions}>
      <CorpButtonLink native href={editLinks[location]} kind="secondary">{w.reloadDraft}</CorpButtonLink>
    </div>:null}
    {notice?<p role="status" className={styles.quiet}>{notice}</p>:null}
    {saved!==null?<CorpCard><CorpBody>
      <h2 id={key+'-saved'} className={styles.reviewTitle} tabIndex={-1}>{editDraft?w.updatedDraft:saved.removed&&!saved.added?w.removedSpots(saved.removed):w.saved(saved.added)}</h2>
      {(editDraft||saved.added>0)&&saved.removed?<p>{w.removedSpots(saved.removed)}</p>:null}
      <div className={styles.actions}>
        {saved.added>0||hasOpenings?<CorpButtonLink href={openingsHref}>{w.openings}</CorpButtonLink>:null}
        <CorpButtonLink kind="secondary" href={back}>{w.return}</CorpButtonLink>
        <CorpButton kind="secondary" onClick={()=>returnToEditor()}>{w.edit}</CorpButton>
      </div>
    </CorpBody></CorpCard>:review?<CorpCard><CorpBody><div className={styles.stack}>
      <div>
        <h2 id={key+'-review'} className={styles.reviewTitle} tabIndex={-1}>{w.reviewTitle}</h2>
        <p className={styles.quiet}>
          {review.review.total||!review.review.reductions.length?w.added(review.review.total):null}
          {review.review.total&&review.review.reductions.length?' · ':null}
          {review.review.reductions.length?w.removeSpots(review.review.reductions.reduce((sum,item)=>sum+item.count,0)):null}
        </p>
      </div>
      {locations.filter(place=>review.review.rows.some(row=>row.locationId===place.id)).map(place=><section key={place.id} className={styles.site}>
        <h3 className={styles.siteTitle}>{place.name}</h3>
        <ul className={styles.list}>{review.review.rows.filter(row=>row.locationId===place.id).map((row,index)=>{
          const problems=review.problems.filter(problem=>problem.row.locationId===row.locationId&&problem.row.date===row.date&&
            problem.row.startTime===row.startTime&&problem.row.endTime===row.endTime&&problem.row.positionId===row.positionId);
          return <li key={index}><strong>{date(row.date)} · <CorpTime lang={lang}>{formatTimeRange(row.startTime,row.endTime)}</CorpTime>{row.endTime<row.startTime||row.endTime==='24:00'?' · '+w.nextDay:''}</strong>
            {position(row.positionId)?<span>{position(row.positionId)}</span>:null}
            <span>{w.count(row)}{row.add?' · '+w.added(row.add):''}</span>
            {row.reduce?<span>{w.removeSpots(row.reduce)}</span>:null}
            {row.excess?<span>{w.excess(row.excess)}</span>:null}
            {row.inactive?<span>{w.inactive(row.inactive)}</span>:null}
            {problems.map(({code})=><span key={code}>{w[code+'Problem' as 'locationProblem'|'positionProblem'|'archivedProblem'|'timeProblem']}</span>)}
            {row.excess||row.inactive?<CorpButtonLink kind="secondary" href={rosterHref(week,place.id,row.date)} target="_blank" rel="noopener">{w.viewDay}</CorpButtonLink>:null}
            {problems.length?<CorpButton type="button" kind="secondary" onClick={()=>returnToEditor(place.id,row)}>{w.edit}</CorpButton>:null}
          </li>;
        })}</ul>
        {review.review.outsidePlan.some(row=>row.locationId===place.id)?<details><summary>{w.outside}</summary>
          <ul className={styles.list}>{review.review.outsidePlan.filter(row=>row.locationId===place.id).map(row=><li key={row.state+row.id}>
            <span>{date(row.date)} · <CorpTime lang={lang}>{formatTimeRange(row.startTime,row.endTime)}</CorpTime> · {position(row.positionId)??w.noPosition}</span>
          </li>)}</ul></details>:null}
      </section>)}
      {review.review.retiredDrafts?.length?<section className={styles.site}>
        <h3 className={styles.siteTitle}>{w.oldSpots}</h3>
        <ul className={styles.list}>{review.review.retiredDrafts.map(row=><li key={row.id}>
          <span>{date(row.date)} · <CorpTime lang={lang}>{formatTimeRange(row.startTime,row.endTime)}</CorpTime> · {position(row.positionId)??w.noPosition} · {w.removeSpots(row.count)}</span>
        </li>)}</ul>
      </section>:null}
      <p className={styles.quiet}>{editDraft?w.editScope:w.privateHelp}</p>
      {review.problems.length>0?<p id={key+'-fix'} role="status">{w.fixBeforeSave}</p>:null}
      <div className={styles.actions}>
        <CorpButton type="button" disabled={!!saving} aria-disabled={review.problems.length>0||undefined} aria-describedby={review.problems.length?key+'-fix':undefined} aria-busy={saving==='save'||undefined} onClick={()=>void save()}>{saving==='save'?w.saving:editDraft?w.saveChanges:w.save}</CorpButton>
        <CorpButton type="button" kind="secondary" disabled={!!saving} onClick={()=>returnToEditor()}>{w.edit}</CorpButton>
      </div>
    </div></CorpBody></CorpCard>:<form onSubmit={submitReview} autoComplete="off" aria-busy={!!saving}>
      <CorpCard><CorpBody>
        <div className={styles.stack}>
          {editDraft?<div>
            <p className={styles.siteTitle} id={key+'-location'} tabIndex={-1}>{name(location)}</p>
            <p className={styles.quiet} id={key+'-spot-limit'}>{w.editScope} {w.spotLimit}</p>
          </div>:<>
            <CorpField label={w.location} htmlFor={key+'-location'}><SchedulePlanSelect id={key+'-location'} value={location} onChange={select}
              options={locations.map(place=>({value:place.id,label:place.name}))}/></CorpField>
            <p className={styles.quiet}>{w.picked(picked.size)}</p>
            {editLinks[location]||hasOpenings?<div className={styles.actions}>
              {editLinks[location]?<CorpButtonLink href={editLinks[location]} kind="secondary">{editLabel}</CorpButtonLink>:null}
              {hasOpenings?<CorpButtonLink href={openingsHref} kind="secondary">{w.openings}</CorpButtonLink>:null}
            </div>:null}
          </>}
          {savedHours[location]?.length||previous[location]?.length?<div className={styles.actions}>
            {savedHours[location]?.length?<CorpButton type="button" kind="secondary" onClick={()=>importRows(savedHours)}>{w.savedHours}</CorpButton>:null}
            {previous[location]?.length?<CorpButton type="button" kind="secondary" onClick={()=>importRows(previous)}>{w.previous}</CorpButton>:null}
          </div>:null}
          {rows.map((row,i)=><fieldset key={i} className={styles.row}>
            <legend>{w.shift} {i+1}</legend>
            <div className={styles.stack}>
              <CorpField label={w.days} htmlFor={key+'-days-'+i}><SchedulePlanSelect id={key+'-days-'+i}
                value={same(row.days,weekdays)?'wd':same(row.days,weekend)?'we':'specific'}
                onChange={value=>change(i,{days:value==='wd'?weekdays:value==='we'?weekend:[row.days[0]??0]})}
                options={[{value:'wd',label:w.wd},{value:'we',label:w.we},{value:'specific',label:w.specific}]}/></CorpField>
              {!same(row.days,weekdays)&&!same(row.days,weekend)?<div className={styles.days}>
                {Array.from({length:7},(_,index)=><label key={index}><input type="checkbox" checked={row.days.includes(index)}
                  onChange={e=>change(i,{days:e.target.checked?[...row.days,index]:row.days.filter(day=>day!==index)})}/>
                  <span>{day(index,true)}</span></label>)}
              </div>:null}
              <div className={styles.fields}>
                <CorpField label={w.start} htmlFor={key+'-start-'+i}><input id={key+'-start-'+i} className="c-in" type="time" required value={row.startTime} onChange={e=>change(i,{startTime:e.target.value})}/></CorpField>
                <CorpField label={w.end} htmlFor={key+'-end-'+i}><input id={key+'-end-'+i} className="c-in" type="time" required value={row.endTime==='24:00'?'00:00':row.endTime} onChange={e=>change(i,{endTime:e.target.value})}/></CorpField>
              </div>
              {row.startTime==='00:00'&&(row.endTime==='00:00'||row.endTime==='24:00')
                ?<p className={styles.quiet}>{w.allDay}</p>
                :row.startTime&&row.endTime&&(row.endTime<row.startTime||row.endTime==='24:00')?<p className={styles.quiet}>{w.nextDay}</p>:null}
              <div className={styles.fields}>
                <CorpField label={w.position} htmlFor={key+'-position-'+i}><SchedulePlanSelect id={key+'-position-'+i} value={row.positionId??''}
                  onChange={value=>change(i,{positionId:value||null})}
                  options={[{value:'',label:w.noPosition},...positions.map(position=>({value:position.id,label:position.name}))]}/></CorpField>
                <CorpField label={editDraft?w.spots:w.people} htmlFor={key+'-people-'+i}>
                  <input id={key+'-people-'+i} className={'c-in '+styles.peopleInput} type="number" inputMode="numeric"
                    min={1} max={shiftPeopleLimit} step={1} required aria-describedby={editDraft?key+'-spot-limit':undefined}
                    value={row.people||''} onChange={e=>change(i,{people:Number(e.target.value)})}/>
                </CorpField>
              </div>
              {row.days.length>1?<details className={styles.override}><summary>{w.override}</summary>
                <div className={styles.overrideDays}>{row.days.map(index=><CorpButton key={index} type="button" kind="secondary" aria-label={w.split+' · '+day(index)}
                  onClick={()=>split(i,index)}>{day(index)}</CorpButton>)}</div></details>:null}
              {rows.length>1?<CorpButton type="button" kind="secondary" aria-label={w.remove+' '+(i+1)} onClick={()=>edit(rows.filter((_,j)=>i!==j))}>{w.remove}</CorpButton>:null}
            </div>
          </fieldset>)}
          <div className={styles.actions}><CorpButton type="button" kind="secondary" onClick={()=>edit([...rows,empty()])}>{w.newShift}</CorpButton></div>
          {!editDraft&&locations.length>1?<details><summary>{w.copy}</summary><div className={styles.stack}>
            <CorpField label={w.which} htmlFor={key+'-copy'}><SchedulePlanSelect id={key+'-copy'} value={copy} onChange={setCopy} options={[
              {value:'week',label:w.whole},
              ...rows.map((_,i)=>({value:'row:'+i,label:w.shift+' '+(i+1)})),
              ...Array.from({length:7},(_,i)=>({value:'day:'+i,label:day(i)})),
            ]}/></CorpField>
            <p className={styles.quiet}>{w.merge}</p>
            <div className={styles.days}>{locations.filter(place=>place.id!==location).map(place=><label key={place.id}>
              <input type="checkbox" checked={targets.includes(place.id)}
                onChange={e=>setTargets(e.target.checked?[...targets,place.id]:targets.filter(id=>id!==place.id))}/><span>{name(place.id)}</span>
            </label>)}</div>
            <CorpButton type="button" kind="secondary" disabled={!targets.length||!rows.some(row=>row.startTime&&row.endTime)} onClick={copyRows}>{w.copyButton}</CorpButton>
          </div></details>:null}
          <div className={styles.actions}><CorpButton type="submit" disabled={!!saving}>{saving==='review'?w.reviewing:w.review}</CorpButton></div>
        </div>
      </CorpBody></CorpCard>
    </form>}
  </div>;
}
