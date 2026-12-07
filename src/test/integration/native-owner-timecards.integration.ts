import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it } from '@rstest/core';
import { createPunchFixture } from './clocker-punch-fixture';
import { approveOwnerTimecard, readOwnerTimecards } from '../../lib/native-api/owner-timecards.server';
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
  expect(person(w, 'c34-a').entries).toEqual([expect.objectContaining({ id: 'TC-A1', endAt: expect.stringMatching(/Z$/), adjusted: false })]);
  const blair = person(w, 'c34-b');
  expect(blair.issues).toContain('open_entry');
  expect(blair.flags).toEqual(['missed_punch', 'long_shift', 'over_hours']);
  expect(blair).toMatchObject({ maximumWeeklyHours: 10, blockedBy: 'issues' });
  // The Owner's own card is never theirs to approve.
  expect(person(w, 'c34-owner').blockedBy).toBe('self');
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
  // Open time and one's own card come back with the database's reason.
  expect((await approve(owner, person(after, 'c34-b'))).body).toEqual({ state: 'refused', reason: 'unresolved_time' });
  expect((await approve(owner, person(after, 'c34-owner'))).body).toEqual({ state: 'refused', reason: 'self_review' });
  expect((await approve(employee, person(after, 'c34-b'))).status).toBe(503);
  expect(person(await read(), 'c34-b').state).toBe('draft');
});
