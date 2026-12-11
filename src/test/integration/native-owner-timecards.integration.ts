import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it } from '@rstest/core';
import { createPunchFixture } from './clocker-punch-fixture';
import { ClockerPunchService } from '../../lib/clocker/punches.server';
import { requestClockerReview } from '../../lib/clocker/review-requests.server';
import { listOwnerClockerRecovery, readOwnerClockerRecovery } from '../../lib/native-api/owner-clocker-recovery.server';
import { approveOwnerTimecard, fixOwnerTime, readOwnerTimecards } from '../../lib/native-api/owner-timecards.server';
import type { OwnerTimecardPerson } from '../../lib/native-api/owner-timecards';
import type { SessionMutationProof } from '../../lib/shift-changes/types';

// Owner Timecards on the iPhone (Phase 2 Owner, Dec 7, 2026), end to end on an owned, disposable PostgreSQL with
// fictional people: the web's own timecard read and approval command. Nothing here touches an existing database.
const proof = (id: string, role: 'OWNER' | 'EMPLOYEE', hash: string): SessionMutationProof => ({
  sessionTokenHash: hash.repeat(64), employee: { id, role, firstName: 'QA', lastName: 'Fictional', primaryLocationId: 'loc-1' },
});
const owner = proof('c34-owner', 'OWNER', 'a'), employee = proof('c34-a', 'EMPLOYEE', 'd');
const week = '2026-09-21';
let f: Awaited<ReturnType<typeof createPunchFixture>>;

