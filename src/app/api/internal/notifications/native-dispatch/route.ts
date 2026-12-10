import { runNativeEnvironmentWorker } from '@/lib/native-push/runtime';
import { authorizeWorker } from '@/lib/notifications/worker-auth';
import { workspaceMode } from '@/lib/workspace-routing/config.server';
import { workspaceRequestOrigin } from '@/lib/workspace-routing/runtime-config.server';
import { withWorkerWorkspace } from '@/lib/workspace-routing/worker.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const headers = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  const env = process.env;
  if (!authorizeWorker(request, env.CRON_SECRET) && !authorizeWorker(request, env.NOTIFICATION_WORKER_SECRET)) {
    return Response.json({ error: 'unauthorized' }, { status: 401, headers });
  }
  if (env.NATIVE_PUSH_SCHEDULE_ENABLED !== 'true') return Response.json({ disabled: true }, { headers });
  try {
    const origin = workspaceMode() === 'isolated' ? workspaceRequestOrigin(request) ?? undefined : undefined;
    const result = await withWorkerWorkspace(origin, () => runNativeEnvironmentWorker(env));
    return Response.json(result, { headers });
  } catch {
    return Response.json({ error: 'worker_unavailable' }, { status: 503, headers });
  }
}

export const POST = GET;
