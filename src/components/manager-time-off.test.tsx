import { createElement, type ComponentProps, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, rs } from '@rstest/core';
import { ManagerTimeOff } from './manager-time-off';
import { PortalLangProvider } from '@/lib/i18n/portal-lang';
import { listWorkforceLeave } from '@/lib/data/requests';

const f=rs.hoisted(()=>({role:'OWNER',lang:'en' as 'en'|'es'}));
rs.mock('@/lib/auth/session',()=>({requireSession:async()=>({id:'reviewer',role:f.role}),requireSessionMutationProof:async()=>({employee:{id:'reviewer',role:f.role},sessionTokenHash:'a'.repeat(64)})}));
rs.mock('@/lib/activation/language.server',()=>({readPortalLanguage:async()=>({language:f.lang})}));
rs.mock('@/components/company-access/scoped-read-frame',()=>({ScopedReadFrame:({children}:{children:ReactNode})=>children}));
rs.mock('@/lib/data/requests',()=>({listWorkforceLeave:rs.fn()}));
rs.mock('@/app/app/requests/actions',()=>({reviewTimeOffAction:rs.fn(),reconcileTimeOffDecisionAction:rs.fn()}));
rs.mock('next/navigation',()=>({useRouter:()=>({refresh:()=>{}})}));
rs.mock('next/link',()=>({useLinkStatus:()=>({pending:false}),default:({href,children,prefetch,...props}:ComponentProps<'a'>&{prefetch?:boolean})=>{void prefetch;return createElement('a',{href,...props},children);}}));
const base={employeeId:'employee',employeeName:'Fictional Employee',createdAt:'2030-10-01T12:00:00Z',startDate:'2030-11-01',endDate:'2030-11-01',reviewerName:'First Reviewer',reviewedAt:'2030-10-02T12:00:00Z'};
beforeEach(()=>{rs.clearAllMocks();});
it.each(['en','es'] as const)('lists a reversed approval under Withdrawn and cancelled, not under Declined, in %s for both reviewer roles',async lang=>{
 f.lang=lang;
 const ready=(data:unknown[])=>({state:'ready',coverage:{kind:'COMPANY',locationIds:[]},authority:'fixture',observedAt:'2030-10-07T12:00:00Z',validForMs:45000,timeZone:'America/Puerto_Rico',waitingCount:0,data});
 for(const role of ['OWNER','MANAGER']) {
  f.role=role;
  rs.mocked(listWorkforceLeave).mockResolvedValue(ready([{...base,id:'decline',status:'DENIED',declineNote:'Fictional decline note'}]) as never);
  const declined=renderToStaticMarkup(<PortalLangProvider lang={lang}>{await ManagerTimeOff({tab:'declined'})}</PortalLangProvider>).replace(/\u00a0/g,' ');
  // Declined reads stored declines only; the DECLINED filter also returned approvals cancelled later.
  expect(listWorkforceLeave).toHaveBeenLastCalledWith(expect.objectContaining({employee:{id:'reviewer',role}}),'DENIED');
  expect(declined).toContain(lang==='en'?'Declined by First Reviewer':'Rechazada por First Reviewer');
  expect(declined).toContain('Fictional decline note');
  expect(declined).not.toContain('Cancel approval');
  expect(declined).toContain(lang==='en'?'Withdrawn and cancelled requests':'Solicitudes retiradas y canceladas');
  rs.mocked(listWorkforceLeave).mockResolvedValue(ready([{...base,id:'reversal',status:'CANCELLED',cancelledAt:'2030-10-06T12:00:00Z',cancelledByName:'Second Reviewer'}]) as never);
  const closed=renderToStaticMarkup(<PortalLangProvider lang={lang}>{await ManagerTimeOff({tab:'closed',from:'declined'})}</PortalLangProvider>).replace(/\u00a0/g,' ');
  expect(listWorkforceLeave).toHaveBeenLastCalledWith(expect.objectContaining({employee:{id:'reviewer',role}}),'CANCELLED');
  expect(closed).toContain(lang==='en'?'Approval withdrawn by Second Reviewer':'Aprobación retirada por Second Reviewer');
 }
});
