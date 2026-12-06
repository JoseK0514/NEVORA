import {redirect} from 'next/navigation';
import {reportServerError} from '@/lib/server-error';
import {isManagementAuthorizationError} from '@/lib/data/management-session';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {SELF_SERVICE_ROLES,requireRoles} from '@/lib/auth/permissions';
import {moduleEnabled} from '@/lib/workspace-presentation/current.server';
import {readPageLang} from '@/lib/i18n/page-lang.server';
import {readOwnPlanRequests} from '@/lib/data/schedule-plan-requests.server';
import {rosterReturnHref} from '@/lib/scheduling/roster-return';
import {CorpPage} from '@/components/corp/corp';
import {BHero, BScreen, BStack} from '@/components/owner-b/b-kit';
import {EmployeePlanRequests, EmployeePlanRequestsUnavailable} from '@/components/employee-plan-requests';

/* Wave 3 (finding 23, Jose, Dec 2, 2026): the Schedule row that opens this page is "Extra shifts" (it was a second
 * "Shift requests", the Requests card's name for Pick up and swap), so the page takes the same name. The URL is unchanged. */
const copy={
  en:{title:'Extra shifts',schedule:'Schedule',description:'Approved shifts appear on your schedule once they’re published.'},
  es:{title:'Turnos extra',schedule:'Horario',description:'Los turnos aprobados aparecen en tu horario cuando se publican.'},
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
  return (
    <CorpPage labelledBy="shift-requests-title" lang={lang}>
      <BScreen back>
        <BHero title={w.title} titleId="shift-requests-title" sub={w.description} back={{href: back, label: w.schedule}}/>
        <BStack>
          {requests
            ? <EmployeePlanRequests requests={requests} intakeOpen={intakeOpen} lang={lang}/>
            : <EmployeePlanRequestsUnavailable lang={lang}/>}
        </BStack>
      </BScreen>
    </CorpPage>
  );
}
