import {withWorkerWorkspace} from '@/lib/workspace-routing/worker.server';
import {workspaceMode} from '@/lib/workspace-routing/config.server';
import {firstReleaseEnabled} from '@/lib/first-release';
import {readNativeProviderConfig} from '@/lib/native-push/providers/config';
import {workspaceRuntimeEnvironment, workspaceRequestOrigin} from '@/lib/workspace-routing/runtime-config.server';
import { readNotificationConfig, loadWorkspaceNotificationConfig } from '../../../../../lib/notifications/config';
import { authorizeWorker } from '../../../../../lib/notifications/worker-auth';
import { createWorkerDeps, runWorker } from '../../../../../lib/notifications/worker';
export const runtime = 'nodejs';
export const maxDuration = 30;
async function handle(request: Request, maintenance:boolean) {
  const config = readNotificationConfig(process.env);
  const headers = { 'Cache-Control': 'no-store' };
  if (!authorizeWorker(request, config.workerSecret)) return Response.json({ error: 'unauthorized' }, { status: 401, headers });
  const cursor=new URL(request.url).searchParams.get('cursor')??undefined;
  if(cursor!==undefined && !/^(EXCHANGE|CALLOUT):[A-Za-z0-9_-]{1,128}$/.test(cursor))return Response.json({error:'invalid_cursor'},{status:400,headers});
  try { return Response.json(await withWorkerWorkspace(workspaceMode()==='isolated'?workspaceRequestOrigin(request)??undefined:undefined,async()=>{
    const scopedConfig=await loadWorkspaceNotificationConfig(process.env);
    let checklistNativeTestAccountIds:readonly string[]|undefined;
    // Only the authenticated, workspace-bound POST may admit first-release
    // Sandbox checklist intents. Web delivery and other reminder gates stay closed.
    if(maintenance && firstReleaseEnabled() && scopedConfig.featureEnabled && scopedConfig.environment==='test'){
      const native=readNativeProviderConfig(await workspaceRuntimeEnvironment(process.env));
      if(native.deliveryEnabled && native.apns?.provider==='apns-sandbox' && native.apns.environment===scopedConfig.environment && native.apns.origin===scopedConfig.portalOrigin)
        checklistNativeTestAccountIds=native.testAccountIds;
    }
    return runWorker('reminders',createWorkerDeps(scopedConfig,undefined,{kind:'request',headers:request.headers}),{maintenance,cursor,checklistNativeTestAccountIds});
  }), { headers }); }
  catch { return Response.json({ error: 'worker_unavailable' }, { status: 503, headers }); }
}
export const GET=(request:Request)=>handle(request,false);
export const POST=(request:Request)=>handle(request,true);
