import {beforeEach,expect,it,rs} from '@rstest/core';
const mocks=rs.hoisted(()=>({session:rs.fn(),binding:rs.fn(),read:rs.fn(),submit:rs.fn()}));
rs.mock('@/lib/auth/session',()=>({getSession:mocks.session}));
rs.mock('@/lib/time-corrections/authority.server',()=>({matchesCorrectionAuthority:mocks.binding}));
rs.mock('@/lib/data/time-corrections',()=>({getDelegatedTimeCorrections:mocks.read,submitManagerDelegatedTimeCorrection:mocks.submit}));
import {GET,POST} from './route';
const origin='https://nevora.invalid',url=origin+'/api/manager/time-corrections/delegated/WORKER';
const headers={'x-nevora-time-correction':'1','x-nevora-actor':'OWNER','x-nevora-correction-authority':'a'.repeat(64),'content-type':'application/json',origin};
const context={params:Promise.resolve({employeeId:'WORKER'})};
const command={operationId:'11111111-1111-4111-8111-111111111111',kind:'MISSING_ENTRY',locationId:'L1',proposedStartAt:'2026-11-01T10:00:00Z',proposedEndAt:'2026-11-01T12:00:00Z',reason:'Confirmed work for separate review.'};
const post=(body:unknown=command,overrides:Record<string,string>={})=>new Request(url,{method:'POST',headers:{...headers,...overrides},body:JSON.stringify(body)});
beforeEach(()=>{rs.resetAllMocks();mocks.session.mockResolvedValue({id:'OWNER',role:'OWNER'});mocks.binding.mockResolvedValue(true);mocks.read.mockResolvedValue({state:'ready',employeeId:'WORKER'});mocks.submit.mockResolvedValue({status:'pending',operationId:command.operationId,requestId:command.operationId,revision:1});});
it.each(['OWNER','MANAGER'])('admits %s through the distinct target-bound read/write and marks responses private',async role=>{
 mocks.session.mockResolvedValue({id:'OWNER',role});const get=await GET(new Request(url,{headers}),context),response=await POST(post(),context);expect(get.status).toBe(200);expect(response.status).toBe(202);expect(response.headers.get('cache-control')).toContain('no-store');expect(response.headers.get('vary')).toBe('Cookie');expect(mocks.read).toHaveBeenCalledWith('WORKER',undefined,undefined);expect(mocks.submit).toHaveBeenCalledWith('WORKER',expect.objectContaining({operationId:command.operationId}));
});
it.each(['EMPLOYEE','LEAD'])('denies %s before reading target information',async role=>{mocks.session.mockResolvedValue({id:'OWNER',role});expect((await GET(new Request(url,{headers}),context)).status).toBe(403);expect((await POST(post(),context)).status).toBe(403);expect(mocks.read).not.toHaveBeenCalled();expect(mocks.submit).not.toHaveBeenCalled();});
it('requires the current actor and originating session binding',async()=>{expect((await POST(post(command,{'x-nevora-actor':'OLD'}),context)).status).toBe(403);mocks.binding.mockResolvedValue(false);expect((await GET(new Request(url,{headers}),context)).status).toBe(403);expect(mocks.read).not.toHaveBeenCalled();expect(mocks.submit).not.toHaveBeenCalled();});
it('rejects injected actor/company/employee identity, unsafe origins and query fields',async()=>{for(const field of ['actorId','employeeId','workspaceId'])expect((await POST(post({...command,[field]:'FORGED'}),context)).status).toBe(400);expect((await POST(post(command,{origin:'https://foreign.invalid'}),context)).status).toBe(403);expect((await GET(new Request(url+'?employeeId=OTHER',{headers}),context)).status).toBe(400);expect(mocks.submit).not.toHaveBeenCalled();});
it('preserves commit uncertainty with the original operation and hides infrastructure errors',async()=>{mocks.submit.mockResolvedValue({status:'outcome-unknown',operationId:command.operationId});const response=await POST(post(),context);expect(response.status).toBe(503);expect(await response.json()).toEqual({state:'outcome_unknown',operationId:command.operationId});mocks.read.mockRejectedValue(Error('secret database diagnostic'));const failed=await GET(new Request(url,{headers}),context);expect(failed.status).toBe(503);expect(await failed.text()).not.toMatch(/secret|database|diagnostic/);});

it('accepts only complete bounded business dates for historical reads',async()=>{
 const read=(period:string)=>GET(new Request(url,{headers:{...headers,'x-nevora-timecard-period':period}}),context);
 expect((await read('2020-05-04/2020-05-10')).status).toBe(200);
 expect(mocks.read).toHaveBeenCalledWith('WORKER',{startDate:'2020-05-04',endDate:'2020-05-10'},undefined);
 for(const value of ['2020-05-04','2020-02-30/2020-03-01','2020-05-04/2021-05-04','2020-05-10/2020-05-04']){
   expect((await read(value)).status).toBe(400);
 }
 expect(mocks.read).toHaveBeenCalledTimes(1);
});

it('accepts an opaque assignment only with a bounded period and keeps query admission closed',async()=>{
 const h={...headers,'x-nevora-timecard-period':'2020-05-04/2020-05-10','x-nevora-published-assignment':encodeURIComponent('legacy:shift / 1')};
 expect((await GET(new Request(url,{headers:h}),context)).status).toBe(200);expect(mocks.read).toHaveBeenCalledWith('WORKER',{startDate:'2020-05-04',endDate:'2020-05-10'},'legacy:shift / 1');
 expect((await GET(new Request(url,{headers:{...headers,'x-nevora-published-assignment':'legacy:x'}}),context)).status).toBe(400);
 expect((await GET(new Request(url+'?shift=legacy:x',{headers:h}),context)).status).toBe(400);
});
