import { expect, it, rs } from '@rstest/core';
 // Resolve the existing repository alias to its real module in Vitest.
rs.mock('../../../../lib/auth/session', () => ({ getSession: async () => null }));
import type { NotificationIntent, NotificationStateRepository, RecipientAccess } from '../../../../lib/notifications/types';
async function api() { const m = await import('../../../../lib/notifications/open').catch(() => ({})); expect(m).toHaveProperty('createNotificationOpenHandler'); return m as typeof import('../../../../lib/notifications/open'); }
const now = new Date('2026-10-02T12:00:00Z');
const intent = { id: 'fictional', employeeId: 'employee', environment: 'test', source: { kind: 'TIME_OFF', id: 'request', version: 'current' }, effectiveVersion: 'current', expiresAt: '2026-10-03T12:00:00Z' } as NotificationIntent;
const access: RecipientAccess = { employeeId: 'employee', role: 'EMPLOYEE', active: true, allowedLocationIds: ['2'] };
const session = { id: 'employee', firstName: 'F', lastName: 'T', role: 'EMPLOYEE' as const, primaryLocationId: '2' };
function repo(): NotificationStateRepository { return { findIntent: async () => intent, recipientAccess: async () => access, check: async () => ({ deliverable: true, reason: 'current', effectiveVersion: 'current', expiresAt: intent.expiresAt, destination: '/app/requests?tab=my&requestId=request' }), readSource: async () => null, listReminderCandidates: async () => [] }; }
const request = () => new Request('https://fuel.example/app/notifications/open?notificationId=fictional');
it('signed_out_tap_preserves_only_safe_notification_guard_return', async () => { const m = await api(); const result = await m.createNotificationOpenHandler({ session: async () => null, state: repo(), environment: 'test', clock: () => now })(request()); expect(result.status).toBe(303); expect(result.headers.get('location')).toBe('/login?returnTo=%2Fapp%2Fnotifications%2Fopen%3FnotificationId%3Dfictional'); });
it('current_owner_source_access_returns_existing_destination_without_mutations', async () => { const m = await api(); const r = await m.createNotificationOpenHandler({ session: async () => session, state: repo(), environment: 'test', clock: () => now })(request()); expect(r.status).toBe(303); expect(r.headers.get('location')).toBe('/app/requests?tab=my&requestId=request#request-request'); expect(r.headers.get('cache-control')).toBe('no-store'); });
it.each(['wrong_user', 'deleted_request', 'superseded_revision', 'changed_role', 'changed_location', 'denied_source', 'expired', 'wrong_environment', 'unsafe_destination'])('tap_%s_is_generically_unavailable', async (kind) => { const m = await api(); const r = repo(); if (kind === 'wrong_user')
    r.findIntent = async () => ({ ...intent, employeeId: 'foreign' }); if (kind === 'deleted_request')
    r.findIntent = async () => null; if (kind === 'expired')
    r.findIntent = async () => ({ ...intent, expiresAt: '2026-10-01T12:00:00Z' }); if (kind === 'wrong_environment')
    r.findIntent = async () => ({ ...intent, environment: 'production' }); if (kind === 'changed_role')
    r.recipientAccess = async () => ({ ...access, role: 'MANAGER' }); if (kind === 'changed_location')
    r.recipientAccess = async () => ({ ...access, allowedLocationIds: [] }); if (['denied_source', 'changed_location'].includes(kind))
    r.check = async () => ({ deliverable: false, reason: 'denied', effectiveVersion: 'current', expiresAt: intent.expiresAt }); if (kind === 'superseded_revision')
    r.check = async () => ({ deliverable: true, reason: 'current', effectiveVersion: 'newer', expiresAt: intent.expiresAt, destination: '/app/requests?tab=my' }); if (kind === 'unsafe_destination')
    r.check = async () => ({ deliverable: true, reason: 'current', effectiveVersion: 'current', expiresAt: intent.expiresAt, destination: 'https://evil.test' }); const result = await m.createNotificationOpenHandler({ session: async () => session, state: r, environment: 'test', clock: () => now })(request()); expect(result.status).toBe(404); expect(await result.text()).toBe('This notification is unavailable.'); });
