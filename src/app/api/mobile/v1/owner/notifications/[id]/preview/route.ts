import { previewNotificationDestination } from '@/lib/data/portal-notification-list.server';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { readOwnerShiftChangeQueue, readOwnerTimeOffQueue } from '@/lib/native-api/owner-request-queue.server';
import { readNotificationConfig } from '@/lib/notifications/config';
import { safeNotificationOpenPath } from '@/lib/notifications/destinations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function shortName(name: string): string {
  const [first = '', last = ''] = name.trim().split(/\s+/u);
  const [initial] = last;
  return initial ? `${first} ${initial}.` : first;
}

export const GET = (request: Request, context: { params: Promise<{ id: string }> }) =>
  withNativeOwner(request, false, async proof => {
    const { id } = await context.params;
    const gone = () => nativeFailure('not_found', 404);
    if (id.length > 100 || !safeNotificationOpenPath(id)) return gone();

    const destination = await previewNotificationDestination(proof, id, readNotificationConfig(process.env).environment);
    if (!destination) return gone();
    const url = new URL(destination, 'https://nevora.invalid');
    const requestId = url.searchParams.get('requestId');
    if (!requestId || url.searchParams.get('tab') !== 'pending') return gone();

    const ready = (preview: object) => nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'ready', preview });
    if (url.pathname === '/app/requests') {
      const queue = await readOwnerTimeOffQueue(proof);
      if (queue.state !== 'ready') return nativeFailure('unavailable', 503);
      const row = queue.items.find(item => item.id === requestId);
      if (!row) return gone();
      return ready({
        kind: 'timeOff', requestId, name: shortName(row.employeeName), startDate: row.startDate, endDate: row.endDate,
        startAt: null, revision: null, approvable: row.ptoMinutes === null && row.ptoPolicyLabel === null,
      });
    }
    if (url.pathname === '/app/exchange') {
      const queue = await readOwnerShiftChangeQueue(proof, requestId);
      if (queue.state !== 'ready') return nativeFailure('unavailable', 503);
      const row = queue.items.find(item => item.id === requestId);
      if (!row) return gone();
      return ready({
        kind: 'shiftChange', requestId, name: shortName(row.employeeName), startDate: row.shift.date,
        endDate: row.otherShift?.date ?? row.shift.date, startAt: null, revision: row.revision,
        approvable: row.canApprove && row.notice === null,
      });
    }
    return gone();
  });
