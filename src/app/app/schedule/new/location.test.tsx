import {beforeEach} from '@rstest/core';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, rs } from '@rstest/core';
import NewShiftPage from './page';
rs.mock('next/link',()=>({default:({children,...props}:ComponentProps<'a'>)=>createElement('a',props,children)}));
rs.mock('@/lib/auth/permissions',()=>({MANAGER_ROLES:['MANAGER','OWNER'],requireRoles:async()=>({id:'M',role:'MANAGER'})}));
rs.mock('@/lib/data/workspaces',()=>({getWorkspace:async()=>({timeZone:'America/Puerto_Rico'})}));
rs.mock('@/lib/data/employees',()=>({listEmployees:async()=>[],listLocations:async()=>[{id:'loc-1',shortName:'Main Office'},{id:'loc-2',shortName:'West Office'}]}));
rs.mock('@/lib/data/positions',()=>({listPositions:async()=>[]}));
rs.mock('@/app/app/schedule/actions',()=>({createShiftAction:rs.fn()}));
it('second-location entry visibly selects its destination and cancel keeps the location',async()=>{
 const html=renderToStaticMarkup(await NewShiftPage({searchParams:Promise.resolve({week:'2026-10-05',locationId:'loc-2'})}));
 expect(html).toMatch(/<select[^>]*name="locationId"[^>]*required/);
 expect(html).toContain('<option value="loc-2" selected="">West Office</option>');
 expect(html).toContain('href="/app/schedule?week=2026-10-05&amp;location=loc-2"');
});
it.each([undefined,'foreign-location'])('all-locations or invalid entry requires an explicit active location: %s',async locationId=>{
 const html=renderToStaticMarkup(await NewShiftPage({searchParams:Promise.resolve({week:'2026-10-05',locationId})}));
 // The Location list starts empty (G28: its label says what to choose); nothing is preselected.
 expect(html).toContain('<select id="create-shift-form-location" class="c-in c-shift__empty" name="locationId" required=""><option value="" disabled="" selected=""></option>');
 expect(html).not.toContain('type="hidden" name="locationId"');
});
it('opened for a day and person, Back returns to that day and person (W2)',async()=>{
 const html=renderToStaticMarkup(await NewShiftPage({searchParams:Promise.resolve({week:'2026-10-05',locationId:'loc-2',date:'2026-10-07',employeeId:'AUDIT-E'})}));
 expect(html).toContain('href="/app/schedule?week=2026-10-05&amp;location=loc-2&amp;day=2026-10-07#schedule-employee-AUDIT-E"');
});

// Server composition tests; actual mounted finite-body behavior is checked separately.
const operationalPageFixture=rs.hoisted(()=>({denied:false}));
rs.mock('@/lib/company-access/operational-scope.server',()=>({readOperationalAuthority:async()=>({state:'ready',scope:{mode:'COMPANY',locationIds:[]}}),withOperationalCompany:async(_proof:unknown,load:()=>Promise<unknown>)=>operationalPageFixture.denied?{state:'unavailable',reason:'access_denied'}:{state:'ready',data:await load(),authority:'fixture',observedAt:'2026-10-14T12:00:00Z',validForMs:15000}}));
rs.mock('@/components/company-access/scoped-read-frame',()=>({ScopedReadFrame:({children,unavailable}:{children?:React.ReactNode;unavailable?:React.ReactNode})=>children??unavailable??null}));

beforeEach(()=>{operationalPageFixture.denied=false;});

rs.mock('@/lib/auth/session',()=>({requireSessionMutationProof:async()=>({employee:{id:'actor',role:'MANAGER'},sessionTokenHash:'a'.repeat(64)})}));

it('withholds protected body and commands after current company-scope denial',async()=>{operationalPageFixture.denied=true;const {default:GuardedPage}=await import('./page');const html=renderToStaticMarkup(await GuardedPage({searchParams:Promise.resolve({week:'2026-10-12'})}));expect(html).toContain('Company-wide access needed');expect(html).toContain('An Owner can give it to you.');expect(html).not.toContain('Create shift');expect(html).not.toContain('name="employeeId"');});

rs.mock('@/lib/company-access/operational-read.server',()=>({readOperationalShiftEditor:async()=>{throw Error('Unexpected scoped read in Company fixture');}}));

it("keeps the end blank for a suggested start and retains an explicit coverage end", async () => {
  for (const end of [undefined, "13:15"]) {
    const origin = "/app/schedule?week=2026-10-05";
    const html = renderToStaticMarkup(await NewShiftPage({searchParams:Promise.resolve({
      week:"2026-10-05", date:"2026-10-07", employeeId:"AUDIT-E", start:"09:00", end, rosterReturn:origin,
    })}));
    const options = html.match(/<select[^>]*name="endTime"[^>]*required[^>]*>(.*?)<\/select>/)?.[1];
    expect(options).toContain(end ? '<option value="13:15" selected="">' : '<option value="" disabled="" selected="">');
    expect(html).toContain(`name="rosterReturn" value="${origin}"`);
    expect(html).toContain(`href="${origin}"`);
  }
});

it('states that a normal saved addition reaches employees only after publication',async()=>{
 const html=renderToStaticMarkup(await NewShiftPage({searchParams:Promise.resolve({week:'2026-10-05'})}));
 expect(html).toContain('Employees see these shifts after you publish the schedule.');
});

it('preserves a planned midnight end in the company-wide assignment form',async()=>{
 const html=renderToStaticMarkup(await NewShiftPage({searchParams:Promise.resolve({
  week:'2026-10-05',locationId:'loc-2',date:'2026-10-07',start:'00:00',end:'24:00',
 })}));
 expect(html).toContain('<input type="hidden" name="endTime" value="24:00"/>');
 expect(html).toContain('Ends Thu, Oct 8');
});
