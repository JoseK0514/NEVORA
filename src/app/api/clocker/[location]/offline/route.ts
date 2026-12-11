import { handleOfflineClocker } from '@/lib/clocker/offline-transport.server';
import { clockerSecurity } from '@/lib/clocker/setup.server';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { readFeatureFlags } from '@/lib/feature-flags';
import { workspaceCookies } from '@/lib/workspace-routing/cookies.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ location: string }> }) {
  const { location } = await params;
  const flags = readFeatureFlags(process.env);
  return handleOfflineClocker(request, location, {
    enabled: flags.clockerPunch && flags.clockerOffline,
    cookies: await workspaceCookies(),
    executor: neonNotificationExecutor(),
    security: await clockerSecurity(),
  });
}
