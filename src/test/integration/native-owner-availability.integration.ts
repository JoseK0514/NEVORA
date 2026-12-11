import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, rs } from '@rstest/core';
import { businessDate } from '../../lib/business-time';
import { addDays, weekStartFor } from '../../lib/date-utils';
import { adjustOwnerTimeOffBalance, readOwnerAvailability, readOwnerTimeOffBalance, setOwnerAvailabilityDeadline } from '../../lib/native-api/owner-availability.server';
import type { SessionMutationProof } from '../../lib/shift-changes/types';
import { applyWorkforceCommand } from '../../lib/workforce/settings.server';
import { companyAccessFixture } from './company-access-fixture';

// Team availability, the weekly deadline and a person's time-off balance (Phase 2 Owner, Dec 7, 2026), end to end on
// an owned, disposable PostgreSQL with fictional people: the web's own reads and commands. Nothing here touches an
// existing database or sends a notification.
rs.mock('server-only', () => ({}));
let f: Awaited<ReturnType<typeof companyAccessFixture>>;
rs.mock('../../lib/db', () => {
  // The availability reads use the application driver; route it to the disposable database.
  const statement = (text: string, values: readonly unknown[] = [], options?: { fetchOptions?: { signal?: AbortSignal } }) => ({ statement: { text, values },
    then: (yes: (rows: unknown[]) => unknown, no: (error: unknown) => unknown) => f.db.executor.query({ text, values }, options?.fetchOptions?.signal).then(yes, no) });
  return { getDb: () => ({ query: statement, transaction: (queries: { statement: { text: string; values: readonly unknown[] } }[], options?: { fetchOptions?: { signal?: AbortSignal } }) =>
    f.db.executor.transaction(queries.map(x => x.statement), options?.fetchOptions?.signal) }), queryRows: (rows: unknown) => rows };
});
const employee: SessionMutationProof = { employee: { id: 'target', firstName: 'Target', lastName: 'QA', role: 'EMPLOYEE', primaryLocationId: 'loc-1' }, sessionTokenHash: 'd'.repeat(64) };
let zone = '', today = '';

beforeEach(async () => {
  f = await companyAccessFixture();
  await f.q(`INSERT INTO employee_location_eligibility VALUES ('target','loc-1');
    INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('d',64),'target',clock_timestamp()+interval '1 hour');
    INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time) VALUES('aw-1','target',1,'08:00','12:00')`);
  zone = String((await f.q<{ time_zone: string }>('SELECT time_zone FROM workspaces LIMIT 1'))[0].time_zone);
  today = businessDate(new Date(), zone);
});
afterEach(async () => f?.db.dispose());

type Availability = { weekStart: string; currentWeek: string; deadline: string | null; locked: boolean; timeZone: string; submitted: number;
  people: { employeeId: string; state: string; submitted: boolean; windows: { dayOfWeek: number; startTime: string }[] }[] };
const read = async (week: string | null = null, observedAt?: Date) => { const r = await readOwnerAvailability(f.owner, week, f.db.executor, observedAt); expect(r.status).toBe(200); return r.body as unknown as Availability; };
const deadline = (weekStart: string, at: string | null, timeZone = zone) => setOwnerAvailabilityDeadline(f.owner, { weekStart, deadline: at, timeZone }, f.db.executor);

it('reads who still owes availability for a week, and sets, repeats and clears that week\'s deadline in the workplace\'s zone', async () => {
  const thisWeek = weekStartFor(today), next = addDays(thisWeek, 7);
  const now = await read();
  // No deadline anywhere: this week, as the web shows it.
  expect(now).toMatchObject({ weekStart: thisWeek, currentWeek: thisWeek, deadline: null, locked: false, timeZone: zone });
  const target = now.people.find(p => p.employeeId === 'target');
  expect(target).toMatchObject({ state: 'not_submitted', submitted: false });
  // Managers and Owners don't owe availability.
  expect(now.people.map(p => p.employeeId)).not.toContain('manager');
  const at = `${addDays(next, -3)}T17:00`;
  const set = await deadline(next, at);
  expect(set).toMatchObject({ status: 200, body: { state: 'done', weekStart: next, deadline: expect.stringMatching(/Z$/) } });
  // Setting the same deadline again changes nothing.
  expect((await deadline(next, at)).body).toEqual(set.body);
  // The next week with a deadline is the default, and its normal pattern is carried into that week.
  // Observe both sides of the saved deadline independent of the wall clock on the CI runner.
  const savedDeadline = (set.body as { deadline: string }).deadline;
  const cutoff = Date.parse(savedDeadline);
  const upcoming = await read(null, new Date(cutoff - 1));
  expect(upcoming).toMatchObject({ weekStart: next, deadline: savedDeadline, locked: false });
  expect(upcoming.people.find(p => p.employeeId === 'target')?.windows).toEqual([expect.objectContaining({ dayOfWeek: 1, startTime: '08:00' })]);
  expect(await read(next, new Date(cutoff + 1))).toMatchObject({ weekStart: next, deadline: savedDeadline, locked: true });
  // The Owner saw another zone: refused, nothing changes.
  expect(await deadline(next, `${addDays(next, -2)}T09:00`, 'Europe/Madrid')).toEqual({ status: 409, body: { state: 'changed', reason: 'time_zone' } });
  expect((await read(next)).deadline).toBe((set.body as { deadline: string }).deadline);
  expect((await deadline(next, null)).body).toMatchObject({ state: 'done', deadline: null });
  expect((await read(next)).deadline).toBeNull();
  expect((await deadline('2030-10-08', at)).status).toBe(400);
  expect((await setOwnerAvailabilityDeadline(f.owner, { weekStart: next, deadline: '5pm', timeZone: zone }, f.db.executor)).status).toBe(400);
  expect((await readOwnerAvailability(employee, null, f.db.executor)).status).toBe(403);
  expect((await readOwnerAvailability(f.manager, null, f.db.executor)).status).toBe(403);
  expect((await setOwnerAvailabilityDeadline(employee, { weekStart: next, deadline: at, timeZone: zone }, f.db.executor)).status).toBe(403);
});

