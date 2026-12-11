import { afterEach, beforeEach, expect, it } from '@rstest/core';
import { randomUUID } from 'node:crypto';
import { createDisposableFoundationDatabase } from './local-postgres';
import { installFixtureCompanyAccess } from './fixture-company-access';
import { fixtureProof } from './shift-change-api';
import {
  applyOwnerCopy, checkOwnerShift, createOwnerShift, deleteOwnerShift, editOwnerShift, previewOwnerCopy, publishOwnerWeek, readOwnerPublishReview, readOwnerWeek,
} from '../../lib/native-api/owner-schedule.server';
import { readOwnerCoverage } from '../../lib/native-api/owner-coverage.server';
import { assignOperationalScope, readOwnerOperationalScope } from '../../lib/company-access/operational-scope.server';
import type { ShiftDraft } from '../../lib/native-api/owner-schedule';
import type { SessionMutationProof } from '../../lib/shift-changes/types';

// The native Owner Schedule (Phase 1, Dec 6, 2026) over the web's own schedule writers, end to end on an owned,
// disposable PostgreSQL with fictional people. Nothing here touches an existing database.
const week = '2030-10-07', next = '2030-10-14';
let db: Awaited<ReturnType<typeof createDisposableFoundationDatabase>>;
let owner: SessionMutationProof;
const q = (text: string, values: unknown[] = []) => db.executor.query<Record<string, unknown>>({ text, values });
const noReadiness = async () => null;
const draft = (over: Partial<ShiftDraft> = {}): ShiftDraft => ({
  employeeId: 'ANA', locationId: 'loc-1', date: '2030-10-08', startTime: '07:00', endTime: '15:00', positionId: null, notes: null, isLead: false, ...over,
});
type Week = { shifts: { id: string; version: string; state: string; employeeId: string; startTime: string }[]; removed: unknown[]; publish: { needed: boolean; draftLocations: number; heldChanges: number }; locations: { id: string; status: string }[]; people: { id: string; locationIds: string[] }[] };
const readWeek = async (w = week) => { const r = await readOwnerWeek(owner, w, db.executor); expect(r.status).toBe(200); return r.body as unknown as Week; };
const shiftCount = async () => Number((await q('SELECT count(*)::integer AS n FROM shifts'))[0].n);

beforeEach(async () => {
  db = await createDisposableFoundationDatabase({ mode: 'current-runtime' });
  await q(`UPDATE workspaces SET time_zone='America/Puerto_Rico';
    INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('OWNER','Olga','Fictional','555-0100','OWNER','loc-1'),
     ('ANA','Ana','Fictional','555-0102','EMPLOYEE','loc-1'),('BEN','Ben','Fictional','555-0103','EMPLOYEE','loc-1');
    INSERT INTO employee_location_eligibility VALUES('ANA','loc-1'),('BEN','loc-1');
    INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time) SELECT e||'-'||d,e,d,'00:00','24:00' FROM unnest(ARRAY['ANA','BEN']) e CROSS JOIN generate_series(0,6) d;`);
  await installFixtureCompanyAccess(db.executor);
  owner = await fixtureProof(db.executor, 'OWNER');
});
afterEach(async () => { await db?.dispose(); });

it('creates a draft shift once per operation, shows it as a draft with its version, and refuses a conflicting one', async () => {
  const op = randomUUID();
  expect(await createOwnerShift(owner, week, op, draft(), db.executor)).toMatchObject({ status: 200, body: { state: 'done', id: op } });
  // The reply was lost and the app retries the same operation: still one shift.
  expect(await createOwnerShift(owner, week, op, draft(), db.executor)).toMatchObject({ status: 200, body: { state: 'done', id: op } });
  expect(await shiftCount()).toBe(1);
  const view = await readWeek();
  expect(view.shifts).toEqual([expect.objectContaining({ id: op, state: 'draft', employeeId: 'ANA', startTime: '07:00' })]);
  expect(view.shifts[0].version).toMatch(/^[a-f0-9]{64}$/);
  expect(view.locations.find(l => l.id === 'loc-1')?.status).toBe('draft');
  expect(view.people.find(p => p.id === 'ANA')?.locationIds).toEqual(['loc-1']);
  expect(view.publish).toMatchObject({ needed: true, draftLocations: 1 });

  const overlap = draft({ startTime: '10:00', endTime: '18:00' });
  const check = await checkOwnerShift(owner, week, overlap, null, db.executor);
  expect(check.body.issues).toEqual(expect.arrayContaining([{ code: 'SHIFT_OVERLAP', blocking: true }]));
  // Editing the same shift to these hours doesn't conflict with itself.
  expect((await checkOwnerShift(owner, week, overlap, op, db.executor)).body.issues).not.toEqual(expect.arrayContaining([{ code: 'SHIFT_OVERLAP', blocking: true }]));
  expect(await createOwnerShift(owner, week, randomUUID(), overlap, db.executor)).toMatchObject({ status: 422, body: { state: 'refused', reason: 'SHIFT_OVERLAP' } });
  expect(await shiftCount()).toBe(1);
});

