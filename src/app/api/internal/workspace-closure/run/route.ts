import { withWorkerWorkspace } from '@/lib/workspace-routing/worker.server';
import { workspaceMode } from '@/lib/workspace-routing/config.server';
import { workspaceRequestOrigin, workspaceRuntimeEnvironment } from '@/lib/workspace-routing/runtime-config.server';
import { readNotificationConfig } from '@/lib/notifications/config';
import { authorizeWorker } from '@/lib/notifications/worker-auth';
import { finalizeDueClosures } from '@/lib/workspace-closure/service.server';
import { closureNoticeSender, sendClosureNotices } from '@/lib/workspace-closure/notices.server';

export const runtime = 'nodejs';
export const maxDuration = 30;

/** Worker: close companies whose scheduled date has come, then send the employee notices that are due
 * (docs/native/company-closure-contract.md). Same bearer as the notification worker. */
export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  if (!authorizeWorker(request, readNotificationConfig(process.env).workerSecret)) return Response.json({ error: 'unauthorized' }, { status: 401, headers });
  try {
    return Response.json(await withWorkerWorkspace(workspaceMode() === 'isolated' ? workspaceRequestOrigin(request) ?? undefined : undefined, async () => {
      const closed = await finalizeDueClosures();
      const notices = await sendClosureNotices(closureNoticeSender(await workspaceRuntimeEnvironment(), request.headers));
      return { closed, ...notices };
    }), { headers });
  } catch { return Response.json({ error: 'worker_unavailable' }, { status: 503, headers }); }
}
export const POST = GET;
