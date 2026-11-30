import {redirect} from 'next/navigation';
import {reportServerError} from '@/lib/server-error';
import {isManagementAuthorizationError} from '@/lib/data/management-session';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {SELF_SERVICE_ROLES,requireRoles} from '@/lib/auth/permissions';
import {moduleEnabled} from '@/lib/workspace-presentation/current.server';
import {readPageLang} from '@/lib/i18n/page-lang.server';
import {readOwnPlanRequests} from '@/lib/data/schedule-plan-requests.server';
import {rosterReturnHref} from '@/lib/scheduling/roster-return';
import {CorpButtonLink,CorpErrorCard,CorpPage,CorpTitle} from '@/components/corp/corp';
import {EmployeePlanRequests} from '@/components/employee-plan-requests';
import styles from '@/components/build-week.module.css';

const copy={
  en:{title:'Shift requests',schedule:'Schedule',error:'Couldn’t load shift requests',retryHelp:'Check your connection and try again.',retry:'Reload shift requests'},
  es:{title:'Solicitudes de turnos',schedule:'Horario',error:'No se pudieron cargar las solicitudes',retryHelp:'Revisa tu conexión y vuelve a intentar.',retry:'Recargar solicitudes de turnos'},
} as const;

export default async function ShiftRequestsPage({searchParams}:{searchParams:Promise<{rosterReturn?:string}>}) {
  await requireRoles(SELF_SERVICE_ROLES);
  const [proof,lang,intakeOpen,params]=await Promise.all([
    requireSessionMutationProof(),readPageLang(),moduleEnabled('marketplace'),searchParams,
  ]);
  const w=copy[lang];
  const returnTo=rosterReturnHref(params.rosterReturn);
  const back=returnTo??'/app/schedule';
  const requests=await readOwnPlanRequests(proof,intakeOpen).catch(error=>{
    if (isManagementAuthorizationError(error)) redirect('/login');
    reportServerError(error,{route:'/app/schedule/shift-requests'});
    return null;
  });
  const retry='/app/schedule/shift-requests'+(returnTo?'?'+new URLSearchParams({rosterReturn:returnTo}):'');
  return <CorpPage className={`c-page--narrow ${styles.page}`} label={w.title} lang={lang}>
    <CorpTitle title={w.title} wide actions={requests?<CorpButtonLink href={back} kind="secondary" size="sm">{w.schedule}</CorpButtonLink>:undefined}/>
    {requests?<EmployeePlanRequests requests={requests} intakeOpen={intakeOpen} lang={lang}/>
      :<CorpErrorCard title={w.error} body={w.retryHelp}
        action={<>
          <CorpButtonLink native href={retry}>{w.retry}</CorpButtonLink>
          <CorpButtonLink href={back} kind="secondary">{w.schedule}</CorpButtonLink>
        </>}/>}
  </CorpPage>;
}
