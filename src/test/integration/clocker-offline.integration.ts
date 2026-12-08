import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it } from '@rstest/core';
import { handleOfflineClocker } from '../../lib/clocker/offline-transport.server';
import { handleClockerPunch } from '../../lib/clocker/punch-transport.server';
import type { OfflinePunchCommand } from '../../lib/clocker/offline-contract';
import { readOfflineClockerReview } from '../../lib/clocker/offline-review.server';
import { createPunchFixture } from './clocker-punch-fixture';

let fixture: Awaited<ReturnType<typeof createPunchFixture>>;
let pin: string | undefined;

beforeEach(async () => {
  fixture = await createPunchFixture({ companyAccess:true });
  pin = (await fixture.identity()).token;
});
afterEach(async () => { await fixture?.db.dispose(); });

function call(body: object, deviceIndex = 0, offline = true) {
  const device = fixture.devices[deviceIndex];
  const origin = 'http://127.0.0.1:1234';
  const request = new Request(origin + '/api/clocker/' + device.locationKey + (offline ? '/offline' : '/punch'), {
    method: 'POST', headers: { host: '127.0.0.1:1234', origin, 'Content-Type': 'application/json', 'X-Nevora-Clocker': '1' },
    body: JSON.stringify(body),
  });
  const deps = { enabled: true, executor: fixture.db.executor, key: fixture.key, security: { production: false },
    cookies: { get(name: string) {
      if (name === 'nevora_clocker') return { value: device.credential };
      if (name === 'nevora_clocker_identity' && pin) return { value: pin };
    }, set() { throw Error('Offline Clocker must leave identity cookies alone'); } },
  };
  return (offline ? handleOfflineClocker : handleClockerPunch)(request, device.locationKey, deps);
}

async function captureGrant() {
  const response = await call({ operation: 'grant' });
  expect(response.status).toBe(200);
  const grant = await response.json() as { state: string; grant: string; subject: string; serverNow: string; expiresAt: string };
  expect(grant.state).toBe('ready');
  expect(JSON.stringify(grant)).not.toMatch(/c34-a|nev_dev_|nev_pin_|tokenHash|credentialHash/);
  return grant;
}

function offlineCommand(serverNow: string, overrides: Partial<OfflinePunchCommand> = {}): OfflinePunchCommand {
  return { commandId: randomUUID(), action: 'CLOCK_IN', tabletRecordedAt: serverNow, elapsedSinceGrantMs: 0,
    previousCommandId: null,
    expected: { revision: 0, timeEntryId: null, timeEntryVersion: null, breakEntryId: null, breakEntryVersion: null }, ...overrides };
}

it('syncs the original time without the PIN session and replays a durable receipt once', async () => {
  const grant = await captureGrant();
  pin = undefined;
  const command = offlineCommand(grant.serverNow);
  const sync = () => call({ operation: 'sync', grant: grant.grant, command }).then(result => result.json());
  const recorded = await sync();
  expect(recorded).toMatchObject({ state: 'recorded', receipt: { commandId: command.commandId, recordedOffline: true } });
  expect(await sync()).toEqual(recorded);
  expect(Date.parse(recorded.receipt.tabletRecordedAt)).toBe(Date.parse(grant.serverNow));
  expect(Date.parse(recorded.receipt.receivedAt)).toBeGreaterThan(Date.parse(grant.serverNow));
  expect(await fixture.q('SELECT action, (clock_in_at=$1) AS "capturedAtTabletTime" FROM time_entries,clocker_offline_punches WHERE time_entries.id=time_entry_id', [grant.serverNow]))
    .toEqual([{ action: 'CLOCK_IN', capturedAtTabletTime: true }]);
  const [source] = await fixture.q<{entries: unknown[]}>(
    `SELECT nevora_timecard_source(workspace_id,employee_id,
      (tablet_recorded_at AT TIME ZONE 'America/Puerto_Rico')::date,
      (tablet_recorded_at AT TIME ZONE 'America/Puerto_Rico')::date)->'entries' AS entries FROM clocker_offline_punches`,
  );
  expect(source.entries).toMatchObject([{recordedOffline:true}]);
});

it('chains a clock-out to the real receipt and preserves a changed-state punch for review', async () => {
  const grant = await captureGrant();
  const first = offlineCommand(grant.serverNow);
  const next = offlineCommand(grant.serverNow, {
    action: 'CLOCK_OUT', elapsedSinceGrantMs: 1, previousCommandId: first.commandId,
    tabletRecordedAt: new Date(Date.parse(grant.serverNow) + 1).toISOString(),
    expected: { revision: 1, timeEntryId: 'locally-created', timeEntryVersion: 1, breakEntryId: null, breakEntryVersion: null },
  });
  const send = (command: OfflinePunchCommand) => call({ operation: 'sync', grant: grant.grant, command });
  expect((await send(next)).status).toBe(409);
  expect(await (await send(first)).json()).toMatchObject({ state: 'recorded' });
  expect(await (await send(next)).json()).toMatchObject({ state: 'recorded' });
  const stale = offlineCommand(grant.serverNow);
  expect(await (await send(stale)).json()).toMatchObject({ state: 'review_required', reason: 'state_conflict' });
  expect(await fixture.q('SELECT count(*)::int AS count FROM clocker_command_ledger')).toEqual([{ count: 2 }]);
});

it('stores an unanchored capture for review without adding work time', async () => {
  const grant = await captureGrant();
  const command = offlineCommand(grant.serverNow, { elapsedSinceGrantMs: null });
  const sync = () => call({ operation: 'sync', grant: grant.grant, command }).then(result => result.json());
  const saved = await sync();
  expect(saved).toMatchObject({ state: 'review_required', reason: 'clock_disagreement', receipt: { commandId: command.commandId } });
  expect(await sync()).toEqual(saved);
  expect(await fixture.q('SELECT id FROM time_entries')).toEqual([]);
  const owner = { sessionTokenHash: fixture.owner.sessionTokenHash,
    employee: { id: fixture.owner.employeeId, role: 'OWNER' as const, firstName:'Owner',lastName:'QA',primaryLocationId:'loc-1' } };
  expect(await readOfflineClockerReview(owner, fixture.db.executor)).toMatchObject({
    state:'ready', items:[{ commandId:command.commandId, employeeId:'c34-a', reason:'clock_disagreement' }],
  });
  expect(await readOfflineClockerReview({...owner,employee:{...owner.employee,role:'EMPLOYEE'}},fixture.db.executor)).toEqual({state:'denied'});
});

it('refuses a grant on a different tablet or after the person PIN changes', async () => {
  const grant = await captureGrant();
  const command = offlineCommand(grant.serverNow);
  expect((await call({ operation: 'sync', grant: grant.grant, command }, 1)).status).toBe(401);
  await fixture.q("UPDATE employee_clocker_pins SET version=version+1 WHERE employee_id='c34-a'");
  expect((await call({ operation: 'sync', grant: grant.grant, command })).status).toBe(401);
  expect(await fixture.q('SELECT command_id FROM clocker_offline_punches')).toEqual([]);
});

it('keeps ordinary online receipts free of offline markers', async () => {
  const state = await (await call({ operation:'state' }, 0, false)).json();
  const { tabletRecordedAt: _tablet, elapsedSinceGrantMs: _elapsed, previousCommandId: _previous, ...command } = offlineCommand(state.expiresAt);
  const response = await call({ operation: 'execute', command: { ...command, verificationId: state.verificationId } }, 0, false);
  expect(response.status).toBe(200);
  expect((await response.json()).receipt).not.toHaveProperty('recordedOffline');
});
