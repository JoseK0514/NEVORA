import {afterEach, expect, it, rs} from '@rstest/core';
import {createHash, generateKeyPairSync, randomUUID} from 'node:crypto';
import type {SessionMutationProof} from '../shift-changes/types';
async function api() {
  const m = await import('./http').catch(() => ({}));
  expect(m).toHaveProperty('createNativeRegistrationHandlers');
  return m as typeof import('./http');
}
const pair = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
const bytes = pair.publicKey.export({format: 'der', type: 'spki'});
const spki = bytes.toString('base64url');
const keyFingerprint = createHash('sha256').update(bytes).digest('hex');
const origin = 'https://nevora.example', appId = 'com.velani.nevora.development';
const proof: SessionMutationProof = {employee: {id: 'fictional', firstName: 'Fictional', lastName: 'Owner', role: 'OWNER', primaryLocationId: 'loc-1'}, sessionTokenHash: 'a'.repeat(64)};
const config = {origin, environment: 'test' as const, encryptionKey: Buffer.alloc(32, 5), applications: {
  ios: {appId, provider: 'apns-sandbox' as const}, android: {appId, provider: 'fcm' as const},
}};
const generation = randomUUID();
const enrollment = () => ({operation: 'enroll', platform: 'ios', spki, operationId: randomUUID(), expectedGeneration: null});
const completion = () => ({challengeId: randomUUID(), nonce: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE', token: 'a1b2', signature: 'MAA'});
function request(action: string, body: unknown, headers: Record<string, string> = {origin, 'sec-fetch-site': 'same-origin'}) {
  return new Request(origin + '/api/mobile/v1/notifications/' + action, {method: 'POST', headers: {'content-type': 'application/json', ...headers}, body: typeof body === 'string' ? body : JSON.stringify(body)});
}
async function setup() {
  const repository = {issueEnrollment: rs.fn(async () => ({state: 'challenge' as const, challenge: {public: true}})),
    issueMaintenance: rs.fn(async () => ({state: 'conflict' as const})), complete: rs.fn(async () => ({state: 'active' as const, generation})),
    status: rs.fn(async () => ({state: 'active' as const, generation})), cleanupRevoked: rs.fn()};
  const session = rs.fn(async (): Promise<SessionMutationProof | null> => proof);
  const factory = rs.fn(() => repository);
  // Fake repository has the exact boundary responses relevant here; actual
  // challenge shapes and persistence are exercised by real PostgreSQL tests.
  const make = (value: typeof config | null = config) => (api()).then(m => m.createNativeRegistrationHandlers({config: value, session, repository: factory as unknown as Parameters<typeof m.createNativeRegistrationHandlers>[0]['repository']}));
  return {repository, session, factory, make, handlers: await make()};
}
afterEach(() => { rs.useRealTimers(); rs.unstubAllEnvs(); });
it('requires current browser authority for explicit receipt reconciliation without redefining ordinary enrollment',async()=>{
 const f=await setup(),body={...enrollment(),operation:'reconcile'};
 expect((await f.handlers.challenge(request('challenge',body))).status).toBe(200);
 expect(f.repository.issueEnrollment).toHaveBeenCalledWith(expect.objectContaining({proof,reconcile:true,expectedGeneration:null}));
 expect((await f.handlers.challenge(request('challenge',{...body,expectedGeneration:generation}))).status).toBe(400);
 f.session.mockResolvedValueOnce(null);expect((await f.handlers.challenge(request('challenge',body))).status).toBe(403);
});
it('uses the actual browser proof and configured binding without accepting account or environment selectors', async () => {
  const f = await setup(), body = enrollment();
  const response = await f.handlers.challenge(request('challenge', body));
  expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toContain('no-store');
  expect(f.repository.issueEnrollment).toHaveBeenCalledWith({proof, spki, operationId: body.operationId, expectedGeneration: null,
    binding: {origin, environment: 'test', platform: 'ios', appId, provider: 'apns-sandbox', keyFingerprint}});
  expect(JSON.stringify(await response.json())).not.toContain(proof.sessionTokenHash);
  for (const field of ['employeeId', 'sessionHash', 'origin', 'environment', 'provider', 'appId', 'keyFingerprint']) {
    expect((await f.handlers.challenge(request('challenge', {...body, [field]: 'foreign'}))).status).toBe(400);
  }
  expect(f.repository.issueEnrollment).toHaveBeenCalledTimes(1);
});
it('denies absent, Manager and Lead browser authority before creating a repository', async () => {
  const f = await setup();
  for (const role of [null, 'MANAGER', 'LEAD'] as const) {
    f.session.mockResolvedValueOnce(role ? {...proof, employee: {...proof.employee, role}} : null);
    expect((await f.handlers.challenge(request('challenge', enrollment()))).status).toBe(403);
  }
  expect(f.factory).not.toHaveBeenCalled();
});
it.each(['https://foreign.example', 'null', '', 'https://nevora.example.evil'])('rejects browser Origin %s before session/database work', async candidate => {
  const f = await setup();
  expect((await f.handlers.challenge(request('challenge', enrollment(), {origin: candidate}))).status).toBe(403);
  expect((await f.handlers.status(request('status', {keyFingerprint}, {origin: candidate}))).status).toBe(403);
  expect(f.session).not.toHaveBeenCalled(); expect(f.factory).not.toHaveBeenCalled();
});
it('permits cookie-free native completion and maintenance without reading a browser session', async () => {
  const f = await setup(), body = completion();
  const response = await f.handlers.complete(request('complete', body, {}));
  expect(await response.json()).toEqual({state: 'active', generation});
  expect(f.repository.complete).toHaveBeenCalledWith(body);
  expect((await f.handlers.challenge(request('challenge', {operation: 'rotate', keyFingerprint, expectedGeneration: generation, operationId: randomUUID()}, {}))).status).toBe(409);
  expect(f.repository.issueMaintenance).toHaveBeenCalledOnce(); expect(f.session).not.toHaveBeenCalled();
});
it('rejects cross-site, foreign origin, cookies, method/query/path and disabled runtime before writes', async () => {
  const f = await setup();
  const rejectedHeaders: Record<string, string>[] = [{'sec-fetch-site': 'cross-site'}, {origin: 'https://foreign.example'}, {cookie: 'fictional=opaque'}];
  for (const headers of rejectedHeaders) {
    expect((await f.handlers.complete(request('complete', completion(), headers))).status).toBe(403);
  }
  expect((await f.handlers.status(new Request(origin + '/api/mobile/v1/notifications/status?key=1', {method: 'POST'}))).status).toBe(400);
  expect((await f.handlers.status(new Request(origin + '/api/mobile/v1/notifications/status'))).status).toBe(405);
  expect((await f.handlers.complete(new Request('https://foreign.example/api/mobile/v1/notifications/complete', {method: 'POST'}))).status).toBe(403);
  expect((await f.handlers.complete(new Request(origin + '/wrong', {method: 'POST'}))).status).toBe(400);
  expect((await (await f.make(null)).complete(request('complete', completion(), {}))).status).toBe(503);
  expect(f.factory).not.toHaveBeenCalled();
});
it.each(['{"keyFingerprint":"a","keyFingerprint":"b"}', '{"keyFingerprint":"a","key\\u0046ingerprint":"b"}', '{"keyFingerprint":{}}', '[]', 'null', '{"unknown":"a"}', '{"keyFingerprint":1}'])('rejects ambiguous or non-flat JSON %s', async body => {
  const f = await setup(); expect((await f.handlers.status(request('status', body))).status).toBe(400);
  expect(f.factory).not.toHaveBeenCalled();
});
it('bounds actual streamed UTF8 bytes independently of Content-Length and cancels rejected input', async () => {
  const f = await setup(), cancelled = rs.fn(); let emitted = false;
  const body = new ReadableStream({pull(controller) {if (!emitted) {emitted = true; controller.enqueue(new Uint8Array(16385));}}, cancel: cancelled});
  const req = new Request(origin + '/api/mobile/v1/notifications/complete', {method: 'POST', headers: {'content-type': 'application/json', 'content-length': '1'}, body, duplex: 'half'} as RequestInit);
  expect((await f.handlers.complete(req)).status).toBe(413); expect(cancelled).toHaveBeenCalledOnce();
  expect(f.factory).not.toHaveBeenCalled();
});
it('rejects oversized declared lengths, invalid UTF8, wrong content type and aborted bodies', async () => {
  const f = await setup();
  expect((await f.handlers.complete(request('complete', '{}', {'content-length': '99999'}))).status).toBe(413);
  expect((await f.handlers.complete(new Request(origin + '/api/mobile/v1/notifications/complete', {method: 'POST', headers: {'content-type': 'application/json'}, body: new Uint8Array([0xff])}))).status).toBe(400);
  expect((await f.handlers.complete(new Request(origin + '/api/mobile/v1/notifications/complete', {method: 'POST', body: '{}'}))).status).toBe(415);
  const controller = new AbortController(); controller.abort();
  expect((await f.handlers.complete(new Request(origin + '/api/mobile/v1/notifications/complete', {method: 'POST', signal: controller.signal, headers: {'content-type': 'application/json'}, body: '{}'}))).status).toBe(400);
  expect(f.factory).not.toHaveBeenCalled();
});
it('times out a stalled body and cancels its stream without repository work', async () => {
  const f = await setup(); rs.useFakeTimers(); const cancel = rs.fn();
  const req = new Request(origin + '/api/mobile/v1/notifications/complete', {method: 'POST', headers: {'content-type': 'application/json'}, body: new ReadableStream({cancel}), duplex: 'half'} as RequestInit);
  const pending = f.handlers.complete(req); await rs.advanceTimersByTimeAsync(2001);
  expect((await pending).status).toBe(400); expect(cancel).toHaveBeenCalledOnce(); expect(f.factory).not.toHaveBeenCalled();
});
it('returns status without identity/material and sanitizes uncertain database failures', async () => {
  const f = await setup();
  const response = await f.handlers.status(request('status', {keyFingerprint}));
  expect(await response.json()).toEqual({state: 'active', generation});
  f.repository.complete.mockRejectedValueOnce(Error('fictional DB host / token / session secret'));
  const failed = await f.handlers.complete(request('complete', completion(), {}));
  expect(failed.status).toBe(503); expect(await failed.json()).toEqual({state: 'unavailable'});
});
function device(role: 'employee' | 'owner', action: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(origin + `/api/mobile/v1/${role}/notifications/device/${action}`, {method: 'POST', headers: {'content-type': 'application/json', ...headers}, body: JSON.stringify(body)});
}
const employeeProof: SessionMutationProof = {...proof, employee: {...proof.employee, role: 'EMPLOYEE'}};
it('enrolls and reads status with the app session on the role path, never reading a browser session', async () => {
  const f = await setup(), body = enrollment();
  const response = await f.handlers.deviceChallenge(device('owner', 'challenge', body), proof);
  expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toContain('no-store');
  expect(f.repository.issueEnrollment).toHaveBeenCalledWith({proof, spki, operationId: body.operationId, expectedGeneration: null,
    binding: {origin, environment: 'test', platform: 'ios', appId, provider: 'apns-sandbox', keyFingerprint}});
  expect(await (await f.handlers.deviceStatus(device('employee', 'status', {keyFingerprint}), employeeProof)).json()).toEqual({state: 'active', generation});
  expect(f.repository.status).toHaveBeenCalledWith({proof: employeeProof, keyFingerprint});
  expect(f.session).not.toHaveBeenCalled();
});
it('refuses the app session on the other role path, the browser path, with cookies or a browser Origin, and for other roles', async () => {
  const f = await setup();
  expect((await f.handlers.deviceChallenge(device('employee', 'challenge', enrollment()), proof)).status).toBe(400);
  expect((await f.handlers.deviceStatus(device('owner', 'status', {keyFingerprint}), employeeProof)).status).toBe(400);
  expect((await f.handlers.deviceStatus(request('status', {keyFingerprint}, {}), proof)).status).toBe(400);
  for (const headers of [{cookie: 'fictional=opaque'}, {origin}, {'sec-fetch-site': 'same-origin'}] as Record<string, string>[]) {
    expect((await f.handlers.deviceChallenge(device('owner', 'challenge', enrollment(), headers), proof)).status).toBe(403);
  }
  for (const role of ['MANAGER', 'LEAD'] as const) {
    expect((await f.handlers.deviceChallenge(device('employee', 'challenge', enrollment()), {...proof, employee: {...proof.employee, role}})).status).toBe(403);
  }
  for (const field of ['employeeId', 'origin', 'environment', 'provider', 'appId']) {
    expect((await f.handlers.deviceChallenge(device('owner', 'challenge', {...enrollment(), [field]: 'foreign'}), proof)).status).toBe(400);
  }
  expect((await (await f.make(null)).deviceStatus(device('owner', 'status', {keyFingerprint}), proof)).status).toBe(503);
  expect(f.factory).not.toHaveBeenCalled(); expect(f.session).not.toHaveBeenCalled();
});

const renderOrigin='https://fictional-native.onrender.com';
function renderEnv(){rs.stubEnv('RENDER','true');rs.stubEnv('RENDER_EXTERNAL_HOSTNAME','fictional-native.onrender.com');rs.stubEnv('PORT','10000');}
function renderRequest(path:string,body:unknown,headers:Record<string,string>={},urlOrigin='https://0.0.0.0:10000'){
 return new Request(urlOrigin+path,{method:'POST',headers:{host:'fictional-native.onrender.com','x-forwarded-proto':'https','content-type':'application/json',...headers},body:JSON.stringify(body)});
}
it('accepts only the exact Render external host behind the deployed Next bind URL for enrollment status and completion',async()=>{
 renderEnv();const f=await setup(),h=await f.make({...config,origin:renderOrigin});
 for(const [role,actor] of [['owner',proof],['employee',employeeProof]] as const){
  expect((await h.deviceStatus(renderRequest(`/api/mobile/v1/${role}/notifications/device/status`,{keyFingerprint}),actor)).status).toBe(200);
  expect((await h.deviceChallenge(renderRequest(`/api/mobile/v1/${role}/notifications/device/challenge`,enrollment(),{'x-forwarded-host':'fictional-native.onrender.com'}),actor)).status).toBe(200);
 }
 expect((await h.challenge(renderRequest('/api/mobile/v1/notifications/challenge',enrollment(),{origin:renderOrigin,'sec-fetch-site':'same-origin'}))).status).toBe(200);
 expect((await h.complete(renderRequest('/api/mobile/v1/notifications/complete',completion()))).status).toBe(200);
 expect(f.repository.issueEnrollment).toHaveBeenCalledWith(expect.objectContaining({binding:expect.objectContaining({origin:renderOrigin})}));
});
it.each(['platform','external-host','configured-origin','port','wrong-port','foreign-url','loopback-url','http-url','missing-host','foreign-host','host-list','missing-proto','http-proto','proto-list','forwarded-host'])('Render fallback rejects %s before authority or repository access',async gate=>{
 renderEnv();const f=await setup();let urlOrigin='https://0.0.0.0:10000',configuredOrigin=renderOrigin;
 const headers:Record<string,string>={};
 if(gate==='platform')rs.stubEnv('RENDER','');if(gate==='external-host')rs.stubEnv('RENDER_EXTERNAL_HOSTNAME','foreign.onrender.com');
 if(gate==='configured-origin')configuredOrigin='https://custom.example';if(gate==='port')rs.stubEnv('PORT','');
 if(gate==='wrong-port')urlOrigin='https://0.0.0.0:3000';if(gate==='foreign-url')urlOrigin='https://foreign.example:10000';
 if(gate==='loopback-url')urlOrigin='https://localhost:10000';if(gate==='http-url')urlOrigin='http://0.0.0.0:10000';
 if(gate==='missing-host')headers.host='';if(gate==='foreign-host')headers.host='foreign.onrender.com';if(gate==='host-list')headers.host='fictional-native.onrender.com,foreign.example';
 if(gate==='missing-proto')headers['x-forwarded-proto']='';if(gate==='http-proto')headers['x-forwarded-proto']='http';if(gate==='proto-list')headers['x-forwarded-proto']='https,http';
 if(gate==='forwarded-host')headers['x-forwarded-host']='foreign.example';
 const h=await f.make({...config,origin:configuredOrigin});
 expect((await h.complete(renderRequest('/api/mobile/v1/notifications/complete',completion(),headers,urlOrigin))).status).toBe(403);
 expect(f.factory).not.toHaveBeenCalled();expect(f.session).not.toHaveBeenCalled();
});
it('Render fallback keeps path query cookie browser-origin and site checks intact',async()=>{
 renderEnv();const f=await setup(),h=await f.make({...config,origin:renderOrigin});
 for(const path of ['/wrong','/api/mobile/v1/notifications/complete?foreign=1'])expect((await h.complete(renderRequest(path,completion()))).status).toBe(400);
 for(const headers of [{cookie:'fictional=opaque'},{origin:'https://foreign.example'},{'sec-fetch-site':'cross-site'}] as Record<string,string>[])expect((await h.complete(renderRequest('/api/mobile/v1/notifications/complete',completion(),headers))).status).toBe(403);
 expect((await h.deviceStatus(renderRequest('/api/mobile/v1/employee/notifications/device/status',{keyFingerprint}),proof)).status).toBe(400);
 expect((await h.deviceStatus(renderRequest('/api/mobile/v1/owner/notifications/device/status',{keyFingerprint},{origin:renderOrigin}),proof)).status).toBe(403);
 expect(f.factory).not.toHaveBeenCalled();expect(f.session).not.toHaveBeenCalled();
});
