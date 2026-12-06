import {afterEach, expect, it, rs} from '@rstest/core';
import {handleClockerPunch} from './punch-transport.server';
import type {PunchTransportDeps} from './punch-transport.server';
rs.mock('./devices.server',()=>({authenticateClockerDevice:async()=>{throw new TypeError('Synthetic private failure');}}));
const deps={enabled:true,security:{production:false},cookies:{get:()=>({value:'synthetic-private-cookie'})},executor:{}} as unknown as PunchTransportDeps;
afterEach(()=>{rs.restoreAllMocks();});
it('correlates an unavailable punch response with safe structured diagnostics',async()=>{
 const sink=rs.spyOn(console,'error').mockImplementation(()=>{});
 const response=await handleClockerPunch(new Request('http://127.0.0.1:1234/api/clocker/north/punch',{
  method:'POST',headers:{host:'127.0.0.1:1234',origin:'http://127.0.0.1:1234','content-type':'application/json','x-nevora-clocker':'1'},body:JSON.stringify({operation:'state'}),
 }),'north',deps);
 expect(response.status).toBe(503);
 expect(await response.json()).toMatchObject({state:'unavailable',code:'UNAVAILABLE'});
 const requestId=response.headers.get('x-nevora-request-id');
 expect(requestId).toMatch(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
 expect(sink).toHaveBeenCalledTimes(1);
 expect(JSON.parse(sink.mock.calls[0][0])).toEqual({event:'server_request_error',route:'/api/clocker/[location]/punch',requestId,errorClass:'TypeError'});
});
it('does not log normal invalid-input refusals',async()=>{
 const sink=rs.spyOn(console,'error').mockImplementation(()=>{});
 const response=await handleClockerPunch(new Request('http://127.0.0.1:1234/api/clocker/north/punch',{
  method:'POST',headers:{host:'127.0.0.1:1234',origin:'http://127.0.0.1:1234','content-type':'application/json','x-nevora-clocker':'1'},body:'{}',
 }),'north',deps);
 expect(response.status).toBe(400);
 expect(sink).not.toHaveBeenCalled();
 expect(response.headers.get('x-nevora-request-id')).toBeNull();
});
