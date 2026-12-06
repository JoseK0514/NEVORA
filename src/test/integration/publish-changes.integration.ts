import { afterEach, beforeEach, expect, it } from '@rstest/core';
import { createDisposableFoundationDatabase } from './local-postgres';
import { installFixtureCompanyAccess } from './fixture-company-access';
import { fixtureProof } from './shift-change-api';
import { insertShift, updateShift, deleteShift, publishScheduleWithRevision, publishScheduleChanges } from './management-api';
import { readSchedulePendingChanges } from '../../lib/company-access/operational-read.server';
import { readEmployeePublishedAssignments } from '../../lib/data/employee-published-assignments.server';
import { readEmployeeWeeklyReview } from '../../lib/data/employee-weekly-review.server';
import { getCalloutShift, getPublishedShift, listEmployeePublishedShifts, listSwapTargets } from '../../lib/data/exchanges';
import { randomUUID } from 'node:crypto';
import { executeShiftChange, readShiftChangeAvailability, PUBLISH_CHANGES_FIRST } from '../../lib/data/shift-changes';
import { saveShiftChangePolicy } from '../../lib/data/shift-change-policy';
import { COVERAGE_SETUP_NOTICE } from '../../lib/shift-changes/policy';
import { readShiftChangeTerms } from '../../lib/data/shift-change-snapshot';
import { matchesCalloutShift } from '../../lib/shift-changes/displayed-terms';
import { getCallout, listEmployeeCallouts, shownCalloutTerms } from '../../lib/data/callouts';
import { readShiftChangeHistoryView } from '../../lib/data/shift-change-views';
import { readEmployeeExchange } from '../../lib/data/employee-exchange.server';
import { readNotificationWeekState } from '../../lib/data/notification-transactions';
import { shiftBoundaryInstants } from '../../lib/business-time';
import { reviewTimeOffRequest } from '../../lib/data/requests';
import { readLeaveStaffing } from '../../lib/time-off-staffing/service.server';
import { mutateTimecard, readTimecards } from '../../lib/timecards/service';

// Publish changes (Jose, 2026-10-29), end to end on disposable PostgreSQL with
// fictional people: edits to a published week are held (live row + history),
// nobody sees or is told about them until the Owner taps Publish changes.
const week = '2030-10-07';
let db: Awaited<ReturnType<typeof createDisposableFoundationDatabase>>;
const q = (text: string, values: unknown[] = []) => db.executor.query<Record<string, unknown>>({ text, values });
const count = async (table: string) => Number((await q(`SELECT count(*)::integer AS n FROM ${table}`))[0].n);
beforeEach(async () => {
  db = await createDisposableFoundationDatabase({ mode: 'current-runtime' });
  await q(`UPDATE workspaces SET time_zone='America/New_York';
    INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('owner','Olga','Fictional','555-0100','OWNER','loc-1'),('manager','Mo','Fictional','555-0101','MANAGER','loc-1'),
     ('ana','Ana','Fictional','555-0102','EMPLOYEE','loc-1'),('ben','Ben','Fictional','555-0103','EMPLOYEE','loc-1');
    INSERT INTO employee_location_eligibility VALUES('ana','loc-1'),('ben','loc-1');
    INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time) SELECT e||'-'||d,e,d,'00:00','24:00' FROM unnest(ARRAY['ana','ben']) e CROSS JOIN generate_series(0,6) d;
    INSERT INTO schedules(id,location_id,week_start,created_by) VALUES('pc-week','loc-1','${week}','owner');`);
  await installFixtureCompanyAccess(db.executor);
});
afterEach(async () => { await db?.dispose(); });

