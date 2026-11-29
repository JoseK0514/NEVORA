import {runBeforeRecoveryDeadline} from './browser-response-deadline.mjs';

// A rendered report may have a silent freshness read in flight. Intentional
// fixture navigation must finish that read; rendering alone is not a barrier.
export function observeReportReads(page,origin){
 const pending=new Set();
 page.on('request',request=>{const url=new URL(request.url());if(url.origin===origin&&url.pathname==='/api/reports'&&request.method()==='POST')pending.add(request);});
 page.on('requestfinished',request=>pending.delete(request));
 page.on('requestfailed',request=>pending.delete(request));
 return async function finishReportReads(deadline=performance.now()+15000){
  const startedWith=pending.size;
  await runBeforeRecoveryDeadline(async()=>{
   while(pending.size&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,20));
  },deadline);
  return {startedWith,pending:pending.size};
 };
}