it('saves an edit only against the version the Owner saw, and reads a lost reply as saved', async () => {
  const op = randomUUID();
  await createOwnerShift(owner, week, op, draft(), db.executor);
  const [first] = (await readWeek()).shifts;
  expect(await editOwnerShift(owner, op, first.version, draft({ startTime: '08:00' }), db.executor)).toMatchObject({ status: 200, body: { state: 'done' } });
  // Same request again (lost reply): the shift already holds these values.
  expect(await editOwnerShift(owner, op, first.version, draft({ startTime: '08:00' }), db.executor)).toMatchObject({ status: 200 });
  // Someone else's change since: the old version is stale.
  expect(await editOwnerShift(owner, op, first.version, draft({ startTime: '09:00' }), db.executor)).toMatchObject({ status: 409, body: { state: 'changed' } });
  const [second] = (await readWeek()).shifts;
  expect(second.startTime).toBe('08:00');
  expect(await editOwnerShift(owner, op, second.version, draft({ startTime: '09:00', employeeId: 'BEN' }), db.executor)).toMatchObject({ status: 200 });
  expect((await readWeek()).shifts[0]).toMatchObject({ employeeId: 'BEN', startTime: '09:00' });
});

it('publishes what the review showed, once, and holds later edits and deletions until the next publish', async () => {
  const a = randomUUID(), b = randomUUID();
  await createOwnerShift(owner, week, a, draft(), db.executor);
  await createOwnerShift(owner, week, b, draft({ employeeId: 'BEN', date: '2030-10-09' }), db.executor);
  const review = await readOwnerPublishReview(owner, week, db.executor, noReadiness);
  expect(review.body).toMatchObject({ state: 'ready', hasChanges: true, draftLocationIds: ['loc-1'], warnings: [] });
  expect((review.body.people as { name: string; added: unknown[] }[]).map(p => [p.name, p.added.length])).toEqual([['Ana Fictional', 1], ['Ben Fictional', 1]]);
  const version = String(review.body.version);

  // The week changes after the review: publishing the old review is refused.
  const extra = randomUUID();
  await createOwnerShift(owner, week, extra, draft({ date: '2030-10-10' }), db.executor);
  expect(await publishOwnerWeek(owner, week, randomUUID(), version, db.executor)).toMatchObject({ status: 409, body: { state: 'changed' } });
  expect((await readWeek()).locations.find(l => l.id === 'loc-1')?.status).toBe('draft');

  const fresh = String((await readOwnerPublishReview(owner, week, db.executor, noReadiness)).body.version);
  const op = randomUUID();
  const published = await publishOwnerWeek(owner, week, op, fresh, db.executor);
  expect(published).toMatchObject({ status: 200, body: { state: 'done', revision: 1, people: 2 } });
  // Retried after a lost reply: the same revision, not a second one.
  expect(await publishOwnerWeek(owner, week, op, fresh, db.executor)).toMatchObject({ status: 200, body: { state: 'done', revision: 1 } });
  expect(Number((await q('SELECT count(*)::integer AS n FROM schedule_publication_revisions'))[0].n)).toBe(1);
  let view = await readWeek();
  expect(view.shifts.every(s => s.state === 'published')).toBe(true);
  expect(view.publish.needed).toBe(false);

  // An edit to the published week is held and marked changed; a delete is held and listed as removed.
  const shiftA = view.shifts.find(s => s.id === a)!, shiftB = view.shifts.find(s => s.id === b)!;
  expect(await editOwnerShift(owner, a, shiftA.version, draft({ startTime: '11:00', endTime: '19:00' }), db.executor)).toMatchObject({ status: 200 });
  expect(await deleteOwnerShift(owner, b, shiftB.version, db.executor)).toMatchObject({ status: 200, body: { state: 'done' } });
  // Retried delete after a lost reply: already gone, so done.
  expect(await deleteOwnerShift(owner, b, shiftB.version, db.executor)).toMatchObject({ status: 200, body: { state: 'done' } });
  view = await readWeek();
  expect(view.shifts.find(s => s.id === a)?.state).toBe('changed');
  expect(view.removed).toHaveLength(1);
  expect(view.publish).toMatchObject({ needed: true, heldChanges: 2 });
  const held = await readOwnerPublishReview(owner, week, db.executor, noReadiness);
  expect((held.body.people as { name: string; changed: unknown[]; removed: unknown[] }[]).map(p => [p.name, p.changed.length, p.removed.length]))
    .toEqual([['Ana Fictional', 1, 0], ['Ben Fictional', 0, 1]]);
  expect(await publishOwnerWeek(owner, week, randomUUID(), String(held.body.version), db.executor)).toMatchObject({ status: 200, body: { revision: 2, people: 2 } });
  expect((await readWeek()).publish.needed).toBe(false);
});

