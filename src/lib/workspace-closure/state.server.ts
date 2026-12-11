import 'server-only';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import type { SqlExecutor } from '@/lib/notifications/types';

/** True when this company has closed, or its scheduled closure is due (docs/native/company-closure-contract.md).
 * Sign-in reads it after the password matched, so the answer reveals nothing to a stranger. Kept apart from the
 * closure service so the sign-in path doesn't load billing. A database without the closure table has none due. */
export async function workspaceClosed(executor: SqlExecutor = neonNotificationExecutor()): Promise<boolean> {
  const [row] = await executor.query<{ closed: boolean }>({ text: `SELECT EXISTS (SELECT 1 FROM workspaces WHERE singleton AND NOT active) AS closed`, values: [] });
  if (row?.closed) return true;
  try {
    const [due] = await executor.query<{ due: boolean }>({ text: `SELECT EXISTS (SELECT 1 FROM workspace_closures WHERE status = 'scheduled' AND closes_at <= clock_timestamp()) AS due`, values: [] });
    return !!due?.due;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && String((error as { code: unknown }).code) === '42P01') return false;
    throw error;
  }
}