it('keeps the legacy published assignment in the same schedule, leave coverage and timecard reads after a held edit', async () => {
  const historicalWeek = '2026-09-21';
  const period = { startDate: historicalWeek, endDate: '2026-09-27' };
  await q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES ('pc-legacy','loc-1',$1,'PUBLISHED','owner')", [historicalWeek]);
  await q(`INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time,legacy_is_published)
    VALUES ('pc-legacy-shift','pc-legacy','ana','2026-09-22','08:00','12:00',true)`);
  const owner = await fixtureProof(db.executor, 'owner');
  const ana = await fixtureProof(db.executor, 'ana');
  const expectLegacy = async () => {
    expect(await readEmployeeWeeklyReview(ana, historicalWeek, db.executor)).toMatchObject({
      shifts: [{ id: 'pc-legacy-shift', startTime: '08:00', endTime: '12:00' }], displayedRevisionId: null,
    });
    expect(await readLeaveStaffing(owner, { weekStart: historicalWeek, requestId: 'pc-legacy-leave' }, db.executor)).toMatchObject({
      state: 'ready', items: [{ shiftId: 'pc-legacy-shift', startTime: '08:00', endTime: '12:00' }],
    });
    const response = await readTimecards(owner, period, db.executor);
    if (response.state !== 'ready') throw Error('Expected timecards');
    const card = response.cards.find(row => row.card.employeeId === 'ana')!;
    expect(card.card).toMatchObject({ issues: ['missing_shift_disposition'], shiftOutcomes: [{ assignmentId: 'legacy:pc-legacy-shift', status: 'UNRESOLVED' }] });
    expect(await mutateTimecard(owner, { ...period, employeeId: 'ana', expectedRevision: card.revision, expectedSourceHash: card.sourceHash,
      action: 'APPROVE', operationId: randomUUID() }, db.executor)).toMatchObject({ status: 'blocked', reason: 'missing_shift_disposition' });
  };
  await updateShift({ shiftId: 'pc-legacy-shift', employeeId: 'ana', actorEmployeeId: 'owner',
    date: '2026-09-22', startTime: '13:00', endTime: '17:00' }, db.executor);
  await insertShift({ scheduleId: 'pc-legacy', employeeId: 'ben', actorEmployeeId: 'owner',
    date: '2026-09-23', startTime: '09:00', endTime: '11:00' }, db.executor);
  const ben = await fixtureProof(db.executor, 'ben');
  expect(await readEmployeeWeeklyReview(ben, historicalWeek, db.executor)).toMatchObject({ shifts: [] });
  await q(`INSERT INTO time_off_requests(id,employee_id,start_date,end_date,start_time,end_time)
    VALUES ('pc-legacy-leave','ana','2026-09-22','2026-09-22','09:00','11:00')`);
  expect(await reviewTimeOffRequest({ requestId: 'pc-legacy-leave', managerId: 'owner', proof: owner, status: 'APPROVED' }, db.executor)).toBe(true);
  await expectLegacy();
  await deleteShift('pc-legacy-shift', 'owner', db.executor);
  await expectLegacy();
});

it('blocks publishing one location when its draft overlaps a still-published shift elsewhere', async () => {
  const ana = await fixtureProof(db.executor, 'ana');
  const base = { scheduleId: 'pc-week', date: '2030-10-08', startTime: '08:00', endTime: '12:00', actorEmployeeId: 'owner', employeeId: 'ana' };
  const shiftId = await insertShift(base, db.executor);
  await publishScheduleWithRevision({ locationId: 'loc-1', weekStart: week, managerId: 'owner' }, db.executor);
  await updateShift({ ...base, shiftId, startTime: '13:00', endTime: '17:00' }, db.executor);
  await q("INSERT INTO employee_location_eligibility VALUES ('ana','loc-2')");
  await q("INSERT INTO schedules(id,location_id,week_start,created_by) VALUES ('pc-loc2','loc-2',$1,'owner')", [week]);
  await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES ('pc-overlap','pc-loc2','ana','2030-10-08','09:00','11:00')");
  const notifications = await count('notifications');
  const publish = { locationId: 'loc-2', weekStart: week, managerId: 'owner' };
  await expect(publishScheduleWithRevision(publish, db.executor)).rejects.toMatchObject({ code: 'SHIFT_OVERLAP' });
  expect(await q("SELECT status FROM schedules WHERE id='pc-loc2'")).toEqual([{ status: 'DRAFT' }]);
  expect(await count('notifications')).toBe(notifications);
  expect(await readEmployeeWeeklyReview(ana, week, db.executor)).toMatchObject({
    shifts: [{ id: shiftId, startTime: '08:00', endTime: '12:00' }],
  });
  // The same-time Location B draft is valid once the held Location A move is published.
  expect((await publishScheduleChanges({ weekStart: week, managerId: 'owner' }, db.executor)).published).toBe(true);
  expect((await publishScheduleWithRevision(publish, db.executor)).revision).toBeTruthy();
});

