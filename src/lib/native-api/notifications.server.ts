import 'server-only';
import { readClockerFaceAlert } from '@/lib/clocker/face-verification/open-alert.server';
import { faceAlertId } from '@/lib/clocker/face-verification/alerts.server';
import { openNotification, readPortalNotificationList } from '@/lib/data/portal-notification-list.server';
import { readNotificationConfig } from '@/lib/notifications/config';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeEmployee, withNativeOwner } from './http.server';
import { nativeDestination, parseOpenCommand, projectInbox } from './notifications';

type Role = 'OWNER' | 'EMPLOYEE';

/** The same environment the web inbox and its open link read. */
const environment = () => readNotificationConfig(process.env).environment;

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
  const path = await openNotification(proof, command.id, environment());
  return path ? opened(nativeDestination(path, role)) : gone();
}

/** GET lists the inbox; POST `{operation:"open", id}` checks one item (marking it read for Owners) and says where it leads. */
export function inboxRoutes(role: Role) {
  const guard = role === 'OWNER' ? withNativeOwner : withNativeEmployee;
  return {
    GET: (request: Request) => guard(request, false, list),
    POST: (request: Request) => guard(request, true, proof => open(request, proof, role)),
  };
}
