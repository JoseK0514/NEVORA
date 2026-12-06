import { expect, it, rs } from '@rstest/core';
import { routeRefreshFetch } from './route-refresh-fetch';
const current = () => 'https://example.test/app/reports?period=this-week';
it('keeps only the current protected route RSC alive while retaining request options and identity', async () => {
 const response = new Response('fixture'), native = rs.fn<typeof fetch>().mockResolvedValue(response);
 const read = routeRefreshFetch(native,current), controller = new AbortController();
 const url = new URL('https://example.test/app/reports?_rsc=opaque');
 const init = {headers:{RSC:'1'},credentials:'same-origin' as const,signal:controller.signal,cache:'no-store' as const,redirect:'error' as const};
 expect(await read(url,init)).toBe(response);
 expect(native).toHaveBeenCalledWith(url,{...init,keepalive:true});
 expect(init).not.toHaveProperty('keepalive');
});
it.each([
 ['https://other.test/app/reports',{headers:{RSC:'1'}}],
 ['/app/timecards',{headers:{RSC:'1'}}],
 ['/api/reports',{headers:{RSC:'1'}}],
 ['/app/reports',{headers:{RSC:'1'},method:'POST',body:'mutation'}],
 ['/app/reports',{headers:{RSC:'1','Next-Router-Prefetch':'1'}}],
 ['/app/reports',{headers:{RSC:'1','Next-Router-Segment-Prefetch':'/a'}}],
 ['/app/reports',{headers:{RSC:'0'}}],
 ['/app/reports',{headers:{RSC:'1'},keepalive:false}],
 ['/app/reports',{headers:{RSC:'1'},keepalive:true}],
] as const)('leaves unrelated or explicit request options unchanged: %s %j', async (input,init) => {
 const native=rs.fn<typeof fetch>().mockResolvedValue(new Response());await routeRefreshFetch(native,current)(input,init);
 expect(native.mock.calls[0]?.[1]).toBe(init);
});
it('retains Request inputs and lets init headers override their headers',async()=>{
 const input=new Request(current(),{headers:{RSC:'1'},credentials:'include'}),native=rs.fn<typeof fetch>().mockResolvedValue(new Response());
 await routeRefreshFetch(native,current)(input);expect(native).toHaveBeenCalledWith(input,{keepalive:true});
 const override={headers:{RSC:'0'}};await routeRefreshFetch(native,current)(input,override);expect(native.mock.calls[1]?.[1]).toBe(override);
});
it('propagates explicit abort and network failure without swallowing or replacing either',async()=>{
 const failure=new DOMException('explicit abort','AbortError'),native=rs.fn<typeof fetch>().mockRejectedValue(failure),controller=new AbortController();controller.abort();
 const read=routeRefreshFetch(native,current);await expect(read(current(),{headers:{RSC:'1'},signal:controller.signal})).rejects.toBe(failure);
 expect(native.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
 const network=new TypeError('network failure');native.mockRejectedValueOnce(network);await expect(read(current(),{headers:{RSC:'1'}})).rejects.toBe(network);
});
it('reads the current location per request and does not install twice',async()=>{
 let href=current();const native=rs.fn<typeof fetch>().mockResolvedValue(new Response()),read=routeRefreshFetch(native,()=>href);
 expect(routeRefreshFetch(read,()=>href)).toBe(read);href='https://example.test/app/timecards';const init={headers:{RSC:'1'}};
 await read(current(),init);expect(native.mock.calls[0]?.[1]).toBe(init);
});

it('keeps the current route ancestor Flight read alive during the same refresh',async()=>{
 const native=rs.fn<typeof fetch>().mockResolvedValue(new Response());
 await routeRefreshFetch(native,current)('/app?_rsc=root',{headers:{RSC:'1'}});
 expect(native).toHaveBeenCalledWith('/app?_rsc=root',{headers:{RSC:'1'},keepalive:true});
 const init={headers:{RSC:'1'}};await routeRefreshFetch(native,()=> 'https://example.test/application')('/app',init);
 expect(native.mock.calls[1]?.[1]).toBe(init);
});