it.each(['extra_query', 'duplicate_id', 'unsafe_id'])('malformed_%s_does_not_reach_any_business_reads', async (kind) => { const m = await api(); let reads = 0; const r = repo(); r.findIntent = async () => { reads++; return intent; }; const suffix = kind === 'extra_query' ? 'notificationId=fictional&href=https://evil.test' : kind === 'duplicate_id' ? 'notificationId=fictional&notificationId=foreign' : 'notificationId=..%2Fforeign'; const result = await m.createNotificationOpenHandler({ session: async () => session, state: r, environment: 'test', clock: () => now })(new Request(`https://fuel.example/app/notifications/open?${suffix}`)); expect(result.status).toBe(404); expect(reads).toBe(0); });
it('source_storage_failure_is_generic_and_does_not_expose_details', async () => { const m = await api(); const r = repo(); r.check = async () => { throw new Error('private source details'); }; const result = await m.createNotificationOpenHandler({ session: async () => session, state: r, environment: 'test', clock: () => now })(request()); expect(result.status).toBe(404); expect(await result.text()).toBe('This notification is unavailable.'); });
it('production_route_adapter_keeps_signed_out_return_without_app_layout_redirect', async () => { const { GET } = await import('./route'); const r = await GET(request()); expect(r.status).toBe(303); expect(r.headers.get('location')).toBe('/login?returnTo=%2Fapp%2Fnotifications%2Fopen%3FnotificationId%3Dfictional'); });

it('safe rooted redirect resolves on the browser origin despite a divergent internal request origin',async()=>{
 const m=await api(),state=repo(),mutate=rs.fn();Object.assign(state,{markRead:mutate,acknowledge:mutate});
 const response=await m.createNotificationOpenHandler({session:async()=>session,state,environment:'test',clock:()=>now})(new Request('http://localhost:43210/app/notifications/open?notificationId=fictional'));
 const location=response.headers.get('location');expect(response.status).toBe(303);expect(location).toBe('/app/requests?tab=my&requestId=request#request-request');
 expect(new URL(location!,'http://127.0.0.1:43210').href).toBe('http://127.0.0.1:43210/app/requests?tab=my&requestId=request#request-request');expect(mutate).not.toHaveBeenCalled();
});
it.each(['https://evil.test','//evil.test/app','/\\evil.test','/app/requests?tab=my\n','/app/requests?requestId=%0D%0Aevil'])('redirect continues to reject unsafe destination %j',async destination=>{
 const m=await api(),state=repo();state.check=async()=>({deliverable:true,reason:'current',effectiveVersion:'current',expiresAt:intent.expiresAt,destination});
 const response=await m.createNotificationOpenHandler({session:async()=>session,state,environment:'test',clock:()=>now})(request());expect(response.status).toBe(404);expect(response.headers.has('location')).toBe(false);
});

it.each([['en','Back to notifications'],['es','Volver a notificaciones']])('offers a private recovery link for an unavailable notice in %s',async(lang,label)=>{
 const m=await api(), r=repo();r.findIntent=async()=>null;
 const url='http://localhost/app/notifications/open?notificationId=fictional';
 const result=await m.createNotificationOpenHandler({session:async()=>session,state:r,environment:'test',clock:()=>now})(new Request(url,{headers:{Accept:'text/html',Cookie:'nv-portal-lang='+lang}}));
 expect(result.status).toBe(404);expect(result.headers.get('cache-control')).toContain('no-store');
 const html=await result.text();expect(html).toContain('lang="'+lang+'"');expect(html).toContain('href="/app/notifications"');expect(html).toContain(label);expect(html).not.toContain('fictional');
});