it('blocks publishing a draft after overlapping time off is approved', async () => {
  const base = { scheduleId: 'pc-week', date: '2030-10-08', startTime: '08:00', endTime: '12:00', actorEmployeeId: 'owner', employeeId: 'ana' };
  await insertShift(base, db.executor);
  const owner = await fixtureProof(db.executor, 'owner');
  await q(`INSERT INTO time_off_requests(id,employee_id,start_date,end_date,start_time,end_time)
    VALUES('pc-leave','ana','2030-10-08','2030-10-08','11:00','13:00')`);
  expect(await reviewTimeOffRequest({ requestId: 'pc-leave', managerId: 'owner', proof: owner, status: 'APPROVED' }, db.executor)).toBe(true);
  const notifications = await count('notifications');
  const publish = { locationId: 'loc-1', weekStart: week, managerId: 'owner' };
  await expect(publishScheduleWithRevision(publish, db.executor)).rejects.toMatchObject({ code: 'APPROVED_TIME_OFF' });
  expect(await q("SELECT status FROM schedules WHERE id='pc-week'")).toEqual([{ status: 'DRAFT' }]);
  expect(await count('schedule_publication_revisions')).toBe(0);
  expect(await count('notifications')).toBe(notifications);
  expect(await reviewTimeOffRequest({ requestId: 'pc-leave', managerId: 'owner', proof: owner, status: 'CANCELLED' }, db.executor)).toBe(true);
  expect((await publishScheduleWithRevision(publish, db.executor)).revision).toBeTruthy();
});

it('blocks publishing an overnight shift that overlaps a published shift in the next week', async () => {
  const nextWeek = '2030-10-14';
  await q("INSERT INTO schedules(id,location_id,week_start,created_by) VALUES ('pc-next','loc-1',$1,'owner')", [nextWeek]);
  await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES ('pc-next-shift','pc-next','ana','2030-10-14','00:30','02:00')");
  await publishScheduleWithRevision({ locationId: 'loc-1', weekStart: nextWeek, managerId: 'owner' }, db.executor);
  await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES ('pc-overnight','pc-week','ana','2030-10-13','22:00','01:00')");
  const publish = { locationId: 'loc-1', weekStart: week, managerId: 'owner' };
  await expect(publishScheduleWithRevision(publish, db.executor)).rejects.toMatchObject({ code: 'SHIFT_OVERLAP' });
  await q("UPDATE shifts SET end_time='00:30' WHERE id='pc-overnight'");
  expect((await publishScheduleWithRevision(publish, db.executor)).revision).toBeTruthy();
});

it('rechecks leave after planning a publication and before saving it', async () => {
  const owner = await fixtureProof(db.executor, 'owner');
  await insertShift({ scheduleId: 'pc-week', date: '2030-10-08', startTime: '08:00', endTime: '12:00', actorEmployeeId: 'owner', employeeId: 'ana' }, db.executor);
  await q("INSERT INTO time_off_requests(id,employee_id,start_date,end_date) VALUES ('pc-race','ana','2030-10-08','2030-10-08')");
  const original = db.executor;
  let decided = false;
  const executor = {
    ...original,
    async transaction(...args: Parameters<typeof original.transaction>) {
      if (!decided && args[0].some(statement => statement.text.includes('INSERT INTO schedule_publication_revisions'))) {
        decided = true;
        expect(await reviewTimeOffRequest({ requestId: 'pc-race', managerId: 'owner', proof: owner, status: 'APPROVED' }, original)).toBe(true);
      }
      return original.transaction(...args);
    },
  };
  await expect(publishScheduleWithRevision({ locationId: 'loc-1', weekStart: week, managerId: 'owner' }, executor)).rejects.toMatchObject({ code: 'APPROVED_TIME_OFF' });
  expect(decided).toBe(true);
  expect(await count('schedule_publication_revisions')).toBe(0);
});

