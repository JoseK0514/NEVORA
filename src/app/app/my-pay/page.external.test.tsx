import {expect,it,rs,afterEach} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
const state=rs.hoisted(()=>({calendar:rs.fn(async()=>null),pay:rs.fn()}));
rs.mock('@/lib/auth/session',()=>({requireSession:async()=>({id:'fictional',role:'EMPLOYEE'}),getSession:async()=>({id:'fictional',role:'EMPLOYEE'})}));
rs.mock('@/lib/workspace-presentation/current.server',()=>({moduleGate:async()=>null}));
rs.mock('@/lib/payroll/service',()=>({payrollFeatureEnabled:()=>true}));
rs.mock('@/lib/payroll/pay-calendar.server',()=>({currentPayPeriod:state.calendar}));
rs.mock('@/lib/data/workspaces',()=>({getWorkspace:async()=>({timeZone:'America/Puerto_Rico'})}));
rs.mock('@/lib/i18n/page-lang.server',()=>({readPageLang:async()=>'en'}));
rs.mock('@/components/payroll/issued-statements',()=>({IssuedStatements:()=> <section>Issued originals</section>}));
rs.mock('@/components/payroll/my-pay',()=>({MyPay:(props:unknown)=>{state.pay(props);return <section>Generated history</section>;}}));
import Page from './page';
afterEach(()=>{rs.unstubAllEnvs();state.calendar.mockClear();state.pay.mockClear();});
it('external Pay opens issued originals without scheduled payday or the old generated hero',async()=>{
 rs.stubEnv('NEVORA_PAYROLL_CALCULATION_MODE','external');
 const html=renderToStaticMarkup(await Page({searchParams:Promise.resolve({})}));
 expect(html).toContain('Issued originals');expect(html).not.toContain('Generated history');
 expect(html).toContain('/app/my-pay?history=generated');expect(state.calendar).not.toHaveBeenCalled();
});
it.each([{history:'generated'},{statement:'11111111-1111-4111-8111-111111111111'},{document:'failed'}])('external Pay preserves explicit history/document access without estimates: %j',async params=>{
 rs.stubEnv('NEVORA_PAYROLL_CALCULATION_MODE','external');
 const html=renderToStaticMarkup(await Page({searchParams:Promise.resolve(params)}));
 expect(html).toContain('Generated history');expect(state.pay).toHaveBeenCalledWith(expect.objectContaining({nextPay:null}));expect(state.calendar).not.toHaveBeenCalled();
});