it('refuses a delete against a stale version and keeps the shift', async () => {
  const op = randomUUID();
  await createOwnerShift(owner, week, op, draft(), db.executor);
  const [shift] = (await readWeek()).shifts;
  await editOwnerShift(owner, op, shift.version, draft({ endTime: '14:00' }), db.executor);
  expect(await deleteOwnerShift(owner, op, shift.version, db.executor)).toMatchObject({ status: 409, body: { state: 'changed' } });
  expect(await shiftCount()).toBe(1);
});

it('previews Copy last week without writing, then copies once per operation', async () => {
  await createOwnerShift(owner, week, randomUUID(), draft(), db.executor);
  await createOwnerShift(owner, week, randomUUID(), draft({ employeeId: 'BEN', date: '2030-10-09', startTime: '09:00', endTime: '13:00' }), db.executor);
  await q(`INSERT INTO time_off_requests(id,employee_id,start_date,end_date,status) VALUES ('to-ben','BEN','2030-10-16','2030-10-16','APPROVED')`);
  const preview = await previewOwnerCopy(owner, next, db.executor);
  expect(preview.body).toMatchObject({ state: 'ready', shifts: 1, minutes: 480, people: 1, already: 0 });
  expect((preview.body.skipped as { employeeName: string; reason: string }[]).map(s => [s.employeeName, s.reason])).toEqual([['Ben Fictional', 'APPROVED_TIME_OFF']]);
  expect(await shiftCount()).toBe(2);

  const op = randomUUID();
  expect(await applyOwnerCopy(owner, next, op, db.executor)).toMatchObject({ status: 200, body: { state: 'done', shifts: 1 } });
  expect(await applyOwnerCopy(owner, next, op, db.executor)).toMatchObject({ status: 200, body: { state: 'done', shifts: 1 } });
  expect(await shiftCount()).toBe(3);
  expect((await readWeek(next)).shifts).toEqual([expect.objectContaining({ employeeId: 'ANA', state: 'draft' })]);
  expect((await previewOwnerCopy(owner, next, db.executor)).body).toMatchObject({ shifts: 0, already: 1 });
});

it('turns away anyone who is not the Owner', async () => {
  const ana = await fixtureProof(db.executor, 'ANA');
  expect((await readOwnerWeek(ana, week, db.executor)).status).toBe(403);
  expect((await createOwnerShift(ana, week, randomUUID(), draft(), db.executor)).status).toBe(403);
  expect((await publishOwnerWeek(ana, week, randomUUID(), 'a'.repeat(64), db.executor)).status).toBe(403);
  expect(await shiftCount()).toBe(0);
});

