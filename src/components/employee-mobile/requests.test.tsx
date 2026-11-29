import type {EmployeeRequestsSnapshot} from '@/lib/employee-requests';
import {EmployeeRequestsOverview} from './requests';

import {expect,it,rs} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
rs.mock('@/app/app/exchange/actions',()=>({shiftChangeAction:rs.fn(),reconcileShiftChangeAction:rs.fn()}));
import {Pickup,ResponsiveEmployeeRequests,IncomingRequestSection} from './requests';
import {PickupOperation} from './pickup-operation';
import {onlyB,withoutB} from '../owner-b/test-support';
it('incoming failure is distinct from a verified zero and retains retry and a reachable destination',()=>{
 const failed=renderToStaticMarkup(<IncomingRequestSection count={null} onRetry={()=>{}}/>);
 expect(failed).toContain('couldn’t be checked');expect(failed).toContain('Try again');expect(failed).toContain('/app/exchange?tab=foryou');
 expect(renderToStaticMarkup(<IncomingRequestSection count={0} onRetry={()=>{}}/>)).toBe('');
 const one=renderToStaticMarkup(<IncomingRequestSection count={1} onRetry={()=>{}}/>),many=renderToStaticMarkup(<IncomingRequestSection count={2} onRetry={()=>{}}/>);
 expect(one).toContain('Swap request waiting for you');expect(many).toContain('2 swaps need your answer');
 expect(one).not.toContain('couldn’t be checked');
});
it('keeps the original desktop page as the direct child so inherited layout selectors retain ownership',()=>{
 const html=renderToStaticMarkup(<ResponsiveEmployeeRequests authority={'a'.repeat(64)} mode="hub"><div className="q-page q-reqhub"><h1>Requests</h1></div></ResponsiveEmployeeRequests>);
 expect(html.startsWith('<div class="q-page q-reqhub">')).toBe(true);
});
it('a retired or refused pickup result offers recovery without a fresh submit from stale terms',()=>{
 const operation=new PickupOperation('old-request',1);
 operation.state.result={status:'conflict'};
 const html=renderToStaticMarkup(<Pickup operation={operation} onRefresh={()=>{}} canSubmit={false}/>);
 expect(html).not.toContain('>Pick up<');expect(html).toContain('Refresh shift options');
 const eligible=renderToStaticMarkup(<Pickup operation={new PickupOperation('current',2)} onRefresh={()=>{}} canSubmit/>);
 expect(eligible).toContain('>Pick up<');
});
it('draws the phone’s first frame as the page’s Direction B hero, checking, with no private rows',()=>{
 const hub=renderToStaticMarkup(<ResponsiveEmployeeRequests authority={'a'.repeat(64)} mode="hub"><div className="q-page q-reqhub"><h1>Requests</h1></div></ResponsiveEmployeeRequests>);
 expect(onlyB(hub)).toContain('>Requests</h1>');expect(onlyB(hub)).toContain('Checking your current requests…');expect(onlyB(hub)).not.toContain('requestId=');
 expect(withoutB(hub)).toContain('Loading requests…');expect(withoutB(hub).startsWith('<div class="q-page q-reqhub">')).toBe(true);
 const open=onlyB(renderToStaticMarkup(<ResponsiveEmployeeRequests authority={'a'.repeat(64)} mode="open"><div className="q-page q-shiftreq">Desktop</div></ResponsiveEmployeeRequests>));
 expect(open).toContain('>Pick up and swap</h1>');expect(open).toContain('href="/app/schedule"');
 expect(open).toContain('aria-current="page" href="/app/exchange"');expect(open).toContain('href="/app/exchange?tab=foryou"');expect(open).toContain('href="/app/exchange?tab=requests"');
});
it('draws the same pickup operation for the phone screen: a teal Pick up, then its outcome and recovery',()=>{
 const eligible=renderToStaticMarkup(<Pickup look="b" part="action" operation={new PickupOperation('current',2)} onRefresh={()=>{}} canSubmit label="Pick up Fri, Nov 6"/>);
 expect(eligible).toMatch(/class="b-btn b-btn--ghost"[^>]*aria-label="Pick up Fri, Nov 6"[^>]*>Pick up</);
 const operation=new PickupOperation('old-request',1);operation.state.result={status:'conflict'};
 const stale=renderToStaticMarkup(<Pickup look="b" effects={false} operation={operation} onRefresh={()=>{}} canSubmit={false}/>);
 expect(stale).not.toContain('>Pick up<');expect(stale).toContain('Refresh shift options');expect(stale).toContain('b-btn--quiet');
});

const requestSnapshot: Extract<EmployeeRequestsSnapshot,{state:'ready'}> = {
 state:'ready',kind:'requests',authority:'a'.repeat(64),observedAt:'2032-10-01T12:00:00Z',validForMs:45000,
 timeZone:'America/Puerto_Rico',modules:{timeOff:true,marketplace:true},recent:[],open:[],incoming:0,
};
const overview=(snapshot:typeof requestSnapshot) => onlyB(renderToStaticMarkup(<EmployeeRequestsOverview
 lang="en" snapshot={snapshot} viewState="ready" refreshing={false} refresh={()=>{}} stateB={null} unavailable={null}/>));

it('keeps a fourth mixed decision reachable and names the four record destinations',()=>{
 const recent=(['shift','timeOff','timeOff','callout'] as const).map((kind,n)=>({
  id:'own-'+n,kind,status:'DENIED',date:'2032-10-02',endDate:kind==='timeOff'?'2032-10-02':null,
  startTime:null,endTime:null,createdAt:'2032-10-01T12:00:00Z',
 }));
 const html=overview({...requestSnapshot,recent});
 expect(html).toContain('requestId=own-3');
 expect(html).not.toContain('See all decided requests');
 for(const href of ['/app/requests?filter=decided','/app/exchange?tab=requests&amp;from=requests','/app/availability/agreement','/app/my-time?view=corrections'])
  expect(html).toContain('href="'+href+'"');
});

it.each([[true,true],[true,false],[false,true],[false,false]])('keeps tracking useful with time off=%s and shift changes=%s',(timeOff,marketplace)=>{
 const html=overview({...requestSnapshot,modules:{timeOff,marketplace}});
 expect(html.includes('href="/app/requests?tab=new"')).toBe(timeOff);
 expect(html.includes('href="/app/schedule?intent=swap"')).toBe(marketplace);
 expect(html).toContain('Track a request');
 expect(html.includes('New time-off and shift requests are turned off.')).toBe(!timeOff&&!marketplace);
 expect(html.includes('Nothing waiting right now')).toBe(timeOff||marketplace);
});
it('keeps a partial history error distinct from a zero and retains incoming review',()=>{
 const html=overview({...requestSnapshot,recent:null,incoming:2});
 expect(html).toContain('Your request history couldn’t be checked.');
 expect(html).toContain('2 swaps need your answer');
 expect(html).not.toContain('Nothing waiting right now');
 expect(html).not.toContain('Your requests at a glance');
});
