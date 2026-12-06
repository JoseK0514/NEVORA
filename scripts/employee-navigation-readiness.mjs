import assert from 'node:assert/strict';

/** A native tap can replace the document before Playwright's next evaluate.
 * Keep its evidence in the runner, not on the window that navigation retires. */
export async function createNavigationTouchObserver(page) {
 const channel='__nevoraNavigationTouchEvidence';
 let pending=null;
 await page.exposeBinding(channel,(source,event)=>{
  if(source.frame!==page.mainFrame()||!pending||event?.trusted!==true||event.href!==pending.href)return;
  pending.resolve({trusted:true,href:new URL(event.href).pathname,sourcePath:event.sourcePath});
 });
 return async (destination,action,{timeout=5000}={})=>{
  assert.equal(pending,null,'Navigation touch observations must not overlap');
  const href=await destination.evaluate(element=>element.href);
  let resolve;const observed=new Promise(done=>{resolve=done;});pending={href,resolve};
  await page.evaluate(({channel,href})=>{
   const listener=event=>{
    const link=event.target instanceof Element?event.target.closest('a'):null;
    if(link?.href===href&&event.isTrusted)void window[channel]({trusted:event.isTrusted,href:link.href,sourcePath:location.pathname}).catch(()=>{});
   };
   document.addEventListener('touchstart',listener,{capture:true,passive:true});
   window[channel+'Cleanup']=()=>document.removeEventListener('touchstart',listener,true);
  },{channel,href});
  let timer;
  try{
   await action();
   const evidence=await Promise.race([observed,new Promise(done=>{timer=setTimeout(()=>done(null),timeout);})]);
   assert(evidence,'Native mobile navigation dispatched touchstart');
   return evidence;
  }finally{
   clearTimeout(timer);pending=null;
   // Only QA listener cleanup can lose its context when the tap navigates.
   await page.evaluate(channel=>{window[channel+'Cleanup']?.();delete window[channel+'Cleanup'];},channel).catch(()=>{});
  }
 };
}

/** networkidle alone can precede hydration's protected read. A destination and
 * the hub returned to by Back must have released their own authorized data. */
export async function waitForEmployeeNavigationRead(page,kind,{timeout=15000}={}) {
 const scopes={exchange:{path:'/app/exchange',selector:'[data-exchange-state="ready"]'},openShifts:{path:'/app/exchange',selector:'[data-requests-state="ready"]'},hub:{path:'/app/requests/hub',selector:'[data-requests-state="ready"]'}};
 const scope=scopes[kind];assert(scope,'Known employee navigation read');
 await page.waitForURL(url=>url.pathname===scope.path,{timeout});
 await page.waitForFunction(({path,selector})=>location.pathname===path&&!!document.querySelector(selector),scope,{timeout});
 return {path:scope.path,state:'ready'};
}
