import {generateKeyPairSync} from 'node:crypto';
import { afterEach, expect, it, rs } from '@rstest/core';
import { fixture } from '../../../../lib/notifications/worker.test-support';
import type { WorkerDeps } from '../../../../lib/notifications/worker';
const state = rs.hoisted(() => ({ deps: undefined as WorkerDeps | undefined, factory: rs.fn(), workspace: rs.fn() }));
rs.mock('@/lib/db', () => ({ getDb: rs.fn() }));
rs.mock('../../../../lib/notifications/worker',  () => ({ ...rs.requireActual<typeof import("../../../../lib/notifications/worker")>("../../../../lib/notifications/worker"), createWorkerDeps: () => { state.factory(); return state.deps!; } }));
rs.mock('../../../../lib/notifications/config', ()=>({...rs.requireActual<typeof import("../../../../lib/notifications/config")>("../../../../lib/notifications/config"),loadWorkspaceNotificationConfig:async()=>{state.workspace();return state.deps!.config;}}));
afterEach(() => { rs.unstubAllEnvs(); state.factory.mockClear(); state.workspace.mockReset(); });
async function routes() { return { dispatch: await import('./dispatch/route'), reminders: await import('./reminders/route'), cli: await import('../../../../../scripts/fuel-notification-worker') }; }
const request = (secret = 's'.repeat(32)) => new Request('https://example.test/api/internal/notifications/dispatch', { headers: { Authorization: `Bearer ${secret}` } });
it('http_and_cli_adapters_share_worker', async () => { const { dispatch, cli } = await routes(); rs.stubEnv('NOTIFICATION_WORKER_SECRET', 's'.repeat(32)); const http = fixture(); state.deps = http.deps; const response = await dispatch.GET(request()); const local = fixture(); const cliReport = await cli.runCli(['dispatch'], local.deps); expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('no-store'); expect(await response.json()).toEqual(cliReport); expect(cliReport.accepted).toBe(1); expect(rs.mocked(http.deps.deliveries.finish).mock.calls).toEqual(rs.mocked(local.deps.deliveries.finish).mock.calls); });
it('missing_or_wrong_secrets_deny_both_endpoints_before_dependency_creation', async () => { const { dispatch, reminders } = await routes(); for (const route of [dispatch, reminders]) {
    rs.stubEnv('NOTIFICATION_WORKER_SECRET', '');
    expect((await route.POST(request())).status).toBe(401);
    rs.stubEnv('NOTIFICATION_WORKER_SECRET', 's'.repeat(32));
    expect((await route.GET(request('x'.repeat(32)))).status).toBe(401);
} expect(state.factory).not.toHaveBeenCalled(); expect(state.workspace).not.toHaveBeenCalled(); });
it('reminder_adapters_share_intent_core_and_never_send_devices', async () => { const { reminders, cli } = await routes(); rs.stubEnv('NOTIFICATION_WORKER_SECRET', 's'.repeat(32)); const http = fixture(); state.deps = http.deps; const response = await reminders.POST(request()); const local = fixture(); expect(await response.json()).toEqual(await cli.runCli(['reminders'], local.deps)); expect(http.deps.sender.send).not.toHaveBeenCalled(); expect(local.deps.sender.send).not.toHaveBeenCalled(); });
it('adapter_failure_is_sanitized_and_cli_rejects_unknown_commands', async () => { const { dispatch, cli } = await routes(); rs.stubEnv('NOTIFICATION_WORKER_SECRET', 's'.repeat(32)); const { deps } = fixture(); state.deps = deps; rs.mocked(deps.executor.query).mockRejectedValue(new Error('private secret diagnostic')); const response = await dispatch.GET(request()); expect(response.status).toBe(503); expect(await response.json()).toEqual({ error: 'worker_unavailable' }); await expect(cli.runCli(['activate'], deps)).rejects.toThrow('Usage:'); });

