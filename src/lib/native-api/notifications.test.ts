import {expect, it} from '@rstest/core';
import type {EmployeeNotificationItem} from '@/lib/employee-view';
import {inboxKind, nativeDestination, parseOpenCommand, projectInbox, projectInboxItem} from './notifications';

const item = (over: Partial<EmployeeNotificationItem> = {}): EmployeeNotificationItem => ({
  id: 'n-1', label: 'Time off approved', at: '2026-12-05T14:00:00.000Z', href: '/app/notifications/open?notificationId=n-1',
  eventType: 'TIME_OFF_APPROVED', outcome: 'APPROVED', names: ['Luis Ortiz'], count: null,
  subject: {kind: 'requestDate', startDate: '2026-12-15', endDate: '2026-12-16'}, reviewState: 'unread', actionState: 'complete', ...over,
});
const ready = (items: EmployeeNotificationItem[], coverage: 'complete' | 'partial' = 'complete') =>
  ({state: 'ready' as const, observedAt: '2026-12-05T14:00:00.000Z', validForMs: 30000, kind: 'notifications' as const, timeZone: 'America/Puerto_Rico', coverage, items});

it('sends facts, not a sentence, and never the web link or label', () => {
  const projected = projectInboxItem(item());
  expect(projected).toEqual({id: 'n-1', kind: 'TIME_OFF', type: 'TIME_OFF_APPROVED', at: '2026-12-05T14:00:00.000Z', read: false, action: 'complete',
    outcome: 'APPROVED', names: ['Luis Ortiz'], count: null, subject: {kind: 'requestDate', startDate: '2026-12-15', endDate: '2026-12-16'}});
  expect(Object.keys(projected)).not.toContain('href');
  expect(Object.keys(projected)).not.toContain('label');
});

it('treats a confirmed item as read, passes the action state through, and turns missing facts into empty', () => {
  expect(projectInboxItem(item({reviewState: 'confirmed', actionState: 'complete'})).read).toBe(true);
  expect(projectInboxItem(item({reviewState: 'unavailable'})).read).toBe(false);
  expect(projectInboxItem(item({actionState: 'required'})).action).toBe('required');
  expect(projectInboxItem(item({actionState: 'available'})).action).toBe('available');
  expect(projectInboxItem(item({actionState: 'unavailable'})).action).toBeNull();
  expect(projectInboxItem(item({actionState: undefined})).action).toBeNull();
  expect(projectInboxItem(item({eventType: undefined, outcome: undefined, names: undefined, count: undefined, subject: undefined})))
    .toMatchObject({type: null, outcome: null, names: [], count: null, subject: null});
});

it('counts the unread items and says when the list is partial', () => {
  expect(projectInbox(ready([item(), item({id: 'n-2', reviewState: 'read'}), item({id: 'n-3'})]))).toMatchObject({state: 'ready', unread: 2, complete: true, timeZone: 'America/Puerto_Rico'});
  expect(projectInbox(ready([], 'partial'))).toMatchObject({state: 'ready', unread: 0, complete: false, items: []});
  expect(projectInbox({state: 'unavailable', reason: 'access_denied'})).toEqual({state: 'denied'});
  expect(projectInbox({state: 'unavailable', reason: 'read_failed'})).toEqual({state: 'unavailable'});
});

it('names the kind from the event type, the Owner list’s fixed labels and Clocker photo alerts, and nothing else', () => {
  expect(inboxKind({label: 'Time-off update', eventType: 'TIME_OFF_DENIED'})).toBe('TIME_OFF');
  expect(inboxKind({label: 'Time-off update'})).toBe('TIME_OFF');
  expect(inboxKind({label: 'Operations need review', eventType: 'MANAGER_REVIEW'})).toBe('MANAGER_SUMMARY');
  expect(inboxKind({label: 'Someone hasn’t clocked in', eventType: 'MISSED_CLOCK_IN'})).toBe('MISSED_CLOCK_IN');
  expect(inboxKind({label: 'Punch photo needs review', eventType: 'CLOCKER_FACE_REVIEW'})).toBe('CLOCKER_PHOTO');
  expect(inboxKind({label: 'Something new', eventType: 'NEW_THING'})).toBeNull();
});

