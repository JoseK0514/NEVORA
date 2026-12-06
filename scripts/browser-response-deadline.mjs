export async function runBeforeRecoveryDeadline(work,deadline){
 const remaining=deadline-performance.now();
 const expired=()=>Error('Browser response exceeded the original recovery deadline');
 if(!Number.isFinite(remaining)||remaining<=0)throw expired();
 let timer;
 try{
  const value=await Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{timer=setTimeout(()=>reject(expired()),remaining);})]);
  if(performance.now()>=deadline)throw expired();
  return value;
 }finally{clearTimeout(timer);}
}

export async function finishResponseByDeadline(response,deadline){
 return runBeforeRecoveryDeadline(async()=>{
  let result;
  try{result=await response.finished();}catch{throw Error('Browser response body failed');}
  if(result!==null)throw Error('Browser response body failed');
 },deadline);
}

/** Wait for the selected reader before a test deliberately navigates away. */
export function observePendingBrowserReads(page, {origin, pathname, method}) {
  const pending = new Set();
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin === origin && url.pathname === pathname && request.method() === method) pending.add(request);
  });
  page.on('requestfinished', request => pending.delete(request));
  page.on('requestfailed', request => pending.delete(request));
  return async function finishReads(deadline = performance.now() + 15000) {
    const startedWith = pending.size;
    await runBeforeRecoveryDeadline(async () => {
      while (pending.size && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
    }, deadline);
    return {startedWith, pending: pending.size};
  };
}
