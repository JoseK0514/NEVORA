/** The deliberate reload scenarios start from a fresh, rendered protected read. */
type Response = {url():string;request():{method():string};status():number;finished():Promise<unknown>;json():Promise<unknown>};
type Page = {
 waitForResponse(predicate:(response:Response)=>boolean,options:{timeout:number}):Promise<Response>;
 getByRole(role:'button',options:{name:string;exact:true}):{click(options:{timeout:number}):Promise<unknown>};
 locator(selector:string):{waitFor(options:{state:'attached';timeout:number}):Promise<unknown>};
};
export async function waitForAdvisorReadBeforeReload(page:Page,origin:string,timeout=20000){
 const deadline=performance.now()+timeout;
 const remaining=()=>{const ms=deadline-performance.now();if(ms<=0)throw Error('Advisor reload readiness exceeded its deadline');return ms;};
 // Promise.all installs the response listener first and consumes both failures,
 // including a click failure while the registered response wait is still pending.
 const [response] = await Promise.all([
  page.waitForResponse(response => response.url() === origin + '/api/owner/advisor' && response.request().method() === 'GET', {timeout: remaining()}),
  page.getByRole('button', {name: 'Refresh history', exact: true}).click({timeout: remaining()}),
 ]);
 if(response.status()!==200)throw Error('Advisor reload readiness requires a successful protected read');
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const complete=await Promise.race([response.finished(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Advisor reload readiness body exceeded its deadline')),remaining());})]);
  if(complete!==null)throw Error('Advisor reload readiness body failed');
 }finally{clearTimeout(timer);}
 const body=await response.json() as {briefing?:{observedAt?:unknown}};
 const observed=body?.briefing?.observedAt;
 if(typeof observed!=='string'||!Number.isFinite(Date.parse(observed)))throw Error('Advisor reload readiness lacks the rendered briefing receipt');
 // This exact datetime comes from the response, and is rendered only when the UI applies it.
 // JSON.stringify supplies a quoted CSS attribute value for the ISO timestamp.
 await page.locator('#oa-briefing time[datetime='+JSON.stringify(observed)+']').waitFor({state:'attached',timeout:remaining()});
 return {observedAt:observed,bodyFinished:true,uiApplied:true};
}
