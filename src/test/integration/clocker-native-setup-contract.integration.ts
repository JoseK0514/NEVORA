import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, expect, it, rs } from '@rstest/core';
import type { SqlExecutor, SqlStatement } from '@/lib/notifications/types';
import type { ControlStore } from '@/lib/onboarding/control-store.server';
import type { WorkspaceBinding } from '@/lib/workspace-routing/resolver.server';
import { createDisposableFoundationDatabase } from './local-postgres';

const context = rs.hoisted(() => ({
  executor: null as SqlExecutor | null,
  companies: new Map<WorkspaceBinding, SqlExecutor>(),
}));

// Only the Neon transport is replaced. The native request boundary, bearer lookup,
// business transactions, SQL snapshots, and response encoding all run normally.
rs.mock('@/lib/db', () => ({
  ...rs.requireActual<typeof import('@/lib/db')>('@/lib/db'),
  getDb: () => {
    const executor = context.executor;
    if (!executor) throw new Error('No owned Clocker database');
    return {
      query: (text: string, values: readonly unknown[]) => ({ text, values }),
      transaction: (statements: SqlStatement[]) => executor.transaction(statements),
    };
  },
}));

rs.mock('@/lib/workspace-routing/transport.server', () => ({
  getWorkspaceDb: (binding: WorkspaceBinding) => {
    const executor = context.companies.get(binding);
    if (!executor) throw new Error('No owned Clocker company database');
    return executor;
  },
}));

import { GET as listDevices, POST as createDevice } from '@/app/api/mobile/v1/owner/clocker-devices/route';
import { POST as rotateDevice } from '@/app/api/mobile/v1/owner/clocker-devices/[deviceId]/rotate/route';
import { GET as ownerToday } from '@/app/api/mobile/v1/owner/today/route';
import { authenticateClockerDevice, redeemClockerEnrollment, revokeClockerDevice } from '@/lib/clocker/devices.server';
import { readToday } from '@/lib/data/today.server';
import { withWorkspaceBinding } from '@/lib/workspace-routing/context.server';
import { resolveWorkspaceBinding } from '@/lib/workspace-routing/resolver.server';
import { openWorkspaceToken, sealWorkspaceToken } from '@/lib/workspace-routing/token-envelope.server';

let db: Awaited<ReturnType<typeof createDisposableFoundationDatabase>>;
const owner = { id: 'owner-native-setup', firstName: 'Fictional', lastName: 'Owner', role: 'OWNER', primaryLocationId: 'loc-1' } as const;
const ownerBearer = randomBytes(32).toString('base64url');
const employeeBearer = randomBytes(32).toString('base64url');
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const ownerProof = { employee: owner, sessionTokenHash: hash(ownerBearer) };
const q = <T = Record<string, unknown>>(text: string, values: unknown[] = []) => db.executor.query<T>({ text, values });

