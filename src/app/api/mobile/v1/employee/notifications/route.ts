import { inboxRoutes } from '@/lib/native-api/notifications.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The employee inbox (docs/native/notifications-inbox-contract.md). */
export const { GET, POST } = inboxRoutes('EMPLOYEE');
