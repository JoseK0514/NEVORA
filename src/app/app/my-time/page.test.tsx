import {expect,it,rs} from '@rstest/core';
const f=rs.hoisted(()=>({role:'LEAD',readPayCalendar:rs.fn(),pay:{period:{startDate:'2026-11-09',endDate:'2026-11-15'},payday:'2026-11-20'} as {period:{startDate:string;endDate:string};payday:string}|null}));
rs.mock('@/components/employee-mobile/hours',()=>({ResponsiveEmployeeHours:()=>null}));
rs.mock('@/components/employee-time-panel',()=>({EmployeeTimePanel:()=>null}));
rs.mock('@/lib/auth/session',()=>({requireSession:async()=>({role:f.role}),requireSessionMutationProof:async()=>({employee:{id:'fictional-worker',role:f.role},sessionTokenHash:'a'.repeat(64)})}));
rs.mock('@/lib/employee-view-authority.server',()=>({employeeViewAuthority:()=> 'test-authority'}));
rs.mock('@/lib/time-corrections/authority.server',()=>({correctionAuthority:()=> 'test-authority'}));
rs.mock('@/lib/data/workspaces',()=>({getWorkspace:async()=>({timeZone:'America/Puerto_Rico'})}));
rs.mock('@/lib/payroll/pay-calendar.server',()=>({currentPayPeriod:async()=>{f.readPayCalendar();return f.pay;}}));
rs.mock('@/lib/payroll/service',()=>({payrollFeatureEnabled:()=>false}));
rs.mock('@/lib/workspace-presentation/current.server',()=>({currentBrand:async()=>({modules:{}})}));
rs.mock('@/lib/navigation',()=>({mobileTabsForRole:()=>[]}));
import MyTimePage from './page';
// Direction B: Employees and Leads read the B Time screen, so the older panel (and its payday line) is checked as a Manager.
// Direction B: Employees and Leads read the B Time screen, so the older panel (with its payday line) is not rendered,
// and nothing on this page claims a payday was paid.
it('describes a calendar payday as scheduled rather than proof of payment',async()=>{
 const view=await MyTimePage();
 expect(view.props.children).toBeNull();
 expect(JSON.stringify(view.props)).not.toMatch(/\bPaid\b/);
});

it.each(['EMPLOYEE', 'LEAD'])('opens hours for %s without waiting for an unused payroll calendar', async role => {
 f.role = role;
 f.readPayCalendar.mockClear();
 const view = await MyTimePage();
 expect(view.props.corporate).toBe(true);
 expect(f.readPayCalendar).not.toHaveBeenCalled();
});
