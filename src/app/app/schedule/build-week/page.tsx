import {requireSessionMutationProof} from '@/lib/auth/session';
import {MANAGER_ROLES,requireRoles} from '@/lib/auth/permissions';
import {readPageLang} from '@/lib/i18n/page-lang.server';
import {businessDate} from '@/lib/business-time';
import {addDays,isValidWeekStart,weekStartFor} from '@/lib/date-utils';
import {firstReleaseEnabled} from '@/lib/first-release';
import {moduleEnabled} from '@/lib/workspace-presentation/current.server';
import {reportServerError} from '@/lib/server-error';
import {isManagementAuthorizationError} from '@/lib/data/management-session';
import {isOperationalAuthorizationError} from '@/lib/company-access/operational-scope.server';
import {readBuildWeek,savedPrivateDraft} from '@/lib/data/build-week.server';
import {readPlanPeople} from '@/lib/data/schedule-plan-requests.server';
import {readOwnerSaturdayCoverage} from '@/lib/data/schedule-saturday-coverage.server';
import {openSaturdayShifts} from '@/lib/scheduling/saturday-coverage';
import {getWorkspace} from '@/lib/data/workspaces';
import {listWorkforcePermissions} from '@/lib/workforce/authority.server';
import {listCoverageWindows,listLocationStaffingSettings} from '@/lib/data/schedule-health';
import {rosterHref,rosterReturnHref} from '@/lib/scheduling/roster-return';
import {weekRange} from '../schedule-copy';
import {CorpBody,CorpButtonLink,CorpCard,CorpErrorCard,CorpPage,CorpTitle} from '@/components/corp/corp';
import {BuildWeekForm,type BuildWeekSeeds} from '@/components/build-week-form';
import {PlanOpenings} from '@/components/plan-openings';
import {safeBuildId,type BuildWeekPattern} from '@/lib/scheduling/build-week';
import styles from '@/components/build-week.module.css';

const copy={
  en:{
    openings:'Unassigned shifts', build:'Set shifts needed', edit:'Edit saved draft', back:'Back to Schedule',
    changed:'Your schedule access changed', changeLocation:'Go back to Schedule and choose one of your locations.',
    failed:'Couldn’t load the week plan', reload:'Reload week plan', retry:'Try again to load the schedule and unassigned shifts.',
    noDraft:'This location has no private openings to edit. They may have been assigned or opened for requests. A new draft creates private openings for you to review.',
    newDraft:'Start a new draft',
  },
  es:{
    openings:'Turnos sin asignar', build:'Definir turnos necesarios', edit:'Editar borrador guardado', back:'Volver al horario',
    changed:'Cambió tu acceso al horario', changeLocation:'Vuelve al horario y elige una localidad a la que tengas acceso.',
    failed:'No se pudo cargar el plan', reload:'Volver a cargar el plan', retry:'Vuelve a intentarlo para cargar el horario y los turnos sin asignar.',
    noDraft:'No hay turnos privados para editar en esta localidad. Es posible que ya estén asignados o abiertos para solicitudes. En un borrador nuevo puedes crear y revisar turnos privados.',
    newDraft:'Empezar otro borrador',
  },
} as const;

function add(source:BuildWeekSeeds,location:string,row:BuildWeekPattern):void {
  source[location]??=[];
  const match=source[location].find(item=>item.startTime===row.startTime&&item.endTime===row.endTime&&
    item.positionId===row.positionId&&item.people===row.people);
  if (match) match.days=[...new Set([...match.days,...row.days])].sort();
  else source[location].push(row);
}

