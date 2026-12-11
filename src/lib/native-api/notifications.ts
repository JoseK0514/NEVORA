import type { EmployeeNotificationItem, EmployeeNotificationSubject, EmployeeViewSnapshot } from '@/lib/employee-view';
import { safeNotificationOpenPath } from '@/lib/notifications/destinations';
import { notificationKindFor } from '@/lib/notification-facts';
import { FACE_ALERT_EVENT } from '@/lib/clocker/face-verification/contracts';

/**
 * The native inbox (docs/native/notifications-inbox-contract.md). The server sends facts; the app writes the sentence
 * in the person's language, as the web list does. Nothing here grants access: every item came from the guarded read.
 */
/** The item's fixed category. Owner-only kinds come from the Owner list's fixed labels, which name the source kind. */
export type NativeInboxKind = 'STAFF_TASK' | 'SCHEDULE' | 'TIME_OFF' | 'EXCHANGE' | 'CALLOUT' | 'AVAILABILITY' | 'SELF_TEST' | 'COMMUNICATION'
  | 'PAYROLL_STATEMENT' | 'MANAGER_SUMMARY' | 'PAYROLL_PREPARATION' | 'MISSED_CLOCK_IN' | 'CLOCKER_PHOTO' | 'OPEN_SHIFT_CLAIM';

const OWNER_KINDS: Readonly<Record<string, NativeInboxKind>> = {
  'Operations need review': 'MANAGER_SUMMARY', 'Payroll preparation update': 'PAYROLL_PREPARATION', 'Someone hasn’t clocked in': 'MISSED_CLOCK_IN',
};

export function inboxKind(item: Pick<EmployeeNotificationItem, 'label' | 'eventType'>): NativeInboxKind | null {
  if(item.eventType==='OPEN_SHIFT_CLAIM')return 'OPEN_SHIFT_CLAIM';
  if (item.eventType === FACE_ALERT_EVENT) return 'CLOCKER_PHOTO';
  return notificationKindFor(item) ?? (Object.hasOwn(OWNER_KINDS, item.label) ? OWNER_KINDS[item.label] : null);
}

export type NativeInboxItem = {
  id: string;
  kind: NativeInboxKind | null;
  type: string | null;
  at: string;
  read: boolean;
  /** What the item still asks of the person, as the web list says it; null when that can't be read right now. */
  action: 'required' | 'available' | 'complete' | 'none' | null;
  outcome: string | null;
  names: string[];
  count: number | null;
  subject: EmployeeNotificationSubject | null;
};

export type NativeInbox =
  | { state: 'ready'; timeZone: string | null; complete: boolean; unread: number; items: NativeInboxItem[] }
  | { state: 'unavailable' | 'denied' };

export function projectInboxItem(item: EmployeeNotificationItem): NativeInboxItem {
  return {
    id: item.id,
    kind: inboxKind(item),
    type: item.eventType ?? null,
    at: item.at,
    // "Confirmed" (a schedule week or an update the person acknowledged) has been read too.
    read: item.reviewState === 'read' || item.reviewState === 'confirmed',
    action: item.actionState && item.actionState !== 'unavailable' ? item.actionState : null,
    outcome: item.outcome ?? null,
    names: item.names ?? [],
    count: typeof item.count === 'number' ? item.count : null,
    subject: item.subject ?? null,
  };
}

export function projectInbox(snapshot: EmployeeViewSnapshot): NativeInbox {
  if (snapshot.state === 'unavailable') return { state: snapshot.reason === 'access_denied' ? 'denied' : 'unavailable' };
  if (snapshot.kind !== 'notifications') return { state: 'unavailable' };
  const items = snapshot.items.map(projectInboxItem);
  return {
    state: 'ready',
    timeZone: snapshot.timeZone ?? null,
    complete: snapshot.coverage === 'complete',
    unread: items.filter(item => !item.read).length,
    items,
  };
}

export type NativeDestination =
  | { screen: 'home' | 'pay' | 'none' }
  | { screen: 'requests'; id?: string }
  | { screen: 'updates'; id: string | null }
  | { screen: 'schedule' | 'availability'; week: string };

const UPDATE_PATH = /^\/app\/updates(?:\/([A-Za-z0-9-]{1,100}))?$/;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Where a web destination leads in the app. Only screens the app has are named; everything else is `none`, which
 * leaves the person in the inbox. `path` is already a validated local path (safeReturnTo).
 */
export function nativeDestination(path: string, role: 'OWNER' | 'EMPLOYEE'): NativeDestination {
  let url: URL;
  try { url = new URL(path, 'https://nevora.invalid'); } catch { return { screen: 'none' }; }
  if (url.origin !== 'https://nevora.invalid') return { screen: 'none' };
  const week = url.searchParams.get('week');
  // A team update, on either side: the Employee reads and confirms it, the Owner sees who confirmed. The screen still
  // reads it through the guarded Updates route, so naming the id here grants nothing.
  const update = UPDATE_PATH.exec(url.pathname);
  if (update) return { screen: 'updates', id: update[1] && update[1] !== 'compose' ? update[1] : null };
  switch (url.pathname) {
    case '/app/checklists':
    case '/app':
    case '/app/inbox':
      return { screen: 'home' };
    case '/app/exchange/open-shifts':
      return role==='OWNER'?{screen:'home'}:{screen:'none'};
    case '/app/requests':
    case '/app/exchange': {
      const id = url.searchParams.get('requestId');
      if (!id) return { screen: 'requests' };
      return { screen: 'requests', id: `${url.pathname === '/app/requests' ? 't' : 'c'}-${id}` };
    }
    case '/app/schedule':
      // Owners get a schedule in the app in Phase 1.
      return role === 'EMPLOYEE' && week && ISO_DAY.test(week) ? { screen: 'schedule', week } : { screen: 'none' };
    case '/app/availability':
      return role === 'EMPLOYEE' && week && ISO_DAY.test(week) ? { screen: 'availability', week } : { screen: 'none' };
    case '/app/my-pay':
      // The Employee's pay stubs (Time → Pay). An Owner's uploads stay on the web.
      return role === 'EMPLOYEE' ? { screen: 'pay' } : { screen: 'none' };
    default:
      return { screen: 'none' };
  }
}

/** `{operation: "open", id}`; null for anything else. */
export function parseOpenCommand(body: unknown): { id: string } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  if (Object.keys(record).some(key => key !== 'operation' && key !== 'id')) return null;
  if (record.operation !== 'open' || typeof record.id !== 'string') return null;
  // The web open link's own id rule; the mark-read itself also caps ids at 100.
  return record.id.length <= 100 && safeNotificationOpenPath(record.id) ? { id: record.id } : null;
}
