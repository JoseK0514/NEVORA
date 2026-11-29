import {runBeforeRecoveryDeadline} from './browser-response-deadline.mjs';

// Attention fixture document resets must let current notification GETs finish.
// This barrier does not classify or suppress any browser runtime diagnostic.
export function observeAttentionNotificationReads(page,origin){
 const pending=new Set();
 page.on('request',request=>{const url=new URL(request.url());if(url.origin===origin&&url.pathname==='/api/notifications'&&request.method()==='GET')pending.add(request);});
 page.on('requestfinished',request=>pending.delete(request));
 page.on('requestfailed',request=>pending.delete(request));
 return async function finishNotificationReads(deadline=performance.now()+15000){
  const startedWith=pending.size;
  await runBeforeRecoveryDeadline(async()=>{
   while(pending.size&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,20));
  },deadline);
  return {startedWith,pending:pending.size};
 };
}
