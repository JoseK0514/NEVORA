import {beforeEach,it,expect,rs} from '@rstest/core';
const state=rs.hoisted(()=>({session:{id:'E1',role:'EMPLOYEE'} as {id:string;role:string}|null,read:rs.fn()}));
rs.mock('@/lib/auth/session',()=>({getSession:async()=>state.session,requireSessionMutationProof:async()=>({employee:state.session,sessionTokenHash:'a'.repeat(64)})}));
rs.mock('@/lib/timecards/history.server',()=>({readTimecardHistory:state.read}));
import {POST} from './route';
const selection={startDate:'2026-09-21',endDate:'2026-09-27',employeeId:'E1',revision:101,beforeRevision:2};
const req=(body:unknown=selection,headers:Record<string,string>={})=>new Request('https://example.test/api/timecards/history',{
 method:'POST',headers:{origin:'https://example.test','content-type':'application/json','x-nevora-timecards':'1','x-nevora-actor':'E1',...headers},body:JSON.stringify(body)});
beforeEach(()=>{state.session={id:'E1',role:'EMPLOYEE'};state.read.mockReset();state.read.mockResolvedValue({...selection,history:[],nextBeforeRevision:null});});
it('returns only admitted page requests through a private no-store response',async()=>{
 const response=await POST(req());expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toBe('no-store, private');
 expect(state.read).toHaveBeenCalledTimes(1);
});
it('refuses employee foreign history before calling the reader',async()=>{
 expect((await POST(req({...selection,employeeId:'OTHER'}))).status).toBe(403);expect(state.read).not.toHaveBeenCalled();
});
it('requires login and actor binding',async()=>{
 state.session=null;expect((await POST(req())).status).toBe(401);state.session={id:'E2',role:'OWNER'};
 expect((await POST(req())).status).toBe(403);expect(state.read).not.toHaveBeenCalled();
});
it.each<Record<string,string>>([{origin:'https://other.test'},{'sec-fetch-site':'cross-site'},{'x-nevora-timecards':''},{'content-type':'text/plain'}])('rejects invalid transport %j',async headers=>{
 expect((await POST(req(selection,headers))).status).toBe(403);expect(state.read).not.toHaveBeenCalled();
});
it.each([{...selection,beforeRevision:0},{...selection,revision:0},{...selection,extra:'foreign'},{}])('rejects malformed selection %j',async value=>{
 expect((await POST(req(value))).status).toBe(400);expect(state.read).not.toHaveBeenCalled();
});