export default async function BuildWeekPage({searchParams}:{searchParams:Promise<{week?:string;locationId?:string;rosterReturn?:string;view?:string}>}) {
  await requireRoles(MANAGER_ROLES);
  const [proof,lang,params,workspace]=await Promise.all([requireSessionMutationProof(),readPageLang(),searchParams,getWorkspace()]);
  const today=businessDate(new Date(),workspace.timeZone);
  const week=params.week&&isValidWeekStart(params.week)?params.week:weekStartFor(today);
  const previousWeek=addDays(week,-7);
  const returnTo=rosterReturnHref(params.rosterReturn);
  const back=returnTo??rosterHref(week,safeBuildId(params.locationId)?params.locationId:undefined);
  const openingsOnly=params.view==='openings';
  const editing=params.view==='edit';
  const w=copy[lang];
  const title=openingsOnly?w.openings:editing?w.edit:w.build;
  const context=new URLSearchParams({week,...(params.locationId?{locationId:params.locationId}:{}),...(returnTo?{rosterReturn:returnTo}:{})});
  const editorHref='/app/schedule/build-week?'+context;
  const openingsHref=editorHref+'&view=openings';
  const retryHref=openingsOnly?openingsHref:editing?editorHref+'&view=edit':editorHref;
  const range=weekRange(week,lang);
  const frame=(children:React.ReactNode)=><CorpPage className={`c-page--narrow ${styles.page}`} label={title} lang={lang}>
    <CorpTitle title={title} sub={range} wide actions={<CorpButtonLink href={back} kind="secondary" size="sm">{w.back}</CorpButtonLink>}/>
    {children}
  </CorpPage>;
  const load = async () => {
    const current=await readBuildWeek(proof,week);
    const {snapshot,locations}=current;
    const privateLocations=new Set(snapshot.openings.filter(opening=>opening.state==='PRIVATE').map(opening=>opening.locationId));
    const editLinks=Object.fromEntries(snapshot.locations.filter(location=>privateLocations.has(location.id)).map(location=>{
      const query=new URLSearchParams(context);
      query.set('locationId',location.id);
      query.set('view','edit');
      return [location.id,'/app/schedule/build-week?'+query];
    }));
    if (editing) {
      const location=snapshot.locations.find(item=>item.id===params.locationId);
      const editDraft=location && savedPrivateDraft(week,snapshot.openings,location.id);
      return {view:'build' as const,snapshot,editLinks,editDraft,savedHours:{},previous:{}};
    }
    if (openingsOnly) {
      const intake=firstReleaseEnabled() ? Promise.resolve(false) : moduleEnabled('marketplace');
      const saturdayNotes=intake.then(enabled=>{
        if(!enabled||proof.employee.role!=='OWNER'||!openSaturdayShifts(week,snapshot.openings).length)return [];
        return readOwnerSaturdayCoverage(proof,week,locations).catch(error=>{
          reportServerError(error,{route:'/app/schedule/build-week'});
          return [];
        });
      });
      const [people,intakeOpen,capabilities,notes]=await Promise.all([
        readPlanPeople(proof,week,locations),intake,listWorkforcePermissions(proof),saturdayNotes,
      ]);
      const publishLocations=capabilities.permissions.filter(grant=>grant.permission==='PUBLISH_SCHEDULE').map(grant=>grant.locationId);
      return {view:'openings' as const,snapshot,people,intakeOpen,publishLocations,editLinks,notes};
    }
    const [prior,windows,settings]=await Promise.all([
      readBuildWeek(proof,previousWeek,locations),listCoverageWindows(),listLocationStaffingSettings(),
    ]);
    const savedHours:BuildWeekSeeds={},previous:BuildWeekSeeds={};
    const allowed=new Set(locations),positionIds=new Set(snapshot.positions.map(position=>position.id));
    for (const window of windows.filter(row=>allowed.has(row.locationId))) {
      const days=[(window.dayOfWeek+6)%7], common={days,startTime:window.startTime,endTime:window.endTime};
      const positions=window.positionRequirements.filter(row=>positionIds.has(row.positionId));
      for (const requirement of positions) add(savedHours,window.locationId,{...common,positionId:requirement.positionId,people:Math.min(40,requirement.quantity)});
      const total=window.minimumStaff??settings.find(site=>site.locationId===window.locationId)?.minimumStaffPerShift??1;
      const other=total-positions.reduce((sum,item)=>sum+item.quantity,0);
      if (other>0) add(savedHours,window.locationId,{...common,positionId:null,people:Math.min(40,other)});
    }
    const priorCounts=new Map<string,{locationId:string;row:BuildWeekPattern}>();
    for (const item of prior.snapshot.supplies) {
      if (item.state==='inactive'||!allowed.has(item.locationId)||item.positionId&&!positionIds.has(item.positionId)) continue;
      const day=(Date.parse(item.date+'T12:00:00Z')-Date.parse(previousWeek+'T12:00:00Z'))/86400000;
      const id=JSON.stringify([item.locationId,day,item.startTime,item.endTime,item.positionId]);
      const match=priorCounts.get(id);
      if (match) match.row.people=Math.min(40,match.row.people+item.count);
      else priorCounts.set(id,{locationId:item.locationId,row:{days:[day],startTime:item.startTime,endTime:item.endTime,
        positionId:item.positionId,people:Math.min(40,item.count)}});
    }
    for (const item of priorCounts.values()) add(previous,item.locationId,item.row);
    return {view:'build' as const,snapshot,savedHours,previous,editLinks,editDraft:null};
  };
  const result=await load().then(value=>({state:'ready' as const,value})).catch(error=>{
    if (isOperationalAuthorizationError(error)||isManagementAuthorizationError(error)) return {state:'access' as const};
    reportServerError(error,{route:'/app/schedule/build-week'});
    return {state:'unavailable' as const};
  });
  if (result.state==='access') return frame(<CorpErrorCard title={w.changed} body={w.changeLocation}/>);
  if (result.state==='unavailable') {
    return frame(<CorpErrorCard title={w.failed} body={w.retry}
      action={<CorpButtonLink native href={retryHref}>{w.reload}</CorpButtonLink>}/>);
  }
  const data=result.value,{snapshot}=data;
  if (data.view==='build') {
    if (editing&&!data.editDraft) return frame(<CorpCard footer={
      <CorpButtonLink href={editorHref}>{w.newDraft}</CorpButtonLink>}>
      <CorpBody>{w.noDraft}</CorpBody>
    </CorpCard>);
    return frame(<BuildWeekForm key={week+':'+(params.locationId??'')+':'+editing} week={week} preferredLocation={params.locationId??''} back={back} lang={lang}
    locations={snapshot.locations} positions={snapshot.positions} savedHours={data.savedHours} previous={data.previous}
    openingsHref={openingsHref} hasOpenings={snapshot.openings.length>0}
    editLinks={data.editLinks} editLabel={w.edit} editDraft={data.editDraft||undefined}/>);
  }
  const {people,intakeOpen,publishLocations}=data;
  return frame(<PlanOpenings openings={snapshot.openings} locations={snapshot.locations} positions={snapshot.positions}
    applicants={people.applicants} people={people.people} intakeOpen={intakeOpen} lang={lang}
    saturdayNotes={data.notes}
    preferredLocation={params.locationId} publishLocations={publishLocations}
    editPlan={{href:editorHref,label:w.build,drafts:data.editLinks,draftLabel:w.edit}}/>);
}