it('authorized workspace outage fails closed before delivery dependencies',async()=>{
 const {dispatch}=await routes();rs.stubEnv('NOTIFICATION_WORKER_SECRET','s'.repeat(32));
 state.workspace.mockImplementation(()=>{throw new Error('private workspace failure');});
 const response=await dispatch.GET(request());expect(response.status).toBe(503);expect(state.factory).not.toHaveBeenCalled();expect(await response.json()).toEqual({error:'worker_unavailable'});
});
it('GET never performs business maintenance and authenticated POST validates bounded continuation',async()=>{
 const {reminders,cli}=await routes();rs.stubEnv('NOTIFICATION_WORKER_SECRET','s'.repeat(32));const {deps}=fixture();state.deps=deps;
 deps.config.workspace={id:'workspace',name:'Fictional',timeZone:'America/Puerto_Rico',active:true,createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z'};
 deps.config.deliveryEnabled=false;
 expect((await reminders.GET(request())).status).toBe(200);
 expect(deps.executor.query).not.toHaveBeenCalled();
 const invalid=new Request('https://example.test/api/internal/notifications/reminders?cursor=not-valid',{headers:{Authorization:'Bearer '+'s'.repeat(32)}});
 expect((await reminders.POST(invalid)).status).toBe(400);
 await expect(cli.runCli(['reminders','not-valid'],deps)).rejects.toThrow('Usage');
});

const nativeKey=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'pem',type:'pkcs8'}).toString();
function nativeChecklistFixture(dueAt='2030-01-01T15:00:00Z'){
 const env={NEXT_PUBLIC_NEVORA_RELEASE_PROFILE:'first',NOTIFICATION_WORKER_SECRET:'s'.repeat(32),NATIVE_PUSH_FIRST_RELEASE_ENABLED:'true',NATIVE_PUSH_FIRST_RELEASE_SEND_APPROVED:'true',NATIVE_PUSH_REGISTRATION_ENABLED:'true',NATIVE_PUSH_ENVIRONMENT:'test',NATIVE_PUSH_ORIGIN:'https://example.test',NATIVE_PUSH_IOS_APP_ID:'com.velani.nevora.development',NATIVE_PUSH_IOS_PROVIDER:'apns-sandbox',NATIVE_PUSH_ANDROID_APP_ID:'com.velani.nevora.development',NATIVE_PUSH_TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,5).toString('base64url'),NATIVE_PUSH_DELIVERY_ENABLED:'true',NATIVE_PUSH_TEST_DELIVERY_ENABLED:'true',NATIVE_PUSH_TEST_ACCOUNT_IDS:'native-employee',NATIVE_APNS_TEAM_ID:'FAKETEAM01',NATIVE_APNS_KEY_ID:'FAKEKEY001',NATIVE_APNS_PRIVATE_KEY:nativeKey};
 for(const [name,value] of Object.entries(env))rs.stubEnv(name,value);
 const {deps}=fixture();state.deps=deps;
 Object.assign(deps.config,{deliveryEnabled:false,testDeliveryEnabled:false,testAccountIds:[],workspace:{id:'workspace',name:'Fictional',timeZone:'America/Puerto_Rico',active:true,createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z'}});
 const id='12345678-1234-4234-8234-123456789abc';
 rs.mocked(deps.executor.query).mockImplementation(async ({text})=>{
  if(text.startsWith('SELECT (clock_timestamp()'))return [{today:'2030-01-01'}];
  if(text.includes('FROM staff_task_instances i'))return text.endsWith(' AND i.id=$1::uuid')?[{id,employeeId:'native-employee',locationId:'loc',version:'1',dueAt,reminderAt:'2030-01-01T14:00:00Z',expiresAt:'2030-01-02T04:00:00Z'}]:[{id}];
  return [];
 });
 return deps;
}
it.each([['2030-01-01T15:00:00Z','CHECKLIST_LATE'],['2030-01-01T17:00:00Z','CHECKLIST_DUE']])('approved native-only POST stores allowlisted %s %s while web reminders remain disabled',async(dueAt,type)=>{
 const {reminders}=await routes(),deps=nativeChecklistFixture(dueAt);
 const response=await reminders.POST(request());expect(response.status).toBe(200);
 expect(await response.json()).toMatchObject({disabled:true,checklists:{reminders:1}});
 const candidates=rs.mocked(deps.executor.query).mock.calls.find(([q])=>q.text.includes('i.assignee_id=ANY($3::text[])'));
 expect(candidates?.[0].values).toEqual(['workspace','2030-01-01',['native-employee'],'test']);
 const writes=rs.mocked(deps.executor.transaction).mock.calls.flatMap(([statements])=>statements).filter(q=>q.text.startsWith('INSERT INTO notifications'));
 expect(writes).toHaveLength(1);expect(writes[0].values.slice(1,3)).toEqual(['native-employee',type]);
 expect(deps.config.testAccountIds).toEqual([]);expect(deps.config.deliveryEnabled).toBe(false);
 expect(deps.state.listReminderCandidates).not.toHaveBeenCalled();expect(deps.sender.send).not.toHaveBeenCalled();
});
it.each(['profile','approval','opt-in','delivery','test-delivery','accounts','credentials','origin','environment','feature','GET'])('native checklist intent admission fails closed for %s',async gate=>{
 const {reminders}=await routes(),deps=nativeChecklistFixture();
 const fields:Record<string,string>={profile:'NEXT_PUBLIC_NEVORA_RELEASE_PROFILE',approval:'NATIVE_PUSH_FIRST_RELEASE_SEND_APPROVED','opt-in':'NATIVE_PUSH_FIRST_RELEASE_ENABLED',delivery:'NATIVE_PUSH_DELIVERY_ENABLED','test-delivery':'NATIVE_PUSH_TEST_DELIVERY_ENABLED',accounts:'NATIVE_PUSH_TEST_ACCOUNT_IDS',credentials:'NATIVE_APNS_PRIVATE_KEY'};
 if(fields[gate])rs.stubEnv(fields[gate],'');
 if(gate==='origin')rs.stubEnv('NATIVE_PUSH_ORIGIN','https://other.example');
 if(gate==='environment')deps.config.environment='production';
 if(gate==='feature')deps.config.featureEnabled=false;
 const response=await (gate==='GET'?reminders.GET:reminders.POST)(request());expect(response.status).toBe(200);
 const report=await response.json();if(gate!=='GET')expect(report).toMatchObject({checklists:{reminders:0}});
 expect(deps.executor.transaction).not.toHaveBeenCalled();expect(deps.state.listReminderCandidates).not.toHaveBeenCalled();expect(deps.sender.send).not.toHaveBeenCalled();
});
