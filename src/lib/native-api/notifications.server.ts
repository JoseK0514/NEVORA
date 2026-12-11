import 'server-only';
import { readClockerFaceAlert } from '@/lib/clocker/face-verification/open-alert.server';
import { faceAlertId } from '@/lib/clocker/face-verification/alerts.server';
import { readEmployeeAttentionDetail, recordEmployeeAttentionReceipt } from '@/lib/data/employee-attention-receipts.server';
import { openEmployeeNotification, openNotification, readPortalNotificationList } from '@/lib/data/portal-notification-list.server';
import { neonNotificationExecutor } from '@/lib/data/notification-transactions';
import { readNotificationConfig } from '@/lib/notifications/config';
import type { SqlExecutor } from '@/lib/notifications/types';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeEmployee, withNativeOwner } from './http.server';
import { nativeDestination, parseOpenCommand, projectInbox } from './notifications';

type Role = 'OWNER' | 'EMPLOYEE';

/** The same environment the web inbox and its open link read. */
const environment = () => readNotificationConfig(process.env).environment;

/** Opening a decision can record a read for the exact authorized source version. A required action keeps its own receipt. */
export async function openNativeEmployeeNotification(
  proof: SessionMutationProof, id: string, notificationEnvironment: unknown, executor: SqlExecutor = neonNotificationExecutor(),
): Promise<string | null> {
  const item = await openEmployeeNotification(proof, id, notificationEnvironment, executor);
  if (!item) return null;
  const { destination, source } = item;
  if (source.kind !== 'TIME_OFF' && source.kind !== 'EXCHANGE' && source.kind !== 'SCHEDULE') return destination;
  if (source.kind === 'TIME_OFF' && !['APPROVED', 'DENIED', 'CANCELLED'].includes(source.version)) return destination;
  const detail = await readEmployeeAttentionDetail(proof, { kind: source.kind, id: source.id, version: '' }, executor);
  if (detail.state !== 'ready' || detail.read || !detail.intent) return destination;
  const version = source.kind === 'TIME_OFF' ? detail.detail.status : detail.ref.version;
  if (version === source.version) {
    await recordEmployeeAttentionReceipt(proof, { kind: 'MARK_READ', ref: detail.ref, ...detail.intent }, executor);
  }
  return destination;
}

async function list(proof: SessionMutationProof): Promise<Response> {
  const snapshot = await readPortalNotificationList(proof, environment()).catch(() => null);
  const inbox = snapshot ? projectInbox(snapshot) : { state: 'unavailable' as const };
  if (inbox.state === 'ready') return nativeJson({ apiVersion: NATIVE_API_VERSION, ...inbox });
  return inbox.state === 'denied' ? nativeFailure('denied', 403) : nativeFailure('unavailable', 503);
}

async function open(request: Request, proof: SessionMutationProof, role: Role): Promise<Response> {
  const command = parseOpenCommand(await readNativeJson(request, 1024));
  if (!command) return nativeFailure('invalid', 400);
  const gone = () => nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'gone' }, 404);
  const opened = (destination: ReturnType<typeof nativeDestination>) => nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'opened', destination });
  // Clocker photo alerts are Owner items with their own read state; reviewing the photos stays on the web for now.
  if (faceAlertId(command.id)) {
    if (role !== 'OWNER') return gone();
    return (await readClockerFaceAlert(proof, command.id, true)) ? opened({ screen: 'none' }) : gone();
  }
  const path = role === 'EMPLOYEE'
    ? await openNativeEmployeeNotification(proof, command.id, environment())
    : await openNotification(proof, command.id, environment());
  return path ? opened(nativeDestination(path, role)) : gone();
}

/** GET lists the inbox; POST checks one item, records reads when eligible and says where it leads. */
export function inboxRoutes(role: Role) {
  const guard = role === 'OWNER' ? withNativeOwner : withNativeEmployee;
  return {
    GET: (request: Request) => guard(request, false, list),
    POST: (request: Request) => guard(request, true, proof => open(request, proof, role)),
  };
}
