import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it, rs } from '@rstest/core';
import { createDisposableExchangeDatabase } from './local-postgres';
import { reviewedFixtureSource } from './shift-change-api';
import { fixtureShift, proof, seedShiftChanges } from './shift-change-fixture';
import { executeShiftChange } from '../../lib/data/shift-changes';
import { readOwnerHistory } from '../../lib/native-api/owner-history.server';
import type { HistoryItem } from '../../lib/native-api/owner-history';

// Decided history (Phase 2 Owner, Dec 7, 2026), end to end on an owned, disposable PostgreSQL with fictional people:
// the web's decided time-off lists and its shift-change Activity tab. Nothing here touches an existing database.
let db: Awaited<ReturnType<typeof createDisposableExchangeDatabase>>;
rs.mock('../../lib/db', () => {
  // The Activity tab's reads use the application driver; route it to the disposable database.
  const statement = (text: string, values: readonly unknown[] = [], options?: { fetchOptions?: { signal?: AbortSignal } }) => ({ statement: { text, values },
    then: (yes: (rows: unknown[]) => unknown, no: (error: unknown) => unknown) => db.executor.query({ text, values }, options?.fetchOptions?.signal).then(yes, no) });
  return { getDb: () => ({ query: statement, transaction: (queries: { statement: { text: string; values: readonly unknown[] } }[], options?: { fetchOptions?: { signal?: AbortSignal } }) =>
    db.executor.transaction(queries.map(x => x.statement), options?.fetchOptions?.signal) }), queryRows: (rows: unknown) => rows };
});
const q = (text: string, values: readonly unknown[] = []) => db.executor.query<Record<string, unknown>>({ text, values });
type History = { state: string; timeZone: string; timeOff: { state: string; items: HistoryItem[]; more: boolean }; shiftChanges: { state: string; items: HistoryItem[] } };
const isoZ = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

beforeAll(async () => {
  process.env.PUSH_ENVIRONMENT = 'test';
  db = await createDisposableExchangeDatabase({ mode: 'current-runtime' });
  await seedShiftChanges(db.executor, { companyAccess: true });
  const leave = `INSERT INTO time_off_requests(id,employee_id,start_date,end_date,reason,status,reviewed_by,reviewed_at,cancelled_by,cancelled_at,created_at)
    VALUES($1,$2,$3,$3,'LEAVE-PRIVATE',$4,$5,$6,$7,$8,'2035-10-01T12:00:00Z')`;
  await q(leave, ['to-ok', 'e1', '2035-11-03', 'APPROVED', 'owner', '2035-10-02T12:00:00Z', null, null]);
  await q(leave, ['to-no', 'e2', '2035-11-04', 'DENIED', 'owner', '2035-10-03T12:00:00Z', null, null]);
  // Approved, then cancelled by the Owner: once in history, as cancelled, naming who cancelled it.
  await q(leave, ['to-off', 'e3', '2035-11-05', 'CANCELLED', 'owner', '2035-10-02T13:00:00Z', 'owner', '2035-10-04T12:00:00Z']);
  // Withdrawn by the person: cancelled, naming nobody.
  await q(leave, ['to-wd', 'e1', '2035-11-06', 'CANCELLED', 'e1', '2035-10-05T12:00:00Z', null, null]);
  await q(leave, ['to-wait', 'e2', '2035-11-07', 'PENDING', null, null, null, null]);
});
afterAll(async () => db?.dispose());

async function cantWork(shiftId: string, date: string, decide: 'APPROVE_CALLOUT' | 'DECLINE_CALLOUT' | null) {
  await fixtureShift(db.executor, shiftId, 'e1', date);
  const reported = await executeShiftChange(proof('e1'), { kind: 'SUBMIT_CALLOUT', operationId: randomUUID(), ...await reviewedFixtureSource(db.executor, shiftId), reasonCode: 'ILLNESS', reasonNote: 'HISTORY-PRIVATE' }, db.executor);
  if (reported.status !== 'pending') throw Error('report failed');
  if (decide) expect(['completed', 'closed']).toContain((await executeShiftChange(proof('owner'), { kind: decide, operationId: randomUUID(), requestId: reported.requestId, expectedRevision: 1 }, db.executor)).status);
  return reported.requestId;
}
async function read(): Promise<History> {
  const r = await readOwnerHistory(proof('owner'), db.executor);
  expect(r.status).toBe(200);
  return r.body as unknown as History;
}

it('lists decided time off once each, newest decision first, with who decided, and leaves out pending and private reasons', async () => {
  const h = await read();
  expect(h.timeOff.state).toBe('ready');
  expect(h.timeOff.more).toBe(false);
  expect(h.timeOff.items.map(i => [i.id, i.outcome, i.decidedBy])).toEqual([
    ['to-wd', 'cancelled', null], ['to-off', 'cancelled', 'Fictional owner'], ['to-no', 'declined', 'Fictional owner'], ['to-ok', 'approved', 'Fictional owner'],
  ]);
  expect(h.timeOff.items[1]).toMatchObject({ type: 'time_off', employeeId: 'e3', startDate: '2035-11-05', endDate: '2035-11-05', decidedAt: '2035-10-04T12:00:00.000Z', requestedAt: '2035-10-01T12:00:00.000Z' });
  expect(JSON.stringify(h)).not.toContain('LEAVE-PRIVATE');
});

it('lists finished can\'t-work reports and cover requests with when they were decided, never the private note or a pending one', async () => {
  const approved = await cantWork('hist-ok', '2035-12-03', 'APPROVE_CALLOUT');
  const declined = await cantWork('hist-no', '2035-12-04', 'DECLINE_CALLOUT');
  const pending = await cantWork('hist-wait', '2035-12-05', null);
  const terms = await fixtureShift(db.executor, 'hist-cover', 'e2', '2035-12-06');
  const offer = await executeShiftChange(proof('e2'), { kind: 'OFFER_COVERAGE', operationId: randomUUID(), ...terms }, db.executor);
  if (offer.status !== 'pending') throw Error('offer failed');
  expect((await executeShiftChange(proof('e2'), { kind: 'CANCEL', operationId: randomUUID(), requestId: offer.requestId, expectedRevision: 1 }, db.executor)).status).toMatch(/^(completed|closed)$/);
  const h = await read();
  expect(h.shiftChanges.state).toBe('ready');
  const byId = new Map(h.shiftChanges.items.map(i => [i.id, i]));
  expect(byId.get(approved)).toMatchObject({ type: 'cant_work', outcome: 'approved', employeeId: 'e1', shift: { date: '2035-12-03', startTime: '08:00' } });
  expect(byId.get(declined)).toMatchObject({ type: 'cant_work', outcome: 'declined' });
  expect(byId.get(offer.requestId)).toMatchObject({ type: 'cover', outcome: 'cancelled', employeeId: 'e2', shift: { date: '2035-12-06' } });
  expect(byId.has(pending)).toBe(false);
  for (const item of h.shiftChanges.items) { expect(item.decidedAt).toMatch(isoZ); expect(item.requestedAt).toMatch(isoZ); }
  expect(JSON.stringify(h)).not.toContain('HISTORY-PRIVATE');
});

it('is Owner only, and reads nothing for anyone else', async () => {
  expect(await readOwnerHistory(proof('e2'), db.executor)).toEqual({ status: 403, body: { state: 'denied' } });
});