it('holds a published edit, shows it to the Owner only, then publishes it once with one notification set', async () => {
  const base = { scheduleId: 'pc-week', date: '2030-10-08', startTime: '09:00', endTime: '17:00', actorEmployeeId: 'owner' };
  const anaShift = await insertShift({ ...base, employeeId: 'ana' }, db.executor);
  const benShift = await insertShift({ ...base, employeeId: 'ben', date: '2030-10-09' }, db.executor);
  await publishScheduleWithRevision({ locationId: 'loc-1', weekStart: week, managerId: 'owner' }, db.executor);
  const notificationsAfterFirstPublish = await count('notifications');

  // Held edit: live row changes, history row written, no revision, no notification.
  await updateShift({ ...base, shiftId: anaShift, employeeId: 'ana', startTime: '10:00' }, db.executor);
  expect(await q("SELECT left(start_time::text,5) AS start FROM shifts WHERE id=$1", [anaShift])).toEqual([{ start: '10:00' }]);
  expect((await readNotificationWeekState([week], db.executor)).revisions).toHaveLength(1);
  expect(await count('notifications')).toBe(notificationsAfterFirstPublish);
  expect(await q("SELECT kind,shift_id,actor_employee_id,before_snapshot->>'startTime' AS before,after_snapshot->>'startTime' AS after,published_revision_id FROM schedule_pending_edits"))
    .toEqual([{ kind: 'UPDATE', shift_id: anaShift, actor_employee_id: 'owner', before: '09:00', after: '10:00', published_revision_id: null }]);

  // The Owner's read shows exactly what is waiting.
  const owner = await fixtureProof(db.executor, 'owner');
  const pending = await readSchedulePendingChanges(owner, { weekStart: week }, db.executor);
  expect(pending).toMatchObject({ state: 'ready', data: { hasPendingChanges: true, pendingCount: 1, canPublish: true, locations: [{ locationId: 'loc-1', pendingCount: 1 }],
    changes: [{ shiftId: anaShift, kind: 'CHANGED', employeeName: 'Ana Fictional', date: '2030-10-08', fields: ['TIME'], editCount: 1, lastEditedBy: { id: 'owner', name: 'Olga Fictional' },
      before: { startTime: '09:00' }, after: { startTime: '10:00' } }] } });

  // Employees still see what they were shown; exchange readers hide the held shift.
  const ana = await fixtureProof(db.executor, 'ana');
  const tz = 'America/New_York';
  expect((await readEmployeePublishedAssignments(ana, db.executor)).nextShift).toMatchObject({ shiftId: anaShift, startAt: shiftBoundaryInstants({ date: '2030-10-08', startTime: '09:00', endTime: '17:00' }, tz).startAt });
  expect(await getPublishedShift(anaShift, db.executor)).toBeNull();
  expect((await listEmployeePublishedShifts('ana', '2030-10-01', db.executor, true)).map(s => s.id)).toEqual([]);
  const benPublished = await getPublishedShift(benShift, db.executor);
  expect(benPublished?.id).toBe(benShift);
  expect((await listSwapTargets(benPublished!, 'ben', db.executor)).map(s => s.id)).toEqual([]);

  // Publish changes: one PUBLISH revision, Ana told once, Ben not, history marked.
  const published = await publishScheduleChanges({ weekStart: week, managerId: 'owner' }, db.executor);
  expect(published).toMatchObject({ published: true, revision: { revisionNumber: 2, sourceType: 'PUBLISH' } });
  const events = await q("SELECT employee_id,type FROM notifications WHERE purpose='EVENT' AND source_version=$1 ORDER BY employee_id", [published.revision!.id]);
  expect(events.map(e => e.employee_id)).toEqual(['ana']);
  expect(await q('SELECT published_revision_id FROM schedule_pending_edits')).toEqual([{ published_revision_id: published.revision!.id }]);
  expect((await readEmployeePublishedAssignments(ana, db.executor)).nextShift).toMatchObject({ startAt: shiftBoundaryInstants({ date: '2030-10-08', startTime: '10:00', endTime: '17:00' }, tz).startAt });
  expect((await readSchedulePendingChanges(owner, { weekStart: week }, db.executor))).toMatchObject({ state: 'ready', data: { hasPendingChanges: false, pendingCount: 0, changes: [] } });
  expect((await getPublishedShift(anaShift, db.executor))?.startTime).toBe('10:00');

  // Nothing left: a second Publish changes commits nothing.
  const revisions = await count('schedule_publication_revisions');
  expect(await publishScheduleChanges({ weekStart: week, managerId: 'owner' }, db.executor)).toEqual({ published: false });
  expect(await count('schedule_publication_revisions')).toBe(revisions);
});

