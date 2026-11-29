import {observePendingBrowserReads} from './browser-response-deadline.mjs';

export function observeAttentionNotificationReads(page, origin) {
  return observePendingBrowserReads(page, {origin, pathname: '/api/notifications', method: 'GET'});
}

// A quiet network may precede hydration and its first notification GET. The
// healthy fixture must prove that reader actually completed in the new document.
export async function navigateAttentionScheduleReady({page,origin,navigate,sourceUnavailable=false,deadline=performance.now()+15000}) {
  const {finishResponseByDeadline,runBeforeRecoveryDeadline}=await import('./browser-response-deadline.mjs');
  const remaining=()=>Math.max(1,deadline-performance.now());
  let committed=false;const currentRequests=new WeakSet();
  const onCommit=frame=>{if(frame===page.mainFrame())committed=true;};
  const onRequest=request=>{if(committed)currentRequests.add(request);};
  page.on('framenavigated',onCommit);page.on('request',onRequest);
  try{return await runBeforeRecoveryDeadline(async()=>{
    const response=page.waitForResponse(value=>{
      try{const request=value.request(),url=new URL(value.url());return currentRequests.has(request)&&request.method()==='GET'&&request.frame()===page.mainFrame()&&url.origin===origin&&url.pathname==='/api/notifications'&&!url.search&&!url.hash;}catch{return false;}
    },{timeout:remaining()});
    const ready=runBeforeRecoveryDeadline(async()=>{
      const value=await response;
      if(value.status()!==(sourceUnavailable?503:200))throw Error('Attention notification status must match the fixture source state');
      await finishResponseByDeadline(value,deadline);
      const body=await runBeforeRecoveryDeadline(()=>value.json(),deadline);
      if(sourceUnavailable?body?.state!=='unavailable'||body.reason!=='read_failed':body?.state!=='ready'||body.kind!=='notifications')throw Error('Attention notification body must match the fixture source state');
    },deadline);
    await Promise.all([Promise.resolve().then(navigate),ready]);
    await page.locator('.portal-notification-bell[data-state="'+(sourceUnavailable?'unavailable':'ready')+'"]').waitFor({state:'visible',timeout:remaining()});
    await page.waitForLoadState('networkidle',{timeout:remaining()});
    return {notificationStarted:true,status:sourceUnavailable?503:200,bodyFinished:true,notificationReady:!sourceUnavailable,sourceUnavailable,networkIdle:true};
  },deadline);}finally{page.off('framenavigated',onCommit);page.off('request',onRequest);}
}