it('reads a person\'s balance with the policy revision, and adjusts it once per operation through the web\'s ledger', async () => {
  const policy = await applyWorkforceCommand(f.owner, { operationId: randomUUID(), kind: 'PTO_POLICY', code: 'VACATION', label: 'Vacation', enabled: true,
    fullDayMinutes: 480, earnedMinutesPer100Hours: 0, carryoverCapMinutes: 0, expectedRevision: 0 }, f.db.executor);
  expect(policy.state).toBe('saved');
  const first = await readOwnerTimeOffBalance(f.owner, 'target', f.db.executor);
  expect(first).toMatchObject({ status: 200, body: { state: 'ready', employeeId: 'target', checkedOn: today,
    balances: [{ code: 'VACATION', label: 'Vacation', balanceMinutes: 0, policyRevision: 1, fullDayMinutes: 480 }], entries: [] } });
  const adjust = (over: Record<string, unknown> = {}) => adjustOwnerTimeOffBalance(f.owner, 'target', { operationId: randomUUID(), policyCode: 'VACATION',
    expectedPolicyRevision: 1, effectiveDate: today, minutes: 480, note: 'Opening balance from paper records.', ...over }, f.db.executor);
  const op = randomUUID();
  const added = await adjust({ operationId: op });
  expect(added).toMatchObject({ status: 200, body: { state: 'done', id: expect.any(String), minutes: 480, balanceMinutes: 480 } });
  // The reply was lost and the app resends: the same receipt, added once.
  expect(await adjust({ operationId: op })).toEqual(added);
  // The same operation with different minutes is not a resend.
  expect((await adjust({ operationId: op, minutes: 60 })).status).toBe(409);
  // Below zero, a stale policy and a future date are refused as changed.
  expect((await adjust({ minutes: -600 })).body).toEqual({ state: 'changed', reason: 'conflict' });
  expect((await adjust({ expectedPolicyRevision: 2 })).status).toBe(409);
  expect((await adjust({ effectiveDate: addDays(today, 2) })).status).toBe(409);
  expect((await adjust({ minutes: 0 })).status).toBe(400);
  expect((await adjust({ note: '' })).status).toBe(400);
  expect((await adjustOwnerTimeOffBalance(f.owner, 'target', { operationId: randomUUID(), policyCode: 'VACATION', expectedPolicyRevision: 1, effectiveDate: today,
    minutes: 60, note: 'x', entryKind: 'OPENING' }, f.db.executor)).status).toBe(400);
  const after = await readOwnerTimeOffBalance(f.owner, 'target', f.db.executor);
  expect(after.body).toMatchObject({ balances: [{ balanceMinutes: 480 }], entries: [{ kind: 'adjustment', minutes: 480, effectiveDate: today, note: 'Opening balance from paper records.', recordedAt: expect.stringMatching(/Z$/) }] });
  expect(await f.q("SELECT count(*)::int AS n FROM pto_ledger WHERE employee_id='target'")).toEqual([{ n: 1 }]);
  expect((await readOwnerTimeOffBalance(f.owner, 'nobody', f.db.executor)).status).toBe(404);
  expect((await readOwnerTimeOffBalance(employee, 'target', f.db.executor)).status).toBe(403);
  expect((await adjustOwnerTimeOffBalance(f.manager, 'target', { operationId: randomUUID(), policyCode: 'VACATION', expectedPolicyRevision: 1, effectiveDate: today, minutes: 60, note: 'x' }, f.db.executor)).status).toBe(403);
});