it('reads staffed openings for the signed-in Owner and keeps scheduling writes scoped to their week', async () => {
  await q(`INSERT INTO location_staffing_settings(location_id,minimum_staff_per_shift,requires_designated_lead)
    VALUES('loc-1',1,false) ON CONFLICT(location_id) DO UPDATE
    SET minimum_staff_per_shift=1,requires_designated_lead=false;
    INSERT INTO location_coverage_windows(id,location_id,day_of_week,start_time,end_time,minimum_staff) VALUES
    ('owner-coverage-sunday','loc-1',0,'22:00','24:00',1),
    ('owner-coverage-monday','loc-1',1,'00:00','06:00',1);`);
  const sunday = await readOwnerCoverage(owner, week, db.executor, new Date('2030-10-14T03:30:00Z'));
  expect(sunday).toMatchObject({status:200,body:{today:'2030-10-13',locations:[
    {id:'loc-1',gaps:[{date:'2030-10-13',startTime:'22:00',endTime:'24:00',openPlaces:1}]},
  ]}});

  const mondayNow = new Date('2030-10-14T05:00:00Z');
  const monday = await readOwnerCoverage(owner, next, db.executor, mondayNow);
  expect(monday).toMatchObject({status:200,body:{today:'2030-10-14',locations:[
    {id:'loc-1',gaps:[
      {date:'2030-10-14',startTime:'00:00',endTime:'06:00',openPlaces:1},
      {date:'2030-10-20',startTime:'22:00',endTime:'24:00',openPlaces:1},
    ]},
  ]}});
  expect(await readOwnerCoverage(owner, week, db.executor, mondayNow))
    .toMatchObject({status:200,body:{today:'2030-10-14',locations:[]}});
  const employee = await fixtureProof(db.executor, 'ANA');
  expect(await readOwnerCoverage(employee, next, db.executor, mondayNow)).toEqual({status:403,body:{state:'denied'}});
  expect(await shiftCount()).toBe(0);

  const shift = draft({date:next,startTime:'00:00',endTime:'06:00'});
  const op = randomUUID();
  expect(await createOwnerShift(owner, next, op, shift, db.executor)).toMatchObject({status:200,body:{state:'done'}});
  expect(await createOwnerShift(owner, next, op, shift, db.executor)).toMatchObject({status:200,body:{state:'done'}});
  expect(await q(`SELECT s.employee_id,s.date::text FROM shifts s JOIN schedules w ON w.id=s.schedule_id
    WHERE s.id=$1 AND w.week_start=$2`,[op,next])).toEqual([{employee_id:'ANA',date:next}]);
  expect(await shiftCount()).toBe(1);
  const after = await readOwnerCoverage(owner, next, db.executor, mondayNow);
  expect(after).toMatchObject({status:200,body:{today:'2030-10-14',locations:[
    {id:'loc-1',gaps:[{date:'2030-10-20',startTime:'22:00',endTime:'24:00',openPlaces:1}]},
  ]}});
});

it('requires current Owner authority even when a Manager has company-wide access', async () => {
  await q("UPDATE employees SET role='MANAGER' WHERE id='ANA'");
  const target = await readOwnerOperationalScope(owner, 'ANA', db.executor);
  if (target.state !== 'ready') throw new Error('Manager fixture is unavailable');
  const {employeeUpdatedAt, roleGeneration, scopeRevision} = target.data.current;
  const saved = await assignOperationalScope(owner, 'ANA', {
    action:'ASSIGN', operationId:randomUUID(), expectedEmployeeVersion:employeeUpdatedAt,
    expectedRoleGeneration:roleGeneration, expectedScopeRevision:scopeRevision,
    scope:{mode:'COMPANY',locationIds:[]},
  }, db.executor);
  expect(saved.state).toBe('saved');
  const manager = await fixtureProof(db.executor, 'ANA');
  const staleOwnerProof: SessionMutationProof = {...manager, employee:{...manager.employee, role:'OWNER'}};
  expect(await readOwnerCoverage(staleOwnerProof, week, db.executor)).toEqual({status:403,body:{state:'denied'}});
});