async function seedCompany(executor: SqlExecutor) {
  const prepare = (text: string, values: unknown[] = []) => executor.query({ text, values });
  await prepare(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES
    ('owner-native-setup','Fictional','Owner','5550101','OWNER','loc-1'),
    ('employee-native-setup','Fictional','Employee','5550102','EMPLOYEE','loc-1')`);
  await prepare(`INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES
    ($1,'owner-native-setup',clock_timestamp()+interval '1 hour'),
    ($2,'employee-native-setup',clock_timestamp()+interval '1 hour')`, [hash(ownerBearer), hash(employeeBearer)]);
  for (const file of ['0031_native_payroll.sql', '0032_company_access_invitations.sql']) {
    await prepare(await readFile('db/migrations/' + file, 'utf8'));
  }
}

beforeEach(async () => {
  rs.stubEnv('NEVORA_WORKSPACE_MODE', 'single_company');
  db = await createDisposableFoundationDatabase({ mode: 'current-runtime' });
  context.executor = db.executor;
  await seedCompany(db.executor);
});

afterEach(async () => {
  context.executor = null;
  context.companies.clear();
  rs.unstubAllEnvs();
  await db?.dispose();
});

const devicePath = '/api/mobile/v1/owner/clocker-devices';
function request(path: string, body?: unknown, bearer = ownerBearer, origin = 'https://fixture.example.invalid') {
  const headers = { authorization: 'Bearer ' + bearer };
  return new Request(origin + path, body === undefined ? { headers } : {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
}

function registration() {
  return { operationId: randomUUID(), locationId: 'loc-1', name: 'Fictional front tablet' };
}

type SetupReply = { setup: { code: string; clockerKey: string; expiresAt: string } };
const isoInstant = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

async function created(response: Response): Promise<SetupReply> {
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store, private');
  const reply = await response.json();
  expect(reply).toMatchObject({
    apiVersion: 1, state: 'done',
    setup: { code: expect.any(String), clockerKey: '2', expiresAt: expect.stringMatching(isoInstant) },
  });
  return reply;
}

function rotate(deviceId: string, body: unknown, bearer = ownerBearer, origin?: string) {
  return rotateDevice(request(`${devicePath}/${deviceId}/rotate`, body, bearer, origin), { params: Promise.resolve({ deviceId }) });
}

async function expectChanged(response: Response) {
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ apiVersion: 1, state: 'changed', reason: 'conflict' });
  expect(response.headers.get('cache-control')).toBe('no-store, private');
}

async function expireEnrollment(deviceId: string) {
  await q("UPDATE clocker_devices SET enrollment_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1", [deviceId]);
}

async function todayRegistered(expected: boolean) {
  const response = await ownerToday(request('/api/mobile/v1/owner/today'));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ apiVersion: 1, state: 'ready', clockerRegistered: expected });
}

it('native Owner Today counts a pending tablet before its first connection', async () => {
  await todayRegistered(false);
  const input = registration();
  const registered = await created(await createDevice(request(devicePath, input)));
  expect(registered).toMatchObject({ device: { id: input.operationId, state: 'PENDING' } });
  expect(await q('SELECT credential_hash IS NOT NULL AS connected FROM clocker_devices')).toEqual([{ connected: false }]);
  await todayRegistered(true);
  expect(await readToday(ownerProof, db.executor)).toMatchObject({ setupProgress: { registeredClocks: 1 } });

  const enrolled = await redeemClockerEnrollment({
    enrollmentToken: registered.setup.code, locationKey: registered.setup.clockerKey,
  }, db.executor);
  await todayRegistered(true);
  await revokeClockerDevice(
    { employeeId: owner.id, sessionTokenHash: ownerProof.sessionTokenHash },
    { deviceId: enrolled.device.id, expectedVersion: enrolled.device.version },
    db.executor,
  );
  await todayRegistered(false);
});

it.each(['used', 'expired'] as const)('returns 409 changed when an iPhone registration operation is replayed after its code was %s', async state => {
  const input = registration();
  const submit = () => createDevice(request(devicePath, input));
  const registered = await created(await submit());
  const replay = await created(await submit());
  expect(replay.setup.code === registered.setup.code).toBe(true);
  expect(replay.setup.expiresAt).toBe(registered.setup.expiresAt);

  if (state === 'used') {
    await redeemClockerEnrollment({
      enrollmentToken: registered.setup.code, locationKey: registered.setup.clockerKey,
    }, db.executor);
  } else {
    await expireEnrollment(input.operationId);
    await todayRegistered(false);
  }
  await expectChanged(await submit());
  expect(await q('SELECT id FROM clocker_devices')).toEqual([{ id: input.operationId }]);
  expect(await q("SELECT kind FROM clocker_device_events WHERE kind='REGISTERED'")).toEqual([{ kind: 'REGISTERED' }]);
});

it('lists secret-free tablet states, location names and ISO last-seen times to the current Owner', async () => {
  const empty = await listDevices(request(devicePath));
  expect(empty.status).toBe(200);
  expect(await empty.json()).toEqual({ apiVersion: 1, state: 'ready', devices: [] });

  await q("UPDATE locations SET name='Fictional Main Store' WHERE id='loc-1'");
  const input = registration();
  const registered = await created(await createDevice(request(devicePath, input)));
  const enrolled = await redeemClockerEnrollment({
    enrollmentToken: registered.setup.code, locationKey: registered.setup.clockerKey,
  }, db.executor);
  expect(await authenticateClockerDevice({ credential: enrolled.credential, locationKey: '2' }, db.executor)).not.toBeNull();
  const pending = registration();
  const pendingTicket = await created(await createDevice(request(devicePath, pending)));
  const expired = registration();
  const expiredTicket = await created(await createDevice(request(devicePath, expired)));
  await expireEnrollment(expired.operationId);
  const revoked = registration();
  const revokedTicket = await created(await createDevice(request(devicePath, revoked)));
  await revokeClockerDevice({ employeeId: owner.id, sessionTokenHash: ownerProof.sessionTokenHash },
    { deviceId: revoked.operationId, expectedVersion: 1 }, db.executor);
  await q("INSERT INTO clocker_devices(id,location_id,name) VALUES ('legacy-setup-tablet','loc-1','Fictional front tablet')");

  const response = await listDevices(request(devicePath));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store, private');
  expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  const common = { name: input.name, locationId: 'loc-1', locationName: 'Fictional Main Store', signInMode: 'EMPLOYEE_ID' };
  const body = await response.json();
  expect(body).toEqual({
    apiVersion: 1, state: 'ready', devices: [
      { ...common, id: input.operationId, state: 'ACTIVE', version: 2, lastSeenAt: expect.stringMatching(isoInstant), enrollmentExpiresAt: null },
      { ...common, id: pending.operationId, state: 'PENDING', version: 1, lastSeenAt: null, enrollmentExpiresAt: pendingTicket.setup.expiresAt },
      { ...common, id: expired.operationId, state: 'EXPIRED', version: 1, lastSeenAt: null, enrollmentExpiresAt: expect.stringMatching(isoInstant) },
      { ...common, id: revoked.operationId, state: 'REVOKED', version: 2, lastSeenAt: null, enrollmentExpiresAt: null },
      { ...common, id: 'legacy-setup-tablet', state: 'UNREGISTERED', version: 1, lastSeenAt: null, enrollmentExpiresAt: null },
    ],
  });
  for (const privateValue of [registered.setup.code, enrolled.credential, pendingTicket.setup.code, expiredTicket.setup.code, revokedTicket.setup.code]) {
    expect(JSON.stringify(body).includes(privateValue)).toBe(false);
  }
});

it('rejects non-Owner and ambient browser identity for both tablet routes without rotating the code', async () => {
  const pending = registration();
  await created(await createDevice(request(devicePath, pending)));
  const command = { operationId: randomUUID(), expectedVersion: 1 };
  const denied = [await listDevices(request(devicePath, undefined, employeeBearer)), await rotate(pending.operationId, command, employeeBearer)];
  for (const response of denied) {
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ apiVersion: 1, state: 'denied' });
  }
  const listRequest = request(devicePath);
  listRequest.headers.set('cookie', 'fixture=ambient');
  expect((await listDevices(listRequest)).status).toBe(403);
  const rotateRequest = request(`${devicePath}/${pending.operationId}/rotate`, command);
  rotateRequest.headers.set('sec-fetch-site', 'same-origin');
  expect((await rotateDevice(rotateRequest, { params: Promise.resolve({ deviceId: pending.operationId }) })).status).toBe(403);

  expect((await rotate(pending.operationId, { ...command, workspaceId: 'untrusted' })).status).toBe(400);
  expect((await rotate(pending.operationId, { ...command, expectedVersion: 1.5 })).status).toBe(400);
  expect((await rotate(pending.operationId, { ...command, expectedVersion: 2147483647 })).status).toBe(400);
  expect((await rotate(pending.operationId, { ...command, operationId: command.operationId + '\n' })).status).toBe(400);
  expect(await q('SELECT kind FROM clocker_device_events')).toEqual([{ kind: 'REGISTERED' }]);
});

it.each(['used', 'expired'] as const)('rotates once across concurrent native retries and returns 409 after its code was %s', async state => {
  const input = registration();
  const original = await created(await createDevice(request(devicePath, input)));
  const command = { operationId: randomUUID(), expectedVersion: 1 };
  const submit = () => rotate(input.operationId, command);
  const [replacement, retry] = await Promise.all([submit().then(created), submit().then(created)]);
  expect(replacement).toMatchObject({ device: { id: input.operationId, version: 2, state: 'PENDING' } });
  expect(replacement.setup.code === original.setup.code).toBe(false);
  expect(retry.setup.code === replacement.setup.code).toBe(true);
  expect(retry.setup.expiresAt).toBe(replacement.setup.expiresAt);
  await expectChanged(await rotate(input.operationId, { ...command, operationId: randomUUID() }));
  await expect(redeemClockerEnrollment({
    enrollmentToken: original.setup.code, locationKey: original.setup.clockerKey,
  }, db.executor)).rejects.toMatchObject({ code: 'ENROLLMENT_INVALID' });

  if (state === 'used') {
    await redeemClockerEnrollment({
      enrollmentToken: replacement.setup.code, locationKey: replacement.setup.clockerKey,
    }, db.executor);
  } else {
    await expireEnrollment(input.operationId);
  }
  await expectChanged(await submit());
  expect(await q("SELECT kind FROM clocker_device_events WHERE kind='ROTATION_REQUESTED'")).toEqual([{ kind: 'ROTATION_REQUESTED' }]);
  expect(await q('SELECT id FROM clocker_devices')).toEqual([{ id: input.operationId }]);
});

async function companyBinding(slug: string, executor: SqlExecutor) {
  const origin = `https://${slug}.portal.example.invalid`;
  const record = {
    id: randomUUID(), canonical_origin: origin, environment: 'test', incarnation: '1', revision: '1',
    lifecycle: 'ACTIVE', provider_project_id: 'fictional-' + slug, app_secret_ref: randomUUID(),
    app_role_name: 'nv_app', worker_secret_ref: null, worker_role_name: null,
  };
  const registry = { query: async () => ({ rows: [record] }) } as unknown as ControlStore;
  const binding = await resolveWorkspaceBinding({ origin }, registry, {
    environment: 'test', portalBaseDomain: 'portal.example.invalid', controlDatabaseUrl: db.connectionString,
    encryptionKey: Buffer.alloc(32, 9).toString('base64url'), tokenKey: Buffer.alloc(32, 8).toString('base64url'),
  });
  context.companies.set(binding, executor);
  const bearer = sealWorkspaceToken(binding, 'SESSION', ownerBearer, Date.now() + 60000);
  return { origin, bearer, binding, run: <T>(work: () => Promise<T>) => withWorkspaceBinding(binding, work) };
}

it('keeps native tablet inventory, rotations, and their one-use ticket inside the bound workspace', async () => {
  const testDatabase = process.env.FUEL_TEST_DATABASE_URL!;
  const otherUrl = new URL(testDatabase);
  otherUrl.pathname += '_other';
  process.env.FUEL_TEST_DATABASE_URL = otherUrl.href;
  const other = await createDisposableFoundationDatabase({ mode: 'current-runtime' }).finally(() => {
    process.env.FUEL_TEST_DATABASE_URL = testDatabase;
  });
  try {
    await seedCompany(other.executor);
    const alpha = await companyBinding('alpha', db.executor);
    const beta = await companyBinding('beta', other.executor);
    rs.stubEnv('NEVORA_WORKSPACE_MODE', 'isolated');
    const input = registration();
    await created(await alpha.run(() => createDevice(request(devicePath, input, alpha.bearer, alpha.origin))));
    const command = { operationId: randomUUID(), expectedVersion: 1 };
    const submit = () => alpha.run(() => rotate(input.operationId, command, alpha.bearer, alpha.origin));

    const first = await created(await submit());
    const replay = await created(await submit());
    const clear = openWorkspaceToken(alpha.binding, 'CLOCKER_ENROLLMENT', first.setup.code);
    expect(clear?.startsWith('nev_enr_')).toBe(true);
    expect(openWorkspaceToken(alpha.binding, 'CLOCKER_ENROLLMENT', replay.setup.code) === clear).toBe(true);
    expect(replay.setup.expiresAt).toBe(first.setup.expiresAt);
    expect(openWorkspaceToken(beta.binding, 'CLOCKER_ENROLLMENT', first.setup.code)).toBeNull();

    const own = await alpha.run(() => listDevices(request(devicePath, undefined, alpha.bearer, alpha.origin)));
    expect(own.status).toBe(200);
    expect(await own.json()).toMatchObject({ devices: [{ id: input.operationId, version: 2 }] });
    const empty = await beta.run(() => listDevices(request(devicePath, undefined, beta.bearer, beta.origin)));
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ apiVersion: 1, state: 'ready', devices: [] });
    await expectChanged(await beta.run(() => rotate(input.operationId, command, beta.bearer, beta.origin)));

    // Even a matching raw session digest in both fixture databases cannot transfer the sealed bearer.
    for (const refused of [
      await beta.run(() => listDevices(request(devicePath, undefined, alpha.bearer, beta.origin))),
      await beta.run(() => rotate(input.operationId, command, alpha.bearer, beta.origin)),
    ]) {
      expect(refused.status).toBe(401);
      expect(await refused.json()).toEqual({ apiVersion: 1, state: 'session_ended' });
    }
    expect(await q('SELECT version FROM clocker_devices')).toEqual([{ version: 2 }]);
  } finally {
    await other.dispose();
  }
});