beforeEach(async () => {
  f = await createPunchFixture({ companyAccess: true });
  await f.q("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('d',64),'c34-a',now()+interval '1 day')");
  const entry = (id: string, who: string, start: string, end: string | null) => f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
    VALUES($1,$2,'loc-1',$3,$4,$5,$6,1)`, [id, who, f.devices[0].device.id, start, end, end ? 'CLOCKED_OUT' : 'CLOCKED_IN']);
  // Avery: one ordinary 8-hour day. Blair: a 13-hour day and a Thursday with no clock-out, over a 10-hour weekly maximum.
  await entry('TC-A1', 'c34-a', '2026-09-22T12:00:00Z', '2026-09-22T20:00:00Z');
  await entry('TC-B1', 'c34-b', '2026-09-22T10:00:00Z', '2026-09-22T23:00:00Z');
  await entry('TC-B2', 'c34-b', '2026-09-24T12:00:00Z', null);
  await f.q(`INSERT INTO employee_scheduling_settings(employee_id,maximum_weekly_hours) VALUES('c34-b',10)
    ON CONFLICT (employee_id) DO UPDATE SET maximum_weekly_hours=10`);
});
afterEach(async () => { await f?.db.dispose(); });

type Week = { state: string; week: { startDate: string; endDate: string }; validForMs: number; people: OwnerTimecardPerson[] };
async function read(): Promise<Week> {
  const r = await readOwnerTimecards(owner, week, f.db.executor);
  expect(r.status).toBe(200);
  return r.body as unknown as Week;
}
const person = (w: Week, id: string) => { const p = w.people.find(x => x.employeeId === id); if (!p) throw Error('no card for ' + id); return p; };
const approve = (who: SessionMutationProof, p: OwnerTimecardPerson, over: Partial<{ operationId: string; expectedRevision: number }> = {}) =>
  approveOwnerTimecard(who, { operationId: randomUUID(), employeeId: p.employeeId, weekStart: week, expectedRevision: p.revision, expectedSourceHash: p.sourceHash, ...over }, f.db.executor);

it('reads one week with the web\'s issues and the Owner\'s flags, and says who can be approved', async () => {
  const w = await read();
  expect(w).toMatchObject({ state: 'ready', week: { startDate: '2026-09-21', endDate: '2026-09-27' } });
  expect(w.validForMs).toBeGreaterThan(0);
  expect(person(w, 'c34-a')).toMatchObject({ name: expect.any(String), state: 'draft', recordedMinutes: 480, issues: [], flags: [], blockedBy: null });
  expect(person(w, 'c34-a').entries).toEqual([expect.objectContaining({ id: 'TC-A1', startAt: '2026-09-22T12:00:00.000Z', endAt: '2026-09-22T20:00:00.000Z', locationId: 'loc-1', adjusted: false })]);
  const blair = person(w, 'c34-b');
  expect(blair.issues).toContain('open_entry');
  expect(blair.flags).toEqual(['missed_punch', 'long_shift', 'over_hours']);
  expect(blair).toMatchObject({ maximumWeeklyHours: 10, blockedBy: 'issues' });
  // A clean own card is eligible for the active Owner.
  expect(person(w, 'c34-owner').blockedBy).toBeNull();
});

it('is company access only: an employee is refused, and a week with no date defaults to this one', async () => {
  expect((await readOwnerTimecards(employee, week, f.db.executor)).status).toBe(403);
  const now = await readOwnerTimecards(owner, null, f.db.executor);
  expect(now.status).toBe(200);
  const start = (now.body as unknown as Week).week.startDate;
  expect(new Date(start + 'T12:00:00Z').getUTCDay()).toBe(1);
});

it('approves through the web\'s command: once per operation, bound to what the Owner saw, and refused with the web\'s reason', async () => {
  const before = await read();
  const avery = person(before, 'c34-a');
  const op = randomUUID();
  expect((await approve(owner, avery, { operationId: op })).body).toEqual({ state: 'done', revision: 1 });
  // The reply was lost and the app resends the same operation: the same receipt, nothing applied twice.
  expect((await approve(owner, avery, { operationId: op })).body).toEqual({ state: 'done', revision: 1 });
  const after = await read();
  expect(person(after, 'c34-a')).toMatchObject({ state: 'approved', revision: 1, blockedBy: 'state' });
  // A new operation from a stale view: changed, reload.
  expect((await approve(owner, avery)).body).toMatchObject({ state: 'changed' });
  // Open time remains blocked.
  expect((await approve(owner, person(after, 'c34-b'))).body).toEqual({ state: 'refused', reason: 'unresolved_time' });

  expect((await approve(employee, person(after, 'c34-b'))).body).toEqual({ state: 'denied' });
  expect(person(await read(), 'c34-b').state).toBe('draft');
});

it('files "Fix time" for someone else through the web\'s delegated correction; it waits for review and holds approval', async () => {
  const op = randomUUID();
  const fix = (who: SessionMutationProof, employeeId: string, operationId = randomUUID()) => fixOwnerTime(who, { employeeId, command: {
    operationId, kind: 'ENTRY_BOUNDARY', timeEntryId: employeeId === 'c34-a' ? 'TC-A1' : 'TC-B1',
    proposedStartAt: '2026-09-22T12:00:00Z', proposedEndAt: '2026-09-22T19:30:00Z', reason: 'Left at 3:30, forgot to clock out.' } }, f.db.executor);
  const first = await fix(owner, 'c34-a', op);
  expect(first.body).toMatchObject({ state: 'done', waitsForReview: true, revision: 1, requestId: expect.any(String) });
  // A resend of the same operation finds the same request.
  expect((await fix(owner, 'c34-a', op)).body).toEqual(first.body);
  expect(await f.q("SELECT count(*)::int AS n FROM time_correction_requests WHERE employee_id='c34-a'")).toEqual([{ n: 1 }]);
  // The punch itself is unchanged until someone else reviews the fix; the card waits on it.
  expect(await f.q("SELECT clock_out_at::text AS out FROM time_entries WHERE id='TC-A1'")).toEqual([{ out: expect.stringContaining('20:00:00') }]);
  const avery = person(await read(), 'c34-a');
  expect(avery).toMatchObject({ pendingCorrections: 1, blockedBy: 'issues', recordedMinutes: 480 });
  expect(avery.issues).toContain('pending_correction');
  expect((await fix(employee, 'c34-b'))).toEqual({ status: 403, body: { state: 'denied' } });
});

it('shows the Owner what a Clocker recorded when someone there asked for a check, and changes nothing', async () => {
  const service = new ClockerPunchService(f.key, f.db.executor), a = await f.identity();
  const commandId = randomUUID();
  await service.execute(a.proof, { commandId, action: 'CLOCK_IN', verificationId: (await service.read(a.proof)).verificationId,
    expected: { revision: 0, timeEntryId: null, timeEntryVersion: null, breakEntryId: null, breakEntryVersion: null } });
  const requestId = randomUUID();
  expect(await requestClockerReview((await f.identity()).proof, { requestId, commandId }, f.db.executor)).toMatchObject({ state: 'saved' });
  const before = await f.q('SELECT (SELECT count(*) FROM time_entries)::int AS entries,(SELECT count(*) FROM clocker_command_ledger)::int AS ledger');
  const list = await listOwnerClockerRecovery(owner, null, f.db.executor);
  expect(list).toMatchObject({ status: 200, body: { state: 'ready', requests: [{ requestId, commandId, requesterId: 'c34-a' }], nextCursor: null } });
  const review = await readOwnerClockerRecovery(owner, commandId, f.db.executor);
  expect(review).toMatchObject({ status: 200, body: { state: 'ready', commandId, receipts: [{ employeeId: 'c34-a', action: 'CLOCK_IN' }] } });
  const isoZ = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
  expect((review.body as { receipts: { performedAt: string }[] }).receipts[0].performedAt).toMatch(isoZ);
  expect((list.body as { requests: { requestedAt: string }[] }).requests[0].requestedAt).toMatch(isoZ);
  // A command the ledger never saw reads as nothing recorded.
  expect((await readOwnerClockerRecovery(owner, randomUUID(), f.db.executor)).body).toMatchObject({ state: 'ready', receipts: [] });
  expect(await f.q('SELECT (SELECT count(*) FROM time_entries)::int AS entries,(SELECT count(*) FROM clocker_command_ledger)::int AS ledger')).toEqual(before);
  expect((await listOwnerClockerRecovery(employee, null, f.db.executor)).status).toBe(403);
  expect((await readOwnerClockerRecovery(owner, 'not-a-command', f.db.executor)).status).toBe(400);
  expect((await listOwnerClockerRecovery(owner, '!!', f.db.executor)).status).toBe(400);
});

it('approves an Owner’s own clean timecard once and records the Owner as actor', async () => {
  const card = person(await read(), owner.employee.id);
  const operationId = randomUUID();
  const first = await approve(owner, card, { operationId });
  expect(first.body).toEqual({ state: 'done', revision: 1, ownChange: true });
  expect(await approve(owner, card, { operationId })).toEqual(first);
  expect(await f.q('SELECT actor_employee_id, employee_id, own_change FROM timecard_revisions WHERE operation_id=$1', [operationId]))
    .toEqual([{ actor_employee_id: owner.employee.id, employee_id: owner.employee.id, own_change: true }]);
});

it('decides an Owner’s own time fix atomically and replays the same decision', async () => {
  const operationId = randomUUID();
  const fix = () => fixOwnerTime(owner, { employeeId: owner.employee.id, command: {
    operationId, kind: 'MISSING_ENTRY', locationId: 'loc-1',
    proposedStartAt: '2026-09-22T12:00:00Z', proposedEndAt: '2026-09-22T19:30:00Z', reason: 'Record time worked.' } }, f.db.executor);
  const first = await fix();
  expect(first.body).toMatchObject({ state: 'done', waitsForReview: false, revision: 2, ownChange: true });
  expect(await fix()).toEqual(first);
  expect(await f.q(`SELECT event_kind, actor_employee_id, result->>'ownChange' AS own_change
    FROM time_correction_events WHERE request_id=$1 ORDER BY revision`, [operationId])).toEqual([
    { event_kind: 'REQUESTED', actor_employee_id: owner.employee.id, own_change: null },
    { event_kind: 'APPROVED', actor_employee_id: owner.employee.id, own_change: 'true' },
  ]);
  expect(person(await read(), owner.employee.id)).toMatchObject({ pendingCorrections: 0, recordedMinutes: 450 });
});
