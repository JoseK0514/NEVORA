import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {beforeEach,expect,it,rs} from '@rstest/core';

const m=rs.hoisted(()=>({role:'MANAGER',denied:false,workspace:rs.fn(async()=>({timeZone:'America/Puerto_Rico'}))}));
rs.mock('@/lib/auth/permissions',()=>({requireRoles:async()=>({id:'reviewer',role:m.role})}));
rs.mock('@/lib/auth/session',()=>({requireSessionMutationProof:async()=>({employee:{id:'reviewer',role:m.role},sessionTokenHash:'fixture'})}));
rs.mock('@/lib/company-access/operational-scope.server',()=>({
 withOperationalCompany: async <T,>(_proof: unknown, read: () => Promise<T>) => {
  if (m.denied) return {state:'unavailable',reason:'access_denied'};
  return {state:'ready',data:await read(),authority:'fictional-authority',observedAt:'2026-10-20T12:00:00.000Z',validForMs:15000};
 },
}));
rs.mock('@/lib/data/workspaces',()=>({getWorkspace:m.workspace}));
rs.mock('@/components/company-access/scoped-read-frame',()=>({ScopedReadFrame:({children,unavailable}:{children?:React.ReactNode;unavailable?:React.ReactNode})=>children??unavailable??null}));
rs.mock('@/components/account-recovery',()=>({AccountRecovery:({employeeId,from,timeZone}:{employeeId?:string;from?:string;timeZone?:string})=>createElement('div',{'data-recovery':'account','data-employee':employeeId,'data-from':from,'data-zone':timeZone})}));
rs.mock('@/components/clocker-recovery-review',()=>({ClockerRecoveryReview:({from,timeZone}:{from?:string;timeZone?:string})=>createElement('div',{'data-recovery':'clocker','data-from':from,'data-zone':timeZone})}));

import AccountRecoveryPage from '../account-recovery/page';
import ClockerRecoveryPage from '../clocker-recovery/page';

beforeEach(()=>{m.role='MANAGER';m.denied=false;m.workspace.mockClear();});

it('withholds both recovery bodies and workspace reads after company access denial',async()=>{
 m.denied=true;
 for(const page of [AccountRecoveryPage,ClockerRecoveryPage]){
  const html=renderToStaticMarkup(await page({searchParams:Promise.resolve({from:'settings',employee:'worker'})}));
  expect(html).toContain('Company-wide access needed');
  expect(html).not.toContain('data-recovery');
 }
 expect(m.workspace).not.toHaveBeenCalled();
});

it('retains employee prefill and timezone without a Manager Settings return',async()=>{
 const html=renderToStaticMarkup(await AccountRecoveryPage({searchParams:Promise.resolve({employee:' worker ',from:'settings'})}));
 expect(html).toContain('data-employee="worker"');
 expect(html).toContain('data-zone="America/Puerto_Rico"');
 expect(html).not.toContain('data-from');
 const clocker = renderToStaticMarkup(await ClockerRecoveryPage({searchParams:Promise.resolve({from:'settings'})}));
 expect(clocker).toContain('data-zone="America/Puerto_Rico"');
 expect(clocker).not.toContain('data-from');
 expect(m.workspace).toHaveBeenCalledTimes(2);
});

it('retains the Owner Settings return on both authorized recovery pages',async()=>{
 m.role='OWNER';
 for(const page of [AccountRecoveryPage,ClockerRecoveryPage]){
  expect(renderToStaticMarkup(await page({searchParams:Promise.resolve({from:'settings'})}))).toContain('data-from="settings"');
 }
});

it('keys retained Clocker selection to current authority and passes its observation to the body guard',async()=>{
 const page=await ClockerRecoveryPage();
 expect(page.key).toBe('fictional-authority');
 expect(page.props.observation).toMatchObject({authority:'fictional-authority',validForMs:15000});
});