it('history rows are append-only except the single publish mark, and a held delete keeps its snapshot', async () => {
  const shift = await insertShift({ scheduleId: 'pc-week', employeeId: 'ana', date: '2030-10-08', startTime: '09:00', endTime: '17:00', actorEmployeeId: 'owner' }, db.executor);
  await publishScheduleWithRevision({ locationId: 'loc-1', weekStart: week, managerId: 'owner' }, db.executor);
  expect(await deleteShift(shift, 'owner', db.executor)).toBe(true);
  expect(await q("SELECT kind,shift_id,before_snapshot->>'employeeId' AS who,after_snapshot FROM schedule_pending_edits")).toEqual([{ kind: 'DELETE', shift_id: shift, who: 'ana', after_snapshot: null }]);
  await expect(q("UPDATE schedule_pending_edits SET kind='UPDATE'")).rejects.toThrow('schedule_pending_edit_immutable');
  // Ana still sees the deleted shift until it is published.
  const ana = await fixtureProof(db.executor, 'ana');
  expect((await readEmployeePublishedAssignments(ana, db.executor)).nextShift).toMatchObject({ shiftId: shift });
  const published = await publishScheduleChanges({ weekStart: week, managerId: 'owner' }, db.executor);
  expect(published.published).toBe(true);
  expect((await readEmployeePublishedAssignments(ana, db.executor)).nextShift).toBeNull();
  await expect(q('UPDATE schedule_pending_edits SET published_revision_id=NULL,published_at=NULL')).rejects.toThrow('schedule_pending_edit_immutable');
});

// Jose, 2026-10-31: the employee can always report "I can't work" for the
// shift they were shown; the Owner's approval waits for Publish changes.
it('a report on a held shift is accepted, its approval waits for Publish changes, then completes', async () => {
  const base = { scheduleId: 'pc-week', date: '2030-10-08', startTime: '09:00', endTime: '17:00', actorEmployeeId: 'owner' };
  const anaShift = await insertShift({ ...base, employeeId: 'ana' }, db.executor);
  await publishScheduleWithRevision({ locationId: 'loc-1', weekStart: week, managerId: 'owner' }, db.executor);
  await updateShift({ ...base, shiftId: anaShift, employeeId: 'ana', startTime: '10:00' }, db.executor);
  const notificationsBefore = await count('notifications');

  // Ana's page opens the held shift with the published 09:00 start, bound to the live assignment.
  const ana = await fixtureProof(db.executor, 'ana'), owner = await fixtureProof(db.executor, 'owner');
  const shown = (await getCalloutShift(anaShift, db.executor))!;
  expect(shown).toMatchObject({ id: anaShift, employeeId: 'ana', held: true, date: '2030-10-08', startTime: '09:00', endTime: '17:00' });
  const reviewed = (await readShiftChangeTerms(ana, anaShift, undefined, db.executor))!;
  expect(reviewed.source.startTime).toBe('10:00');
  expect(matchesCalloutShift(shown, reviewed.source)).toBe(true);
  // Swaps and cover offers keep refusing the held shift.
  expect(await getPublishedShift(anaShift, db.executor)).toBeNull();
  const fields = { sourceShiftId: anaShift, sourceEpisodeId: reviewed.source.assignmentEpisodeId, sourceTermsFingerprint: reviewed.sourceTermsFingerprint };
  expect((await executeShiftChange(ana, { kind: 'OFFER_COVERAGE', operationId: randomUUID(), ...fields }, db.executor)).status).toBe('blocked');

  const submitted = await executeShiftChange(ana, { kind: 'SUBMIT_CALLOUT', operationId: randomUUID(), ...fields, reasonCode: 'ILLNESS' }, db.executor);
  expect(submitted.status).toBe('pending');
  const [callout] = await q("SELECT id,request_revision,status,source_terms->>'startTime' AS start FROM shift_callouts WHERE shift_id=$1", [anaShift]);
  expect(callout).toMatchObject({ status: 'PENDING', start: '10:00' });
  // Reviewers are told as for any report; Ben and the other employees hear nothing.
  const told = await q('SELECT DISTINCT employee_id FROM notifications ORDER BY employee_id OFFSET 0');
  expect(await count('notifications')).toBeGreaterThan(notificationsBefore);
  expect(told.map(row => row.employee_id).filter(id => id === 'ben')).toEqual([]);

  // Ana's own views show the published 09:00 start while held; the Owner's read keeps the live 10:00.
  const [mine] = await listEmployeeCallouts('ana', db.executor);
  expect(mine).toMatchObject({ id: callout.id, startTime: '09:00', endTime: '17:00' });
  expect(await getCallout(String(callout.id), db.executor, { employeeView: true })).toMatchObject({ startTime: '09:00' });
  expect(await getCallout(String(callout.id), db.executor)).toMatchObject({ startTime: '10:00' });
  const history = await readShiftChangeHistoryView(ana, String(callout.id), db.executor, terms => shownCalloutTerms(mine, terms));
  expect(history.map(event => event.source)).toEqual([expect.stringContaining('09:00 – 17:00')]);
  expect(history.map(event => event.source).join(' ')).not.toContain('10:00');
  const mobile = await readEmployeeExchange(ana, db.executor, String(callout.id));
  expect(mobile).toMatchObject({ state: 'ready', detail: { offered: { date: '2030-10-08', startTime: '09:00', endTime: '17:00' }, history: [{ offered: { startTime: '09:00' } }] } });
  const detail = mobile.state === 'ready' && mobile.kind === 'exchange' ? mobile.detail : null;
  expect(JSON.stringify([detail?.offered, detail?.history?.map(event => [event.offered, event.requested])])).not.toContain('10:00');

  const approve = () => ({ kind: 'APPROVE_CALLOUT' as const, operationId: randomUUID(), requestId: String(callout.id), expectedRevision: Number(callout.request_revision) });
  expect(await readShiftChangeAvailability(owner, approve(), db.executor)).toEqual({ allowed: false, notice: PUBLISH_CHANGES_FIRST, refusal: 'other' });
  expect(await executeShiftChange(owner, approve(), db.executor)).toEqual({ status: 'blocked', issues: [{ code: 'STALE_TERMS', message: PUBLISH_CHANGES_FIRST }] });

  expect((await publishScheduleChanges({ weekStart: week, managerId: 'owner' }, db.executor)).published).toBe(true);
  expect((await getCalloutShift(anaShift, db.executor))).toMatchObject({ held: false, startTime: '10:00' });
  // Published: live equals published, so Ana's report now shows 10:00 with nothing overlaid.
  const [after] = await listEmployeeCallouts('ana', db.executor);
  expect(after).toMatchObject({ startTime: '10:00' });
  expect(after.heldDisplay).toBeUndefined();
  expect(await readShiftChangeAvailability(owner, approve(), db.executor)).toEqual({
    allowed: false, notice: COVERAGE_SETUP_NOTICE, refusal: 'review',
  });
  expect(await saveShiftChangePolicy({
    proof: owner, scope: 'coverage', expectedRevision: 0,
    replacement: { mode: 'MANAGER_REVIEW', submissionAdvanceMinutes: 0, completionAdvanceMinutes: 0 },
  }, db.executor)).toEqual({ status: 'saved', revision: 1 });
  expect((await readShiftChangeAvailability(owner, approve(), db.executor)).allowed).toBe(true);
  expect((await executeShiftChange(owner, approve(), db.executor)).status).toBe('completed');
  expect(await q('SELECT status FROM shift_callouts WHERE id=$1', [callout.id])).toEqual([{ status: 'APPROVED' }]);
});