it('maps web destinations to the screens the app has, and everything else to none', () => {
  expect(nativeDestination('/app/schedule?week=2026-12-07', 'EMPLOYEE')).toEqual({screen: 'schedule', week: '2026-12-07'});
  expect(nativeDestination('/app/schedule?week=2026-12-07', 'OWNER')).toEqual({screen: 'none'});
  expect(nativeDestination('/app/schedule?week=next', 'EMPLOYEE')).toEqual({screen: 'none'});
  expect(nativeDestination('/app/requests?tab=my&requestId=r-1', 'EMPLOYEE')).toEqual({screen: 'requests', id: 't-r-1'});
  expect(nativeDestination('/app/requests?tab=pending&requestId=r-1', 'OWNER')).toEqual({screen: 'requests', id: 't-r-1'});
  expect(nativeDestination('/app/exchange?tab=available&requestId=x-1', 'EMPLOYEE')).toEqual({screen: 'requests', id: 'c-x-1'});
  expect(nativeDestination('/app/availability?week=2026-12-07', 'EMPLOYEE')).toEqual({screen: 'availability', week: '2026-12-07'});
  expect(nativeDestination('/app/inbox', 'OWNER')).toEqual({screen: 'home'});
  expect(nativeDestination('/app', 'EMPLOYEE')).toEqual({screen: 'home'});
  expect(nativeDestination('/app/updates/u-1', 'EMPLOYEE')).toEqual({screen: 'updates', id: 'u-1'});
  expect(nativeDestination('/app/updates/u-1', 'OWNER')).toEqual({screen: 'updates', id: 'u-1'});
  expect(nativeDestination('/app/updates', 'OWNER')).toEqual({screen: 'updates', id: null});
  expect(nativeDestination('/app/updates/compose', 'OWNER')).toEqual({screen: 'updates', id: null});
  expect(nativeDestination('/app/updates/a/b', 'EMPLOYEE')).toEqual({screen: 'none'});
  expect(nativeDestination('/app/my-pay?statement=s-1', 'EMPLOYEE')).toEqual({screen: 'pay'});
  expect(nativeDestination('/app/my-pay', 'OWNER')).toEqual({screen: 'none'});
  expect(nativeDestination('/app/pay', 'EMPLOYEE')).toEqual({screen: 'none'});
});

it('accepts only {operation: "open", id} with the web link’s id rule', () => {
  expect(parseOpenCommand({operation: 'open', id: 'n-1'})).toEqual({id: 'n-1'});
  expect(parseOpenCommand({operation: 'open', id: 'clocker-face-3f1c2b9a-1d2e-4f5a-8b6c-7d8e9f0a1b2c'})).not.toBeNull();
  for (const bad of [null, [], 'open', {operation: 'read', id: 'n-1'}, {operation: 'open'}, {operation: 'open', id: ''}, {operation: 'open', id: 'a/../b'},
    {operation: 'open', id: 'x'.repeat(101)}, {operation: 'open', id: 'n-1', employeeId: '7'}, {operation: 'open', id: 7}]) {
    expect(parseOpenCommand(bad)).toBeNull();
  }
});

it('checklist reminders are visible native facts and open Today on Home',()=>{
 expect(inboxKind(item({eventType:'CHECKLIST_DUE',label:'Checklist due soon'}))).toBe('STAFF_TASK');
 expect(inboxKind(item({eventType:'CHECKLIST_LATE',label:'Checklist overdue'}))).toBe('STAFF_TASK');
 expect(nativeDestination('/app/checklists','EMPLOYEE')).toEqual({screen:'home'});
});
