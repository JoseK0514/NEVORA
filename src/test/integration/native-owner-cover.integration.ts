import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from '@rstest/core';
import { createDisposableExchangeDatabase } from './local-postgres';
import { reviewedFixtureSource } from './shift-change-api';
import { fixtureShift, proof, seedShiftChanges } from './shift-change-fixture';
import { executeShiftChange } from '../../lib/data/shift-changes';
import { offerOwnerCover, readOwnerCover } from '../../lib/native-api/owner-cover.server';

// Find cover after an approved can't-work (Phase 2 Owner, Dec 7, 2026), end to end on an owned, disposable PostgreSQL
// with fictional people: the web's own cover request, its eligibility and order, and its "Coverage available"
// invitation. Nothing here touches an existing database or sends anything: notifications stay pending rows.
let db: Awaited<ReturnType<typeof createDisposableExchangeDatabase>>;
const q = (text: string, values: readonly unknown[] = []) => db.executor.query<Record<string, unknown>>({ text, values });
const now = new Date('2035-11-30T12:00:00Z');
type Person = { employeeId: string; reasons: string[]; invitedAt: string | null; needsYourOk: boolean };
type Cover = { status: string; people: Person[]; shift: { date: string; startTime: string }; calledOut: { employeeId: string } | null; takenBy: { employeeId: string } | null; requestId: string };

beforeAll(async () => {
  process.env.PUSH_ENVIRONMENT = 'test';
  db = await createDisposableExchangeDatabase({ mode: 'current-runtime' });
  await seedShiftChanges(db.executor, { companyAccess: true });
});
afterAll(async () => db?.dispose());

async function approvedCantWork(shiftId: string, date: string) {
  await fixtureShift(db.executor, shiftId, 'e1', date);
  const reported = await executeShiftChange(proof('e1'), { kind: 'SUBMIT_CALLOUT', operationId: randomUUID(), ...await reviewedFixtureSource(db.executor, shiftId), reasonCode: 'ILLNESS', reasonNote: 'COVER-PRIVATE' }, db.executor);
  if (reported.status !== 'pending') throw Error('report failed');
  expect((await executeShiftChange(proof('owner'), { kind: 'APPROVE_CALLOUT', operationId: randomUUID(), requestId: reported.requestId, expectedRevision: 1 }, db.executor)).status).toBe('completed');
  return reported.requestId;
}
const read = async (id: string) => { const r = await readOwnerCover(proof('owner'), id, db.executor, now); expect(r.status).toBe(200); return r.body as unknown as Cover; };
const offers = (requestId: string) => q("SELECT employee_id,event_key FROM notifications WHERE source_id=$1 AND type='COVERAGE_INVITATION' AND event_key LIKE '%:COVERAGE_OFFER:%' ORDER BY employee_id", [requestId]);

it('lists who can take an approved can\'t-work, in the rules\' order with reasons, and never the person who called out', async () => {
  const id = await approvedCantWork('cover-read', '2035-12-03');
  const cover = await read(id);
  expect(cover).toMatchObject({ status: 'open', shift: { date: '2035-12-03', startTime: '08:00' }, calledOut: { employeeId: 'e1' }, takenBy: null });
  expect(cover.people.map(p => p.employeeId).sort()).toEqual(['e2', 'e3']);
  for (const p of cover.people) expect(p).toMatchObject({ needsYourOk: false, invitedAt: null, reasons: expect.arrayContaining(['home_location', 'under_target']) });
  // The private reason never reaches the Owner's cover list.
  expect(JSON.stringify(cover)).not.toContain('COVER-PRIVATE');
});

it('is Owner and Manager company access only; an employee is refused, and unknown or undecided can\'t-works say so', async () => {
  const id = await approvedCantWork('cover-access', '2035-12-04');
  expect((await readOwnerCover(proof('e2'), id, db.executor, now)).status).toBe(403);
  expect((await offerOwnerCover(proof('e2'), id, randomUUID(), ['e3'], db.executor, now)).status).toBe(403);
  expect((await readOwnerCover(proof('owner'), 'no-such-callout', db.executor, now)).status).toBe(404);
  await fixtureShift(db.executor, 'cover-pending', 'e1', '2035-12-05');
  const pending = await executeShiftChange(proof('e1'), { kind: 'SUBMIT_CALLOUT', operationId: randomUUID(), ...await reviewedFixtureSource(db.executor, 'cover-pending'), reasonCode: 'ILLNESS' }, db.executor);
  if (pending.status !== 'pending') throw Error('report failed');
  expect((await readOwnerCover(proof('owner'), pending.requestId, db.executor, now)).body).toMatchObject({ state: 'ready', status: 'not_open' });
  expect((await offerOwnerCover(proof('owner'), pending.requestId, randomUUID(), ['e2'], db.executor, now)).body).toMatchObject({ state: 'refused', reason: 'not_open' });
});