it('publishes the selected draft and held edits in one shared revision, leaving other drafts alone', async () => {
  const shift = { scheduleId: 'pc-week', date: '2030-10-08', startTime: '09:00', endTime: '12:00', actorEmployeeId: 'owner', employeeId: 'ana' };
  const original = await insertShift(shift, db.executor);
  await publishScheduleWithRevision({locationId:'loc-1', weekStart:week, managerId:'owner'}, db.executor);
  await updateShift({...shift, shiftId:original, startTime:'10:00'}, db.executor);
  await q("INSERT INTO locations(id,name,short_name,workspace_id,clocker_key) SELECT x.id,x.name,x.name,l.workspace_id,x.id FROM locations l CROSS JOIN (VALUES ('pc-a','A'),('pc-b','B')) x(id,name) WHERE l.id='loc-1'");
  await q("INSERT INTO employee_location_eligibility VALUES ('ben','pc-a')");
  await q("INSERT INTO schedules(id,location_id,week_start,created_by) VALUES ('pc-selected','pc-a',$1,'owner'),('pc-other','pc-b',$1,'owner')",[week]);
  const added = await insertShift({...shift, scheduleId:'pc-selected', employeeId:'ben'}, db.executor);
  const command = {weekStart:week, managerId:'owner', draftLocationIds:['pc-a']};
  const outcome = await publishScheduleChanges(command,db.executor);
  expect(outcome.published).toBe(true);
  const {revisions} = await readNotificationWeekState([week],db.executor);
  expect(revisions).toHaveLength(2);
  expect(revisions.at(-1)?.shifts).toEqual(expect.arrayContaining([
    expect.objectContaining({sourceShiftId:original,startTime:expect.stringMatching(/^10:00/)}),
    expect.objectContaining({sourceShiftId:added,locationId:'pc-a'})
  ]));
  expect(await q("SELECT status FROM schedules WHERE id='pc-other'")).toEqual([{status:'DRAFT'}]);
  expect((await publishScheduleChanges(command,db.executor)).published).toBe(false);
});