it('offers to the chosen people who can still take it, once per operation, and shows when each was asked', async () => {
  const id = await approvedCantWork('cover-offer', '2035-12-06');
  const { requestId } = await read(id);
  const op = randomUUID();
  // e1 called out, so e1 can't take it: skipped, not sent.
  const e1Skipped = { employeeId: 'e1', reason: 'not_eligible' };
  expect((await offerOwnerCover(proof('owner'), id, op, ['e2', 'e1'], db.executor, now)).body).toEqual({ state: 'done', offered: ['e2'], skipped: [e1Skipped] });
  // The reply was lost and the app retries the same operation: nothing more is sent.
  expect((await offerOwnerCover(proof('owner'), id, op, ['e2', 'e1'], db.executor, now)).body).toEqual({ state: 'done', offered: ['e2'], skipped: [e1Skipped] });
  const sent = await offers(requestId);
  expect(sent.map(r => r.employee_id)).toEqual(['e2']);
  expect(String(sent[0].event_key)).toBe(`test:COVERAGE_OFFER:${requestId}:e2:${op}`);
  // Same title and destination as the web's own invitation.
  expect((await q("SELECT title,action_href,push_state FROM notifications WHERE source_id=$1 AND type='COVERAGE_INVITATION'", [requestId]))[0])
    .toMatchObject({ title: 'Coverage available', push_state: 'pending' });
  const after = await read(id);
  expect(after.people.find(p => p.employeeId === 'e2')?.invitedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  expect(after.people.find(p => p.employeeId === 'e3')?.invitedAt).toBeNull();
  // A second offer minutes later goes only to people not asked in the last 15 minutes.
  expect((await offerOwnerCover(proof('owner'), id, randomUUID(), ['e2', 'e3'], db.executor, now)).body)
    .toEqual({ state: 'done', offered: ['e3'], skipped: [{ employeeId: 'e2', reason: 'recently_offered' }] });
  expect(await offers(requestId)).toHaveLength(2);
  // Nobody left to send it to: refused, and why.
  expect((await offerOwnerCover(proof('owner'), id, randomUUID(), ['e2', 'e3'], db.executor, now)).body).toEqual({ state: 'refused', reason: 'recently_offered' });
  expect((await offerOwnerCover(proof('owner'), id, randomUUID(), ['e1'], db.executor, now)).body).toMatchObject({ state: 'refused', reason: 'not_eligible' });
  // A mix of someone too recent and someone who can't take it reads as too recent: the Owner can wait and resend.
  expect((await offerOwnerCover(proof('owner'), id, randomUUID(), ['e1', 'e2'], db.executor, now)).body).toMatchObject({ state: 'refused', reason: 'recently_offered' });
  // Once 15 minutes have passed (the database's clock), e2 can be asked again.
  await q("UPDATE notifications SET created_at=created_at-interval '16 minutes' WHERE source_id=$1 AND employee_id='e2'", [requestId]);
  expect((await offerOwnerCover(proof('owner'), id, randomUUID(), ['e2', 'e3'], db.executor, now)).body)
    .toEqual({ state: 'done', offered: ['e2'], skipped: [{ employeeId: 'e3', reason: 'recently_offered' }] });
  expect(await offers(requestId)).toHaveLength(3);
});

it('follows the cover live: once someone takes it, it shows who, lists no one, and refuses new offers', async () => {
  const id = await approvedCantWork('cover-taken', '2035-12-07');
  const { requestId } = await read(id);
  const [live] = await q('SELECT request_revision FROM shift_exchanges WHERE id=$1', [requestId]);
  expect((await executeShiftChange(proof('e3'), { kind: 'ACCEPT', operationId: randomUUID(), requestId, expectedRevision: Number(live.request_revision) }, db.executor)).status).toBe('completed');
  expect(await read(id)).toMatchObject({ status: 'covered', takenBy: { employeeId: 'e3' }, people: [] });
  expect((await offerOwnerCover(proof('owner'), id, randomUUID(), ['e2'], db.executor, now)).body).toMatchObject({ state: 'refused', reason: 'taken' });
  expect(await offers(requestId)).toHaveLength(0);
});
