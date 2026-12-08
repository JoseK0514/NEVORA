import {readRecordedNoShows} from '../../lib/timecards/recorded-no-shows.server';
import {readTimecardHistory} from '../../lib/timecards/history.server';
import {prepareTimecardActionRows} from '../../lib/action-center/canonical-source';
import {parseCurrentTimecards} from '../../lib/timecards/client';
import {readShiftAbsence, recordShiftAbsence} from '../../lib/timecards/shift-absence.server';
import type {AbsenceDecision} from '../../lib/timecards/shift-absence';
import {createTimeOffRequest, reviewTimeOffRequest} from '../../lib/data/requests';
import {applyWorkforceCommand} from '../../lib/workforce/settings.server';
import {publishScheduleWithRevision} from '../../lib/data/publication-revisions';
import {createPayrollExport} from '../../lib/payroll-export/service';
import {projectPaidPayrollExport} from '../../lib/payroll-export/paid-time';
import {stableExportJson} from '../../lib/payroll-export/json';
import {readFile} from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from '@rstest/core';
import { Temporal } from '@js-temporal/polyfill';
import { Client } from 'pg';
import { createPunchFixture } from './clocker-punch-fixture';
import { createDisposableFoundationDatabase } from './local-postgres';
import { readTimecards, readTimecardsWithInternalCapture, mutateTimecard, timecardReadSql } from '../../lib/timecards/service';
import { batchExclusion, reviewTimecards, runReviewedBatch } from '../../lib/timecards/reviewed-batch';
import { submitTimeCorrection, reviewTimeCorrection } from '../../lib/time-corrections/service';
import type { SessionMutationProof } from '../../lib/shift-changes/types';

const proof = (id: string, role: 'OWNER'|'MANAGER'|'EMPLOYEE'|'LEAD', hash: string): SessionMutationProof => ({
  sessionTokenHash: hash.repeat(64), employee: { id, role, firstName: 'QA', lastName: 'Fictional', primaryLocationId: 'loc-1' },
});
const owner = proof('c34-owner','OWNER','a'), employee = proof('c34-a','EMPLOYEE','d');
let f: Awaited<ReturnType<typeof createPunchFixture>>;
const period = { startDate:'2026-09-21',endDate:'2026-09-27' };
beforeEach(async () => {
  f = await createPunchFixture({companyAccess:true});
  await f.q("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('d',64),'c34-a',now()+interval '1 day')");
  await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
    VALUES('D3-T','c34-a','loc-1',$1,'2026-09-22T12:00:00Z','2026-09-22T20:00:00Z','CLOCKED_OUT',1)`, [f.devices[0].device.id]);
});
afterEach(async () => { await f?.db.dispose(); });
async function card(selectedPeriod = period) {
  const result = await readTimecards(owner,selectedPeriod,f.db.executor);
  if (result.state !== 'ready') throw new Error('Expected ready timecards');
  const item = result.cards.find(c => c.source.employeeId === 'c34-a');
  if (!item) throw new Error('Expected employee card');
  return item;
}
async function act(action:'APPROVE'|'FINALIZE'|'REOPEN', overrides:Record<string,unknown> = {}) {
  const targetPeriod = {startDate:String(overrides.startDate??period.startDate),endDate:String(overrides.endDate??period.endDate)};
  const targetId = String(overrides.employeeId??'c34-a');
  const result = await readTimecards(owner,targetPeriod,f.db.executor);
  if(result.state!=='ready')throw new Error('Expected target period read');
  const current = result.cards.find(c=>c.source.employeeId===targetId);
  if(!current)throw new Error('Expected target employee card');
  return mutateTimecard(owner,{ operationId:randomUUID(),employeeId:'c34-a',...period,
    expectedRevision:current.revision,expectedSourceHash:current.sourceHash,action,
    ...(action==='REOPEN'?{note:'Recorded correction requires a new period revision.'}:{}),...overrides },f.db.executor);
}
async function publishMissingShift() {
  await f.q("DELETE FROM time_entries WHERE id='D3-T'");
  await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by)
    VALUES('BL20-PUB','2026-09-21',1,'PUBLISH','c34-owner')`);
  await f.q(`INSERT INTO schedule_publication_revision_shifts
    (id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time,is_callout_approved)
    VALUES('BL20-ASSIGNMENT','BL20-PUB','BL20-SHIFT','BL20-SCHEDULE','loc-1','c34-a','2026-09-22','08:00','16:00',false)`);
}

const absenceSelection = {employeeId:'c34-a', assignmentId:'BL20-ASSIGNMENT',locationId:'loc-1',...period};
const missed = {action:'RECORD',notice:'NONE',noticeAt:null,reason:'Owner confirmed the shift was missed.'} as const;
const absenceCommand = (item: Awaited<ReturnType<typeof card>>, decision: AbsenceDecision, operationId = randomUUID()) =>
  ({...absenceSelection,operationId,expectedRevision:item.revision,expectedSourceHash:item.sourceHash,decision});

it('shows only the current recorded no-show, keeps notes private, and identifies a later punch', async () => {
  const history = () => readRecordedNoShows(owner, 'c34-a', undefined, f.db.executor);
  await publishMissingShift();
  expect(await history()).toMatchObject({state: 'ready', data: {records: []}});
  expect(await readRecordedNoShows(employee, 'c34-a', undefined, f.db.executor)).toEqual({state:'unavailable', reason:'access_denied'});
  expect(await readRecordedNoShows(owner, 'c34-owner', undefined, f.db.executor)).toEqual({state:'unavailable', reason:'access_denied'});
  const recorded = await recordShiftAbsence(owner, absenceCommand(await card(), missed), f.db.executor);
  expect(recorded.status).toBe('saved');
  const first = await history();
  expect(first).toMatchObject({state:'ready', data:{records:[{date:'2026-09-22', punchNeedsReview:false}], next:null}});
  expect(JSON.stringify(first)).not.toContain(missed.reason);
  const removed = await recordShiftAbsence(owner, absenceCommand(await card(), {action:'UNDO'}), f.db.executor);
  expect(removed.status).toBe('saved');
  expect(await history()).toMatchObject({state:'ready', data:{records:[]}});
  expect((await recordShiftAbsence(owner, absenceCommand(await card(), {...missed, notice:'UNKNOWN'}), f.db.executor)).status).toBe('saved');
  expect(await history()).toMatchObject({state:'ready', data:{records:[]}});
  expect((await recordShiftAbsence(owner, absenceCommand(await card(), missed), f.db.executor)).status).toBe('saved');
  await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
    VALUES('D3-LATE','c34-a','loc-1',$1,'2026-09-22T12:00:00Z','2026-09-22T14:00:00Z','CLOCKED_OUT',1)`, [f.devices[0].device.id]);
  expect(await history()).toMatchObject({state:'ready', data:{records:[{date:'2026-09-22', punchNeedsReview:true}]}});
});

it('pages through recorded no-shows without dropping or repeating a same-day record', async () => {
  await f.q(`INSERT INTO shift_absence_events(operation_id,command_hash,workspace_id,employee_id,assignment_id,shift_key,location_id,
      shift_date,starts_at,ends_at,action,notice,reason,actor_id)
    SELECT gen_random_uuid(),'synthetic',workspace.id,'c34-a','synthetic-'||n,'key-'||n,'loc-1','2026-09-22',
      '2026-09-22T12:00:00Z','2026-09-22T20:00:00Z','RECORD','NONE','Fictional note','c34-owner'
    FROM workspaces workspace CROSS JOIN generate_series(1,21) n WHERE workspace.singleton`);
  const first = await readRecordedNoShows(owner, 'c34-a', undefined, f.db.executor);
  if(first.state!=='ready' || !first.data?.next) throw Error('Expected more recorded no-shows');
  expect(first.data.records).toHaveLength(20);
  const second = await readRecordedNoShows(owner, 'c34-a', first.data.next, f.db.executor);
  if(second.state!=='ready' || !second.data) throw Error('Expected older no-shows');
  expect(second.data.records).toHaveLength(1);
  expect(second.data).toMatchObject({next:null,hasNewer:true});
  expect(new Set([...first.data.records,...second.data.records].map(record=>record.sequence)).size).toBe(21);
});

it('keeps time clock setup guidance off an empty week once the solo Owner has recorded time', async () => {
  await f.db.dispose();
  const db=await createDisposableFoundationDatabase({mode:'current-runtime'});
  const q=(text:string)=>db.executor.query({text,values:[]});
  try {
    await q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id)
      VALUES('c34-owner','Solo','Owner','555','OWNER','loc-1');
      INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('a',64),'c34-owner',now()+interval '1 day');
      INSERT INTO clocker_devices(id,location_id,name,active) VALUES('FIRST-RUN-TABLET','loc-1','Fictional tablet',false)`);
    const read=async()=>{
      const next=await readTimecards(owner,period,db.executor);
      expect(next.state).toBe('ready');
      if(next.state!=='ready')throw new Error('Expected ready fixture');
      return parseCurrentTimecards(next,period);
    };
    const newCompany=await read();
    expect(newCompany.timeClockSetupNeeded).toBe(true);
    expect(newCompany.cards.map(item=>item.card.employeeId)).toEqual(['c34-owner']);
    await q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
      VALUES('FIRST-RUN-OLD-PUNCH','c34-owner','loc-1','FIRST-RUN-TABLET','2026-09-10T12:00:00Z','2026-09-10T20:00:00Z','CLOCKED_OUT',1)`);
    const established=await read();
    expect(established.cards[0].card.entries).toHaveLength(0);
    expect(established.timeClockSetupNeeded).toBeUndefined();
  } finally { await db.dispose(); }
});

it('records an Owner-confirmed missed shift, keeps worked time at zero, and reopens review on Undo', async () => {
  await publishMissingShift();
  const blocked = await card();
  expect((await act('APPROVE')).status).toBe('blocked');

  expect(await readShiftAbsence(owner,absenceSelection,f.db.executor)).toMatchObject({
    startAt:'2026-09-22T12:00:00Z',endAt:'2026-09-22T20:00:00Z',notice:null,reason:null,
  });
  expect(await readShiftAbsence(employee,absenceSelection,f.db.executor)).toBeNull();
  const command = absenceCommand(blocked,missed);
  expect(await recordShiftAbsence(employee,command,f.db.executor)).toEqual({status:'unavailable'});
  const result = {status:'saved',operationId:command.operationId};
  expect(await recordShiftAbsence(owner,command,f.db.executor)).toEqual(result);
  expect(await recordShiftAbsence(owner,command,f.db.executor)).toEqual(result);
  expect(await recordShiftAbsence(owner,{...command,decision:{...missed,reason:'Changed note'}},f.db.executor)).toEqual({status:'conflict'});

  const cleared = await card();
  expect(cleared.card.issues).not.toContain('missing_shift_disposition');
  expect(cleared.card.recordedNanoseconds).toBe('0');
  expect(cleared.card.entries).toEqual([]);
  expect(cleared.card.shiftOutcomes).toMatchObject([{status:'DID_NOT_WORK',assignmentId:'BL20-ASSIGNMENT'}]);
  // The previous Preview reads the frozen source using the original status enum.
  expect(cleared.source.shiftOutcomes).toBeUndefined();
  expect(cleared.source).toMatchObject({resolvedShiftOutcomes:[{status:'DID_NOT_WORK',assignmentId:'BL20-ASSIGNMENT'}]});
  const own = await readTimecards(employee,period,f.db.executor);
  expect(own).toMatchObject({state:'ready',cards:[{card:{employeeId:'c34-a',entries:[],shiftOutcomes:[{status:'DID_NOT_WORK'}]}}]});
  expect(JSON.stringify(own)).not.toContain(missed.reason);
  expect((await act('APPROVE')).status).toBe('approved');
  const approved = await card();
  expect(await recordShiftAbsence(owner,absenceCommand(approved,{action:'UNDO'}),f.db.executor)).toMatchObject({status:'saved'});
  expect((await card()).card.issues).toContain('missing_shift_disposition');
  expect((await act('FINALIZE')).status).toBe('blocked');
  const events = await f.q("SELECT action FROM shift_absence_events WHERE employee_id='c34-a' ORDER BY sequence");
  expect(events.map(event=>event.action)).toEqual(['RECORD','UNDO']);
  await expect(f.q("UPDATE shift_absence_events SET reason='rewrite history'")).rejects.toThrow('workforce_history_immutable');
});

it('returns a recorded absence to review when a punch arrives, preserving the actual time', async () => {
  await publishMissingShift();
  const command = absenceCommand(await card(),{...missed,notice:'UNKNOWN'});
  expect(await recordShiftAbsence(owner,command,f.db.executor)).toMatchObject({status:'saved'});
  expect((await act('APPROVE')).status).toBe('approved');
  const earlier = await card();
  await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
    VALUES('late-punch','c34-a','loc-1',$1,'2026-09-22T12:00:00Z','2026-09-22T15:00:00Z','CLOCKED_OUT',1)`,[f.devices[0].device.id]);
  const current = await card();
  expect(current.sourceHash).not.toBe(earlier.sourceHash);
  expect(current.card.shiftOutcomes).toMatchObject([{status:'UNRESOLVED',attendance:{conflict:'WORKED'}}]);
  expect(current.card.recordedNanoseconds).toBe(String(3 * 3600e9));
  expect((await act('FINALIZE')).status).toBe('blocked');
  expect(await recordShiftAbsence(owner,absenceCommand(current,{action:'UNDO'}),f.db.executor)).toMatchObject({status:'saved'});
  expect((await card()).card.recordedNanoseconds).toBe(String(3 * 3600e9));
  expect((await act('APPROVE')).status).toBe('approved');
  expect((await act('FINALIZE')).status).toBe('finalized');
});

it('records only the missed afternoon assignment when the employee already worked that morning', async () => {
  await f.q(`UPDATE time_entries SET clock_out_at='2026-09-22T16:00:00Z' WHERE id='D3-T';
    INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by)
      VALUES('DOUBLE-PUB','2026-09-21',1,'PUBLISH','c34-owner');
    INSERT INTO schedule_publication_revision_shifts
      (id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time)
    VALUES
      ('DOUBLE-AM','DOUBLE-PUB','DOUBLE-MORNING-SHIFT','DOUBLE-SCHEDULE','loc-1','c34-a','2026-09-22','08:00','12:00'),
      ('DOUBLE-PM','DOUBLE-PUB','DOUBLE-AFTERNOON-SHIFT','DOUBLE-SCHEDULE','loc-1','c34-a','2026-09-22','13:00','17:00')`);
  const punchRows = () => f.q("SELECT to_jsonb(t) AS punch FROM time_entries t WHERE employee_id='c34-a' ORDER BY id");
  const originalPunches = await punchRows();
  const before = await card();
  expect(before.card.shiftOutcomes).toEqual([
    {assignmentId:'DOUBLE-PM',locationId:'loc-1',date:'2026-09-22',status:'UNRESOLVED',
      scheduled:{startAt:'2026-09-22T17:00:00Z',endAt:'2026-09-22T21:00:00Z',timeZone:'America/Puerto_Rico'}},
  ]);
  const morning = {...absenceCommand(before,missed),assignmentId:'DOUBLE-AM'};
  expect(await recordShiftAbsence(owner,morning,f.db.executor)).toEqual({status:'conflict'});
  const afternoon = {...absenceCommand(before,missed),assignmentId:'DOUBLE-PM'};
  expect(await readShiftAbsence(owner,{...absenceSelection,assignmentId:afternoon.assignmentId},f.db.executor)).toMatchObject({
    startAt:'2026-09-22T17:00:00Z',endAt:'2026-09-22T21:00:00Z',
  });
  expect(await recordShiftAbsence(owner,afternoon,f.db.executor)).toMatchObject({status:'saved'});
  const after = await card();
  expect(after.card.shiftOutcomes).toMatchObject([{assignmentId:'DOUBLE-PM',status:'DID_NOT_WORK'}]);
  expect(after.card.entries).toEqual(before.card.entries);
  expect(after.card.recordedNanoseconds).toBe(String(4 * 3600e9));
  expect(await punchRows()).toEqual(originalPunches);
  expect(await f.q("SELECT assignment_id FROM shift_absence_events ORDER BY sequence")).toEqual([{assignment_id:'DOUBLE-PM'}]);
  expect((await act('APPROVE')).status).toBe('approved');
});

it('uses one missed overnight assignment across two weeks and preserves punches on either side', async () => {
  const nextWeek = {startDate:'2026-09-28',endDate:'2026-10-04'};
  await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by)
    VALUES('OVERNIGHT-PUB','2026-09-21',1,'PUBLISH','c34-owner');
    INSERT INTO schedule_publication_revision_shifts
      (id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time)
    VALUES('OVERNIGHT-ASSIGNMENT','OVERNIGHT-PUB','OVERNIGHT-SHIFT','OVERNIGHT-SCHEDULE',
      'loc-1','c34-a','2026-09-27','22:00','06:00')`);
  // Sunday 18:00–22:00 and Monday 06:00–10:00 in Puerto Rico. Neither
  // adjacent punch overlaps Sunday 22:00–Monday 06:00.
  await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
    VALUES
      ('before-overnight','c34-a','loc-1',$1,'2026-09-27T22:00:00Z','2026-09-28T02:00:00Z','CLOCKED_OUT',1),
      ('after-overnight','c34-a','loc-1',$1,'2026-09-28T10:00:00Z','2026-09-28T14:00:00Z','CLOCKED_OUT',1)`,[f.devices[0].device.id]);
  const punchRows = () => f.q("SELECT to_jsonb(t) AS punch FROM time_entries t WHERE employee_id='c34-a' ORDER BY id");
  const originalPunches = await punchRows();
  const earlier = await card();
  const later = await card(nextWeek);
  const selected = {assignmentId:'OVERNIGHT-ASSIGNMENT',date:'2026-09-27',status:'UNRESOLVED'};
  for (const before of [earlier,later]) expect(before.card.shiftOutcomes).toMatchObject([selected]);
  const command = {...absenceCommand(later,missed),...nextWeek,assignmentId:'OVERNIGHT-ASSIGNMENT'};
  expect(await readShiftAbsence(owner,{...absenceSelection,...nextWeek,assignmentId:command.assignmentId},f.db.executor)).toMatchObject({
    startAt:'2026-09-28T02:00:00Z',endAt:'2026-09-28T10:00:00Z',
  });
  expect(await recordShiftAbsence(owner,command,f.db.executor)).toMatchObject({status:'saved'});
  expect(await recordShiftAbsence(owner,command,f.db.executor)).toMatchObject({status:'saved'});
  const after = [await card(), await card(nextWeek)];
  for (const [index,before] of [earlier,later].entries()) {
    expect(after[index].card.shiftOutcomes).toMatchObject([{...selected,status:'DID_NOT_WORK',
      attendance:{operationId:command.operationId}}]);
    expect(after[index].card.entries).toEqual(before.card.entries);
    expect(after[index].card.recordedNanoseconds).toBe(before.card.recordedNanoseconds);
    expect(after[index].card.issues).not.toContain('missing_shift_disposition');
  }
  expect(await punchRows()).toEqual(originalPunches);
  expect(await f.q("SELECT assignment_id FROM shift_absence_events ORDER BY sequence")).toEqual([{assignment_id:'OVERNIGHT-ASSIGNMENT'}]);
  const undo = {...absenceCommand(after[0],{action:'UNDO'}),assignmentId:'OVERNIGHT-ASSIGNMENT'};
  expect(await recordShiftAbsence(owner,undo,f.db.executor)).toMatchObject({status:'saved'});
  for (const reopened of [await card(),await card(nextWeek)]) {
    expect(reopened.card.shiftOutcomes).toMatchObject([selected]);
    expect(reopened.card.issues).toContain('missing_shift_disposition');
  }
  expect(await punchRows()).toEqual(originalPunches);
});

it('links an approved sick request without debiting its leave balance again', async () => {
  await publishMissingShift();
  const policy = await applyWorkforceCommand(owner,{kind:'PTO_POLICY',code:'SICK',label:'Sick leave',enabled:true,
    fullDayMinutes:480,earnedMinutesPer100Hours:0,carryoverCapMinutes:0,operationId:randomUUID(),expectedRevision:0},f.db.executor);
  if (policy.state!=='saved' || !policy.receipt.policyId) throw Error('Missing test leave policy');
  expect(await applyWorkforceCommand(owner,{kind:'PTO_POST',operationId:randomUUID(),employeeId:'c34-a',
    policyCode:'SICK',expectedPolicyRevision:1,effectiveDate:'2026-09-01',
    entryKind:'ADJUSTMENT',quantity:960,sourceReference:null,note:'Fictional opening balance'},f.db.executor)).toMatchObject({state:'saved'});
  const leaveId = randomUUID();
  await createTimeOffRequest({requestId:leaveId,employeeId:'c34-a',proof:employee,startDate:'2026-09-22',
    endDate:'2026-09-22',ptoPolicyId:policy.receipt.policyId},f.db.executor);
  expect(await recordShiftAbsence(owner,absenceCommand(await card(),missed),f.db.executor)).toMatchObject({status:'saved'});
  const review = (status:'APPROVED'|'CANCELLED') => reviewTimeOffRequest({
    requestId:leaveId,managerId:owner.employee.id,proof:owner,status,
  },f.db.executor);
  expect(await review('APPROVED')).toBe(true);
  expect(await readShiftAbsence(owner,absenceSelection,f.db.executor)).toMatchObject({leave:[{id:leaveId,kind:'SICK'}]});
  const command = absenceCommand(await card(),{action:'CONVERT',leaveId});
  expect(await recordShiftAbsence(owner,command,f.db.executor)).toMatchObject({status:'saved'});
  expect(await recordShiftAbsence(owner,command,f.db.executor)).toMatchObject({status:'saved'});
  expect((await card()).card.shiftOutcomes).toMatchObject([{status:'APPROVED_LEAVE',attendance:{leaveType:'SICK'}}]);
  expect(await f.q("SELECT minutes FROM pto_ledger WHERE request_id=$1 AND kind='USAGE'",[leaveId])).toEqual([{minutes:-480}]);
  expect(await review('CANCELLED')).toBe(true);
  expect((await card()).card.shiftOutcomes).toMatchObject([{status:'UNRESOLVED',attendance:{conflict:'LEAVE_CHANGED'}}]);
});

async function publishCalloutRelease() {
  await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,source_id,created_by)
    VALUES('BL20-RELEASE','2026-09-21',2,'CALLOUT','BL20-CALLOUT','c34-owner');
    INSERT INTO schedule_publication_revision_shifts
    (id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time,is_callout_approved)
    SELECT 'BL20-RELEASED-ASSIGNMENT','BL20-RELEASE',source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time,true
    FROM schedule_publication_revision_shifts WHERE id='BL20-ASSIGNMENT'`);
}

async function seedApprovalForCurrentSource() {
  await f.q(`INSERT INTO timecard_revisions(operation_id,workspace_id,employee_id,start_date,end_date,revision,
    action,actor_employee_id,source_hash,snapshot,command_hash)
    SELECT $1,w.id,'c34-a',$2,$3,1,'APPROVE','c34-owner',md5(v.source::text),v.source,repeat('0',64)
    FROM workspaces w CROSS JOIN LATERAL (SELECT nevora_timecard_source(w.id,'c34-a',$2,$3) AS source) v
    WHERE w.singleton`,[randomUUID(),period.startDate,period.endDate]);
}

it('can first approve and finalize a punch at the historical period boundary after a company zone change', async () => {
  await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
    VALUES('edge','c34-a','loc-1',$1,'2026-09-21T04:00Z','2026-09-21T05:00Z','CLOCKED_OUT',1)`, [f.devices[0].device.id]);
  const reviewed = await card();
  expect(reviewed.card.timeZone).toBe('America/Puerto_Rico');
  expect(reviewed.card.entries.map(entry=>entry.id)).toContain('edge');
  await f.q("UPDATE workspaces SET time_zone='America/Los_Angeles'");
  const after = await card();
  expect(after.card.entries).toEqual(reviewed.card.entries);
  expect(after.sourceHash).toBe(reviewed.sourceHash);
  expect(after.card.recordedNanoseconds).toBe(String(9 * 3600e9));
  expect((await act('APPROVE')).status).toBe('approved');
  expect((await act('FINALIZE')).status).toBe('finalized');
});

it.each([
  ['America/Puerto_Rico','America/Los_Angeles'],
  ['America/Los_Angeles','America/Puerto_Rico'],
])('counts a punch spanning adjacent periods exactly once after moving from %s to %s', async (from,to) => {
  // Use the real workspace trigger for both moves. Initialize an empty calendar,
  // then record a real punch so the second zone is effective from this instant.
  await f.q("DELETE FROM time_entries WHERE id='D3-T'");
  await f.q("UPDATE workspaces SET time_zone=$1",[from]);
  await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status)
    VALUES('anchor','c34-a','loc-1',$1,clock_timestamp()-interval '1 week',clock_timestamp()-interval '6 days','CLOCKED_OUT')`, [f.devices[0].device.id]);
  await f.q("UPDATE workspaces SET time_zone=$1",[to]);
  const today=Temporal.Now.plainDateISO('UTC');
  const start=today.subtract({days:2}), split=today.add({days:2});
  const boundary=split.toZonedDateTime(to).toInstant();
  await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status)
    VALUES('seam','c34-a','loc-1',$1,$2,$3,'CLOCKED_OUT')`,
    [f.devices[0].device.id,boundary.subtract({hours:1}).toString(),boundary.add({hours:1}).toString()]);
  const results = await Promise.all([
    readTimecards(owner,{startDate:start.toString(),endDate:split.subtract({days:1}).toString()},f.db.executor),
    readTimecards(owner,{startDate:split.toString(),endDate:split.toString()},f.db.executor),
  ]);
  const [first,second] = results.map(result => {
    if(result.state!=='ready')throw Error('Timecard read failed');
    return result.cards.find(item=>item.card.employeeId==='c34-a')!.card;
  });
  expect(first.timeZone).toBe(from);
  expect(first.periodEndTimeZone).toBe(to);
  expect(first.periodBoundaries).toHaveLength(5);
  expect(first.endAt).toBe(boundary.toString());
  expect(second.startAt).toBe(first.endAt);
  expect(first.recordedNanoseconds).toBe('3600000000000');
  expect(second.recordedNanoseconds).toBe('3600000000000');
  const [application] = await f.q<{zone:string|null}>(`SELECT workspace_zone_for_interval(w.id,$1,$2) AS zone FROM workspaces w`,[first.startAt,first.endAt]);
  expect(application.zone).toBeNull();
});

it('reviews a shift that ended after an eastward move on the same business date', async () => {
  await f.q("DELETE FROM time_entries WHERE id='D3-T'");
  await f.q("UPDATE workspaces SET time_zone='America/Los_Angeles'");
  await f.q(`INSERT INTO schedules(id,location_id,week_start,status,created_by)
    VALUES('shift-zone','loc-1',date_trunc('week',clock_timestamp() AT TIME ZONE 'America/Puerto_Rico')::date,'PUBLISHED','c34-owner')`);
  await f.q("UPDATE workspaces SET time_zone='America/Puerto_Rico'");
  // The intentionally short fixture shift starts and ends just after the real
  // change instant. Using the opening day's LA zone would leave it in the future.
  const [shift] = await f.q<{day:string}>(`WITH fixture_span AS MATERIALIZED (
      SELECT clock_timestamp() AT TIME ZONE 'America/Puerto_Rico' AS local_end,
        (effective_at+interval '1 microsecond') AT TIME ZONE 'America/Puerto_Rico' AS local_start
        FROM workspace_time_zone_history WHERE effective_at>'-infinity' ORDER BY effective_at DESC LIMIT 1
    ) INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time,legacy_is_published)
      SELECT 'transition-day-shift','shift-zone','c34-a',local_start::date,local_start::time,local_end::time,true FROM fixture_span
      RETURNING date::text AS day`);
  const result=await readTimecards(owner,{startDate:shift.day,endDate:shift.day},f.db.executor);
  if(result.state!=='ready')throw Error('Timecard read failed');
  expect(result.cards.find(item=>item.card.employeeId==='c34-a')?.card.shiftOutcomes)
    .toContainEqual(expect.objectContaining({assignmentId:'legacy:transition-day-shift',status:'UNRESOLVED'}));
});

// Fixed history is installed through the normal workspace trigger, with only its
// clock expression pinned in this disposable database. History guards stay active.
it.each([
  ['same date','2026-09-29T18:00:00Z'],
  ['midweek midnight','2026-09-29T04:30:00Z'],
  ['Sunday to Monday','2026-09-28T04:30:00Z'],
])('keeps punches and the missing assignment at the actual %s transition',async(_label,at)=>{
  await f.q("DELETE FROM time_entries WHERE id='D3-T'");
  await f.q("UPDATE workspaces SET time_zone='America/Los_Angeles'");
  const transition=Temporal.Instant.from(at);
  const previousDay=transition.subtract({nanoseconds:1}).toZonedDateTimeISO('America/Los_Angeles').toPlainDate().toString();
  const nextDay=transition.toZonedDateTimeISO('America/Puerto_Rico').toPlainDate().toString();
  await f.q(`INSERT INTO schedules(id,location_id,week_start,status,created_by)
    VALUES('det-zone','loc-1',date_trunc('week',$1::date)::date,'PUBLISHED','c34-owner')`,[nextDay]);
  const [definition]=await f.q<{sql:string}>("SELECT pg_get_functiondef('record_workspace_time_zone_change()'::regprocedure) AS sql");
  await f.q(definition.sql.replaceAll('clock_timestamp()',`TIMESTAMPTZ '${at}'`));
  await f.q("UPDATE workspaces SET time_zone='America/Puerto_Rico'");
  await f.q(definition.sql);
  await f.q(`INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time,legacy_is_published)
    VALUES('det-transition-shift','det-zone','c34-a',$1,($2::timestamptz+interval '1 minute') AT TIME ZONE 'America/Puerto_Rico',($2::timestamptz+interval '15 minutes') AT TIME ZONE 'America/Puerto_Rico',true)`,[nextDay,at]);
  for(const [id,start,end] of [['before',-30,-15],['after',30,45]] as const)await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status)
    VALUES($1,'c34-a','loc-1',$2,$3::timestamptz+($4::text||' minutes')::interval,$3::timestamptz+($5::text||' minutes')::interval,'CLOCKED_OUT')`,[id,f.devices[0].device.id,at,start,end]);
  await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status) VALUES('seam-micro','c34-b','loc-1',$1,$2::timestamptz-interval '1 microsecond',$2::timestamptz+interval '1 microsecond','CLOCKED_OUT')`,[f.devices[0].device.id,at]);
  await f.q(`INSERT INTO break_entries(id,time_entry_id,break_start_at,break_end_at) VALUES('seam-break','seam-micro',$1::timestamptz-interval '1 microsecond',$1::timestamptz+interval '1 microsecond')`,[at]);
  const days=[...new Set([previousDay,nextDay])],cards=[];
  for(const day of days){const result=await readTimecards(owner,{startDate:day,endDate:day},f.db.executor);if(result.state!=='ready')throw Error('Expected ready transition cards');const seam=result.cards.find(item=>item.card.employeeId==='c34-b')!;expect(seam.card.recordedNanoseconds).toBe(previousDay===nextDay?'2000':'1000');expect(seam.card.breakNanoseconds).toBe(previousDay===nextDay?'2000':'1000');const card=result.cards.find(item=>item.card.employeeId==='c34-a');expect(card).toBeDefined();cards.push(card!);}
  const next=cards.at(-1)!;
  expect(next.card.shiftOutcomes).toContainEqual(expect.objectContaining({assignmentId:'legacy:det-transition-shift',status:'UNRESOLVED'}));
  expect(cards.flatMap(c=>c.card.shiftOutcomes??[]).filter(s=>s.assignmentId==='legacy:det-transition-shift')).toHaveLength(1);
  expect(cards.reduce((sum,c)=>sum+BigInt(c.card.recordedNanoseconds),BigInt(0))).toBe(BigInt('1800000000000'));
  if(previousDay!==nextDay){expect(cards[0].card.endAt).toBe(transition.toString());expect(next.card.startAt).toBe(transition.toString());for(const c of cards)expect(c.card.recordedNanoseconds).toBe('900000000000');}
  expect((await act('APPROVE',{startDate:nextDay,endDate:nextDay}))).toEqual({status:'blocked',reason:'missing_shift_disposition'});
  const pending=await submitTimeCorrection(employee,{operationId:randomUUID(),kind:'MISSING_ENTRY',locationId:'loc-1',proposedStartAt:transition.add({minutes:1}).toString(),proposedEndAt:transition.add({minutes:15}).toString(),reason:'Fictional missed shift verified at calendar transition.'},f.db.executor);
  if(pending.status!=='pending')throw Error('Expected missing-time correction');
  expect((await reviewTimeCorrection(owner,{operationId:randomUUID(),requestId:pending.requestId,expectedRevision:1,decision:'APPROVE'},f.db.executor)).status).toBe('approved');
  expect((await act('APPROVE',{startDate:nextDay,endDate:nextDay})).status).toBe('approved');
  expect((await act('FINALIZE',{startDate:nextDay,endDate:nextDay})).status).toBe('finalized');
  const finalized=await readTimecards(owner,{startDate:nextDay,endDate:nextDay},f.db.executor);if(finalized.state!=='ready')throw Error('Expected finalized card');
  const item=finalized.cards.find(c=>c.card.employeeId==='c34-a')!;
  const command={operationId:randomUUID(),startDate:nextDay,endDate:nextDay,profileId:null,profileRevision:0,cards:[{employeeId:'c34-a',revision:item.revision,sourceHash:item.sourceHash,finalizationOperationId:item.history[0].operationId}]};
  const exported=await createPayrollExport(owner,command,f.db.executor);
  expect(exported.model.rows[0].periodBoundaries).toEqual(item.card.periodBoundaries);
  const paid=projectPaidPayrollExport(exported.model,{version:1,breakTreatments:[]});
  expect(paid.rows[0].days?.map(day=>day.businessDate)).toEqual([nextDay]);
  expect(paid.rows[0].recordedNanoseconds).toBe(item.card.recordedNanoseconds);
  const frozen=stableExportJson(exported.model);
  await f.q("UPDATE workspaces SET time_zone='America/Chicago'");
  expect(stableExportJson((await createPayrollExport(owner,command,f.db.executor)).model)).toBe(frozen);
  const after=await readTimecards(owner,{startDate:nextDay,endDate:nextDay},f.db.executor);if(after.state!=='ready')throw Error('Expected frozen card');
  expect(after.cards.find(c=>c.card.employeeId==='c34-a')?.sourceHash).toBe(item.sourceHash);

});

it('keeps natural midnight and westward repeated dates on ordinary boundaries',async()=>{
  await f.q("DELETE FROM time_entries WHERE id='D3-T'");
  await f.q("UPDATE workspaces SET time_zone='UTC'");
  await f.q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('natural-zone','loc-1','2026-09-28','PUBLISHED','c34-owner')");
  const [definition]=await f.q<{sql:string}>("SELECT pg_get_functiondef('record_workspace_time_zone_change()'::regprocedure) AS sql");
  await f.q(definition.sql.replaceAll('clock_timestamp()',"TIMESTAMPTZ '2026-09-28T00:00:00Z'"));
  await f.q("UPDATE workspaces SET time_zone='Africa/Abidjan'");
  const [natural]=await f.q<{b:unknown}>("SELECT workspace_timecard_day_boundary('workspace-fuel','2026-09-28') b");
  expect(natural.b).toEqual({date:'2026-09-28',timeZone:'Africa/Abidjan',at:'2026-09-28 00:00:00+00'});
  await f.q(definition.sql.replaceAll('clock_timestamp()',"TIMESTAMPTZ '2026-09-28T04:30:00Z'"));
  await f.q("UPDATE workspaces SET time_zone='America/Los_Angeles'");
  const [west]=await f.q<{b:{transition?:unknown}}>("SELECT workspace_timecard_day_boundary('workspace-fuel','2026-09-28') b");
  expect(west.b.transition).toBeUndefined();
  await f.q(definition.sql);
});

it('refuses an open period before it could pin a conflicting future midnight',async()=>{
  await f.q("DELETE FROM time_entries WHERE id='D3-T'");
  await f.q("UPDATE workspaces SET time_zone='America/Los_Angeles'");
  const today=Temporal.Now.plainDateISO('America/Los_Angeles').toString();
  expect(await act('APPROVE',{startDate:today,endDate:today})).toEqual({status:'blocked',reason:'unresolved_time'});
  expect(await f.q('SELECT operation_id FROM timecard_revisions')).toEqual([]);
});

it('preserves an imported conflicting reviewed boundary and identifies the retained period',async()=>{
  await f.q("DELETE FROM time_entries WHERE id='D3-T'");await f.q("UPDATE workspaces SET time_zone='America/Los_Angeles'");
  await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status) VALUES('history','c34-a','loc-1',$1,'2026-09-22T12:00Z','2026-09-22T13:00Z','CLOCKED_OUT')`,[f.devices[0].device.id]);
  expect((await act('APPROVE')).status).toBe('approved');expect((await act('FINALIZE')).status).toBe('finalized');const before=await card();
  const command={...period,operationId:randomUUID(),profileId:null,profileRevision:0,cards:[{employeeId:'c34-a',revision:before.revision,sourceHash:before.sourceHash,finalizationOperationId:before.history[0].operationId}]};
  const exported=await createPayrollExport(owner,command,f.db.executor);
  // An imported/backdated history can conflict although normal chronological
  // commands cannot finalize this future midnight before the actual move.
  const [definition]=await f.q<{sql:string}>("SELECT pg_get_functiondef('record_workspace_time_zone_change()'::regprocedure) AS sql");
  await f.q(definition.sql.replaceAll('clock_timestamp()',"TIMESTAMPTZ '2026-09-28T04:30:00Z'"));await f.q("UPDATE workspaces SET time_zone='America/Puerto_Rico'");await f.q(definition.sql);
  expect(await readTimecards(owner,{startDate:'2026-09-28',endDate:'2026-09-28'},f.db.executor)).toEqual({state:'unavailable',reason:'calendar_reconciliation',reviewedPeriod:period});
  expect((await card()).sourceHash).toBe(before.sourceHash);expect((await card()).card.endAt).toBe(before.card.endAt);
  expect(await createPayrollExport(owner,command,f.db.executor)).toEqual(exported);
});

it('keeps ordinary single-zone sources identical to the previous source function',async()=>{
  const migration=await readFile('db/migrations/0083_timezone_history.sql','utf8');
  const definition=migration.slice(migration.indexOf('CREATE OR REPLACE FUNCTION nevora_timecard_source'),migration.indexOf('CREATE OR REPLACE FUNCTION nevora_timecard_command')).replace('FUNCTION nevora_timecard_source(','FUNCTION nevora_timecard_source_before_0087(');
  await f.q(definition);
  const [row]=await f.q<{same:boolean}>(`SELECT nevora_timecard_source('workspace-fuel','c34-a',$1,$2)=nevora_timecard_source_before_0087('workspace-fuel','c34-a',$1,$2) AS same`,[period.startDate,period.endDate]);
  expect(row.same).toBe(true);
});

it('reads an ordinary hundred-person weekly roster through the current source',async()=>{
  await f.q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id)
    SELECT 'calendar-roster-'||n,'Calendar','Fictional '||n,'555','EMPLOYEE','loc-1' FROM generate_series(1,100) n`);
  const started=performance.now();const result=await readTimecards(owner,period,f.db.executor);
  expect(result.state).toBe('ready');if(result.state!=='ready')throw Error('Expected ordinary roster');
  expect(result.cards.filter(c=>c.card.employeeId.startsWith('calendar-roster-'))).toHaveLength(100);
  process.stdout.write(JSON.stringify({scenario:'ordinary-100-person-week',milliseconds:performance.now()-started,cards:result.cards.length})+'\n');
});

it('refuses only affected dates when repeated moves make the business date non-contiguous',async()=>{
  await f.q("DELETE FROM time_entries WHERE id='D3-T'");await f.q("UPDATE workspaces SET time_zone='America/Los_Angeles'");
  await f.q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('repeat-zone','loc-1','2026-09-28','PUBLISHED','c34-owner')");
  const [definition]=await f.q<{sql:string}>("SELECT pg_get_functiondef('record_workspace_time_zone_change()'::regprocedure) AS sql");
  for(const [at,zone] of [['2026-09-28T04:30Z','America/Puerto_Rico'],['2026-09-28T05:00Z','America/Los_Angeles'],['2026-09-28T06:00Z','America/Puerto_Rico']]){
    await f.q(definition.sql.replaceAll('clock_timestamp()',`TIMESTAMPTZ '${at}'`));await f.q('UPDATE workspaces SET time_zone=$1',[zone]);
  }await f.q(definition.sql);
  for(const day of ['2026-09-27','2026-09-28'])expect(await readTimecards(owner,{startDate:day,endDate:day},f.db.executor)).toEqual({state:'unavailable',reason:'calendar_date_reconciliation',affectedDate:'2026-09-28'});
  expect((await readTimecards(owner,{startDate:'2026-09-29',endDate:'2026-09-29'},f.db.executor)).state).toBe('ready');
  expect((await readTimecards(owner,{startDate:'2026-09-26',endDate:'2026-09-26'},f.db.executor)).state).toBe('ready');
});

describe('BL-20 published shifts with no effective time', () => {
  it.each([['individual','APPROVE'],['individual','FINALIZE'],['batch','APPROVE'],['batch','FINALIZE']] as const)(
  'refuses %s %s on an unresolved shift', async (path,action) => {
    await publishMissingShift();
    if (action==='FINALIZE') await seedApprovalForCurrentSource();
    const before = await card();
    expect(before.source.entries).toEqual([]);
    expect(before.source.corrections).toEqual([]);
    expect(before.card.recordedNanoseconds).toBe('0');
    if (path==='individual') {
      expect(await act(action)).toEqual({status:'blocked',reason:'missing_shift_disposition'});
    } else {
      // Exercise a queued command reaching the server despite client exclusions.
      const review = reviewTimecards(period,owner.employee.id,[{...before,card:{...before.card,issues:[]}}],['c34-a'],action,randomUUID);
      const [result] = await runReviewedBatch(review,()=>true,async command=>{
        const body = await mutateTimecard(owner,command,f.db.executor);
        return {body,httpStatus:body.status==='blocked'||body.status==='conflict'?409:200};
      });
      expect(result.status).toBe('blocked');
    }
    expect((await card()).revision).toBe(before.revision);
  });

  it('requires a fresh review after an approved callout release and freezes its zero-hour outcome', async () => {
    await publishMissingShift();
    const before = await card();
    expect(before.card.issues).toContain('missing_shift_disposition');
    expect(()=>reviewTimecards(period,owner.employee.id,[before],['c34-a'],'APPROVE',randomUUID)).toThrow('not eligible');
    const blocked = {operationId:randomUUID(),employeeId:'c34-a',...period,action:'APPROVE',
      expectedRevision:before.revision,expectedSourceHash:before.sourceHash,note:'Employee did not work.'} as const;
    const refusal = {status:'blocked',reason:'missing_shift_disposition'};
    expect(await mutateTimecard(owner,blocked,f.db.executor)).toEqual(refusal);
    expect(await mutateTimecard(owner,blocked,f.db.executor)).toEqual(refusal);
    expect(await f.q('SELECT operation_id FROM timecard_revisions WHERE operation_id=$1',[blocked.operationId])).toEqual([]);

    await publishCalloutRelease();
    expect(await mutateTimecard(owner,blocked,f.db.executor)).toEqual({status:'conflict'});
    const released = await card();
    expect(released.card.issues).toEqual([]);
    expect(released.source.shiftOutcomes).toEqual([
      {assignmentId:'BL20-RELEASED-ASSIGNMENT',locationId:'loc-1',date:'2026-09-22',status:'APPROVED_CALLOUT'},
    ]);
    const approval = await act('APPROVE');
    expect(approval.status).toBe('approved');
    const operationId = randomUUID();
    const finalized = await act('FINALIZE',{operationId});
    expect(finalized).toEqual({status:'finalized',operationId,revision:2});
    expect(await act('FINALIZE',{operationId,expectedRevision:1})).toEqual(finalized);
    const frozen = await card();
    expect(frozen.card.recordedNanoseconds).toBe('0');
    expect(frozen.history[0].snapshot.shiftOutcomes).toEqual(released.source.shiftOutcomes);
    expect(frozen.history.map(record=>record.action)).toEqual(['FINALIZE','APPROVE']);
  });

  it('holds a mixed period until missing worked time goes through independent correction', async () => {
    await publishMissingShift();
    await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status)
      VALUES('BL20-OTHER-DAY','c34-a','loc-1',$1,'2026-09-23T12:00:00Z','2026-09-23T20:00:00Z','CLOCKED_OUT'),
        ('BL20-OTHER-SITE','c34-a','loc-2',$2,'2026-09-22T12:00:00Z','2026-09-22T20:00:00Z','CLOCKED_OUT')`,
      [f.devices[0].device.id,f.devices[2].device.id]);
    expect((await card()).card.recordedNanoseconds).toBe('57600000000000');
    expect(await act('APPROVE')).toEqual({status:'blocked',reason:'missing_shift_disposition'});

    // The other site's overlapping time must be resolved before adding a replacement.
    await f.q("DELETE FROM time_entries WHERE id='BL20-OTHER-SITE'");
    const pending = await submitTimeCorrection(employee,{operationId:randomUUID(),kind:'MISSING_ENTRY',locationId:'loc-1',
      proposedStartAt:'2026-09-22T12:00:00Z',proposedEndAt:'2026-09-22T19:00:00Z',reason:'Fictional verified work interval.'},f.db.executor);
    expect(pending.status).toBe('pending');
    if(pending.status!=='pending')throw Error('Expected a missing-time request');
    expect(await act('APPROVE')).toEqual({status:'blocked',reason:'unresolved_time'});
    const decision = {operationId:randomUUID(),requestId:pending.requestId,expectedRevision:1,decision:'APPROVE'} as const;
    expect((await reviewTimeCorrection(employee,decision,f.db.executor)).status).toBe('unavailable');
    expect((await reviewTimeCorrection(owner,decision,f.db.executor)).status).toBe('approved');
    expect((await card()).source.shiftOutcomes).toBeUndefined();
    expect((await act('APPROVE')).status).toBe('approved');
    expect((await act('FINALIZE')).status).toBe('finalized');
    expect((await card()).card.recordedNanoseconds).toBe('54000000000000');
  });

  it('requires a company reviewer and prevents a newly published assignment from reusing a prior approval', async () => {
    await f.q("DELETE FROM time_entries WHERE id='D3-T'");
    expect((await act('APPROVE')).status).toBe('approved');
    const reviewed = await card();
    await publishMissingShift();
    expect((await card()).state).toBe('NEEDS_REVIEW');
    expect(await act('FINALIZE',{expectedSourceHash:reviewed.sourceHash})).toEqual({status:'conflict'});
    const current = await card();
    const command = {operationId:randomUUID(),employeeId:'c34-a',...period,action:'FINALIZE',
      expectedRevision:current.revision,expectedSourceHash:current.sourceHash};
    await f.q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id)
      VALUES('bl20-manager','Fictional','Location Manager','558','MANAGER','loc-1');
      INSERT INTO employee_sessions(token_hash,employee_id,expires_at)
      VALUES(repeat('e',64),'bl20-manager',now()+interval '1 day')`);
    expect(await mutateTimecard(proof('bl20-manager','MANAGER','e'),command,f.db.executor)).toEqual({status:'unavailable'});
    expect(await mutateTimecard(employee,command,f.db.executor)).toEqual({status:'unavailable'});
    expect(await mutateTimecard(owner,command,f.db.executor)).toEqual({status:'blocked',reason:'missing_shift_disposition'});
  });

  it('accepts ordinary captured work for a published shift', async () => {
    await publishMissingShift();
    await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status)
      VALUES('BL20-WORKED','c34-a','loc-1',$1,'2026-09-22T12:05:00Z','2026-09-22T19:55:00Z','CLOCKED_OUT')`,[f.devices[0].device.id]);
    expect((await card()).source.shiftOutcomes).toBeUndefined();
    expect((await act('APPROVE')).status).toBe('approved');
    expect((await act('FINALIZE')).status).toBe('finalized');
    expect((await card()).card.recordedNanoseconds).toBe('28200000000000');
  });

  it('uses the latest publication even for an overnight assignment owned by an older week', async () => {
    await publishMissingShift();
    await f.q(`UPDATE schedule_publication_revisions SET week_start='2026-09-07' WHERE id='BL20-PUB';
      UPDATE schedule_publication_revision_shifts SET date='2026-09-20',start_time='22:00',end_time='02:00'
      WHERE id='BL20-ASSIGNMENT'`);
    expect((await card()).card.issues).toContain('missing_shift_disposition');
    expect(await act('APPROVE')).toEqual({status:'blocked',reason:'missing_shift_disposition'});
    await f.q(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by)
      VALUES('BL20-REMOVED','2026-09-07',2,'PUBLISH','c34-owner')`);
    expect((await card()).source.shiftOutcomes).toBeUndefined();
    expect((await act('APPROVE')).status).toBe('approved');
  });

  it('keeps an assignment off the timecard until it individually appears in a publication', async () => {
    await f.q(`DELETE FROM time_entries WHERE id='D3-T';
      INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('BL20-LEGACY','loc-1','2026-09-21','DRAFT','c34-owner');
      INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time)
      VALUES('BL20-LEGACY-SHIFT','BL20-LEGACY','c34-a','2026-09-22','08:00','16:00')`);
    expect((await card()).source.shiftOutcomes).toBeUndefined();
    await f.q("UPDATE schedules SET status='PUBLISHED' WHERE id='BL20-LEGACY'");
    expect((await card()).source.shiftOutcomes).toBeUndefined();
    await publishScheduleWithRevision({weekStart:period.startDate,locationId:'loc-1',managerId:owner.employee.id,proof:owner},f.db.executor);
    expect(await act('APPROVE')).toEqual({status:'blocked',reason:'missing_shift_disposition'});
  });

  it('waits for a publishing transaction and rejects its stale finalization command', async () => {
    await f.q("DELETE FROM time_entries WHERE id='D3-T'");
    expect((await act('APPROVE')).status).toBe('approved');
    const current = await card();
    const operationId = randomUUID();
    await f.q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id)
      VALUES('bl20-publisher','Fictional','Publishing Owner','558','OWNER','loc-1')`);
    const publisher = new Client({connectionString:f.db.connectionString});
    await publisher.connect();
    let pending: ReturnType<typeof mutateTimecard> | undefined;
    try {
      await publisher.query('BEGIN');
      const [{pid}] = (await publisher.query('SELECT pg_backend_pid() AS pid')).rows;
      await publisher.query("SELECT pg_advisory_xact_lock(hashtextextended('schedule-week:2026-09-21',0))");
      await publisher.query(`INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by)
        VALUES('BL20-RACE-PUB','2026-09-21',1,'PUBLISH','bl20-publisher');
        INSERT INTO schedule_publication_revision_shifts
        (id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time)
        VALUES('BL20-RACE-ASSIGNMENT','BL20-RACE-PUB','BL20-RACE-SHIFT','BL20-RACE-SCHEDULE','loc-1','c34-a','2026-09-22','08:00','16:00')`);
      pending = mutateTimecard(owner,{operationId,employeeId:'c34-a',...period,action:'FINALIZE',
        expectedRevision:current.revision,expectedSourceHash:current.sourceHash},f.db.executor);
      let waiting = false;
      for (let attempt=0;attempt<150&&!waiting;attempt++) {
        const [row] = await f.q<{waiting:boolean}>(`SELECT EXISTS(SELECT 1 FROM pg_stat_activity
          WHERE $1=ANY(pg_blocking_pids(pid)) AND query LIKE '%pg_advisory_xact_lock_shared%') AS waiting`,[pid]);
        waiting = row.waiting;
        if(!waiting)await new Promise(resolve=>setTimeout(resolve,10));
      }
      expect(waiting).toBe(true);
      await publisher.query('COMMIT');
      expect(await pending).toEqual({status:'conflict'});
      expect((await card()).state).toBe('NEEDS_REVIEW');
    } finally {
      await publisher.query('ROLLBACK').catch(()=>{});
      await pending;
      await publisher.end();
    }
  });
});
describe('D3 owned timecard protocol', () => {
  it('BL-09 keeps unscheduled worked time in an independently reviewed and finalized card', async () => {
    const before=await card();
    expect(before.source.shiftOutcomes).toBeUndefined();
    expect(before.source.entries).toMatchObject([{id:'D3-T',sourceKind:'RECORDED',locationId:'loc-1'}]);
    const note='Confirmed unscheduled coverage and actual time with the employee.';
    expect((await act('APPROVE',{note})).status).toBe('approved');
    expect((await act('FINALIZE')).status).toBe('finalized');
    expect(await card()).toMatchObject({state:'FINALIZED',card:{recordedNanoseconds:'28800000000000'},
      history:[{action:'FINALIZE'},{action:'APPROVE',note}]});
  });
  it('BL-21 blocks duplicate recorded intervals before either one can reach payroll', async () => {
    await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
      SELECT 'D3-DUPLICATE',employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version
      FROM time_entries WHERE id='D3-T'`);
    const before=await card();
    expect(before.card.issues).toContain('overlapping_time');
    expect(await act('APPROVE')).toEqual({status:'blocked',reason:'unresolved_time'});
    expect(await act('FINALIZE')).toEqual({status:'blocked',reason:'unresolved_time'});
    expect((await card()).revision).toBe(before.revision);
  });
  it('reads canonical effective time, scopes employee self-service and refuses Lead management', async () => {
    const result = await readTimecards(employee,period,f.db.executor);
    expect(result.state).toBe('ready');
    if (result.state === 'ready') {
      expect(result.cards.map(c => c.source.employeeId)).toEqual(['c34-a']);
      expect(result.cards[0].card.recordedNanoseconds).toBe('28800000000000');
    }
    expect(await mutateTimecard(employee,{operationId:randomUUID(),employeeId:'c34-b',...period,expectedRevision:0,
      expectedSourceHash:'0'.repeat(32),action:'APPROVE'},f.db.executor)).toEqual({status:'unavailable'});
  });
  it.each(['provider','native'] as const)('BL-23 an approved %s payroll revision keeps the finalized period locked after correction creation', async (kind) => {
    expect((await act('APPROVE')).status).toBe('approved');
    expect((await act('FINALIZE')).status).toBe('finalized');
    const frozen = await card();
    const [{ id: workspaceId }] = await f.q<{ id: string }>('SELECT id FROM workspaces WHERE singleton');
    const run = randomUUID(), correction = randomUUID(), statement = randomUUID();
    await f.q('INSERT INTO payroll_runs(workspace_id,id,start_date,end_date) VALUES($1,$2,$3,$4)', [workspaceId, run, '2026-09-21', '2026-10-04']);
    const employeeRows = [{employeeId:'c34-a'}];
    const membership = kind==='provider' ? {rows:employeeRows} : {rows:null,nativeCalculation:{employees:employeeRows}};
    const payrollSnapshot = {source:{revision:frozen.revision,sourceHash:frozen.sourceHash}};
    await f.q(`INSERT INTO payroll_run_revisions(workspace_id,run_id,revision,payload,snapshot)
      VALUES($1,$2,1,$3,$4),($1,$2,2,$5,$4)`,[workspaceId,run,{id:run,status:'REVIEW_REQUIRED',...membership},payrollSnapshot,{id:run,status:'APPROVED',...membership}]);
    await f.q(`INSERT INTO payroll_documents(workspace_id,id,run_id,employee_id,kind,filename,sha256,content,payload)
      VALUES($1,$2,$3,'c34-a','EMPLOYEE_STATEMENT','fictional.pdf',repeat('a',64),convert_to('Fictional statement','UTF8'),'{}')`,[workspaceId,statement,run]);
    await f.q('INSERT INTO payroll_publications(workspace_id,run_id) VALUES($1,$2)',[workspaceId,run]);
    expect(await act('REOPEN')).toEqual({ status: 'blocked', reason: 'payroll_approved' });
    expect((await card()).state).toBe('FINALIZED');
    await f.q('INSERT INTO payroll_runs(workspace_id,id,start_date,end_date,correction_of) VALUES($1,$2,$3,$4,$5)', [workspaceId, correction, '2026-09-21', '2026-10-04', run]);
    await f.q('INSERT INTO payroll_run_revisions(workspace_id,run_id,revision,payload) VALUES($1,$2,1,$3)', [workspaceId, correction, { id: correction, status: 'REVIEW_REQUIRED', rows: [{ employeeId: 'c34-a' }] }]);
    const operationId = randomUUID();
    const blocked = {status:'blocked',reason:'payroll_approved'};
    expect(await act('REOPEN',{operationId})).toEqual(blocked);
    expect(await act('REOPEN',{operationId})).toEqual(blocked);
    expect(await card()).toMatchObject({state:'FINALIZED',revision:frozen.revision,sourceHash:frozen.sourceHash,history:frozen.history});
    expect(await f.q('SELECT snapshot FROM payroll_run_revisions WHERE run_id=$1 AND revision=2',[run])).toEqual([{snapshot:payrollSnapshot}]);
    expect(await f.q(`SELECT convert_from(d.content,'UTF8') AS body FROM payroll_documents d
      JOIN payroll_publications p ON p.workspace_id=d.workspace_id AND p.run_id=d.run_id WHERE d.id=$1`,[statement])).toEqual([{body:'Fictional statement'}]);

    const controls = [{employeeId:'c34-b'}, {startDate:'2026-09-14',endDate:'2026-09-20'}];
    for (const datesOrEmployee of controls) {
      expect((await act('APPROVE',datesOrEmployee)).status).toBe('approved');
      expect((await act('FINALIZE',datesOrEmployee)).status).toBe('finalized');
      expect((await act('REOPEN',datesOrEmployee)).status).toBe('reopened');
    }
  });
  it('recovers an exact committed reopen after later payroll approval without admitting fresh changes or stale authority', async () => {
    await act('APPROVE'); await act('FINALIZE');
    const current = await card();
    const command = { operationId:randomUUID(),employeeId:'c34-a',...period,
      expectedRevision:current.revision,expectedSourceHash:current.sourceHash,
      action:'REOPEN' as const,note:'Reviewed correction of recorded time.' };
    const receipt = await mutateTimecard(owner,command,f.db.executor);
    expect(receipt).toEqual({status:'reopened',operationId:command.operationId,revision:3});
    expect(await mutateTimecard(owner,command,f.db.executor)).toEqual(receipt);
    await act('APPROVE'); await act('FINALIZE');
    const [{id:workspaceId}] = await f.q<{id:string}>('SELECT id FROM workspaces WHERE singleton');
    const run = randomUUID();
    await f.q('INSERT INTO payroll_runs(workspace_id,id,start_date,end_date) VALUES($1,$2,$3,$4)',[workspaceId,run,period.startDate,period.endDate]);
    await f.q('INSERT INTO payroll_run_revisions(workspace_id,run_id,revision,payload) VALUES($1,$2,1,$3)',
      [workspaceId,run,{id:run,status:'APPROVED',rows:null,nativeCalculation:{employees:[{employeeId:'c34-a'}]}}]);
    expect(await act('REOPEN')).toEqual({status:'blocked',reason:'payroll_approved'});
    expect(await mutateTimecard(owner,command,f.db.executor)).toEqual(receipt);
    expect(await mutateTimecard(owner,{...command,note:'Changed retry payload.'},f.db.executor)).toEqual({status:'conflict'});
    expect(await mutateTimecard(owner,{...command,employeeId:'c34-b'},f.db.executor)).toEqual({status:'conflict'});
    await f.q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('c34-other-owner','Other','Fictional Owner','558','OWNER','loc-1')");
    await f.q("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('e',64),'c34-other-owner',now()+interval '1 day')");
    const otherOwner=proof('c34-other-owner','OWNER','e');
    expect(await mutateTimecard(otherOwner,command,f.db.executor)).toEqual({status:'blocked',reason:'payroll_approved'});
    expect(await mutateTimecard(otherOwner,{...command,operationId:randomUUID()},f.db.executor)).toEqual({status:'blocked',reason:'payroll_approved'});
    expect(await f.q('SELECT revision,action FROM timecard_revisions WHERE operation_id=$1',[command.operationId])).toEqual([{revision:3,action:'REOPEN'}]);
    expect((await card()).state).toBe('FINALIZED');
    await f.q("DELETE FROM employee_sessions WHERE token_hash=repeat('a',64)");
    expect(await mutateTimecard(owner,command,f.db.executor)).toEqual({status:'unavailable'});
  });
  it('approves, finalizes and retains history across explicit reopen', async () => {
    expect((await act('APPROVE')).status).toBe('approved');
    expect((await act('FINALIZE')).status).toBe('finalized');
    const finalized = await card();
    expect(finalized.state).toBe('FINALIZED');
    expect(finalized.history.map(h => h.action)).toEqual(['FINALIZE','APPROVE']);
    expect((await act('REOPEN')).status).toBe('reopened');
    const reopened = await card();
    expect(reopened.state).toBe('REOPENED');
    expect(reopened.history[1].snapshot).toEqual(finalized.history[0].snapshot);
    expect((await act('FINALIZE')).status).toBe('blocked');
  });
  it('binds review to exact source and refuses stale approval/finalization', async () => {
    const before = await card();
    await f.q("UPDATE time_entries SET clock_out_at='2026-09-22T21:00:00Z',version=2 WHERE id='D3-T'");
    expect((await act('APPROVE',{expectedSourceHash:before.sourceHash})).status).toBe('conflict');
    expect((await act('APPROVE')).status).toBe('approved');
    await f.q("UPDATE time_entries SET clock_out_at='2026-09-22T22:00:00Z',version=3 WHERE id='D3-T'");
    expect((await act('FINALIZE')).status).toBe('blocked');
  });
  it('replays one receipt and rejects operation reuse', async () => {
    const current = await card();
    const command = { operationId:randomUUID(),employeeId:'c34-a',...period,expectedRevision:0,
      expectedSourceHash:current.sourceHash,action:'APPROVE' as const };
    const first = await mutateTimecard(owner,command,f.db.executor);
    expect(first.status).toBe('approved');
    expect(await mutateTimecard(owner,command,f.db.executor)).toEqual(first);
    expect((await mutateTimecard(owner,{...command,action:'FINALIZE'},f.db.executor)).status).toBe('conflict');
    expect(await f.q('SELECT count(*)::int AS count FROM timecard_revisions')).toEqual([{count:1}]);
  });
  it('serializes simultaneous review to one approved revision', async () => {
    const current = await card();
    const outcomes = await Promise.all([1,2].map(() => mutateTimecard(owner,{operationId:randomUUID(),employeeId:'c34-a',...period,
      expectedRevision:0,expectedSourceHash:current.sourceHash,action:'APPROVE'},f.db.executor)));
    expect(outcomes.map(r => r.status).sort()).toEqual(['approved','conflict']);
  });
  it('interlocks correction submission with finalized periods until reopen', async () => {
    await act('APPROVE'); await act('FINALIZE');
    const command = {operationId:randomUUID(),kind:'ENTRY_BOUNDARY' as const,timeEntryId:'D3-T',
      proposedStartAt:'2026-09-22T12:00:00Z',proposedEndAt:'2026-09-22T21:00:00Z',reason:'Fictional completed work review'};
    expect((await submitTimeCorrection(employee,command,f.db.executor)).status).toBe('blocked');
    await act('REOPEN');
    expect((await submitTimeCorrection(employee,command,f.db.executor)).status).toBe('pending');
    expect((await act('APPROVE')).status).toBe('blocked');
  });
  it('blocks overlapping finalized periods and protects append-only history', async () => {
    await act('APPROVE'); await act('FINALIZE');
    expect((await act('APPROVE',{startDate:'2026-09-22',endDate:'2026-09-28'})).status).toBe('blocked');
    await expect(f.q('DELETE FROM timecard_revisions')).rejects.toThrow();
  });
  it('D8 bounds the authorized snapshot by the current session deadline and refuses logout after projection',async()=>{
    await f.q("UPDATE employee_sessions SET expires_at=clock_timestamp()+interval '10 seconds' WHERE employee_id='c34-owner'");const result=await readTimecards(owner,period,f.db.executor);expect(result.state).toBe('ready');if(result.state==='ready'){expect(result.validForMs).toBeGreaterThan(0);expect(result.validForMs).toBeLessThanOrEqual(10000);}
    let revoked=false;
    const executor={...f.db.executor,transaction:async(statements:Parameters<typeof f.db.executor.transaction>[0])=>{const result=await f.db.executor.transaction(statements);if(statements.some(statement=>statement.text===timecardReadSql)){await f.q("DELETE FROM employee_sessions WHERE employee_id='c34-owner'");revoked=true;}return result;}};
    expect(await readTimecards(owner,period,executor)).toEqual({state:'unavailable',reason:'access_denied'});
    expect(revoked).toBe(true);
  });
  it('refuses expired or revoked sessions without exposing card data', async () => {
    await f.q("UPDATE employee_sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE employee_id='c34-owner'");
    expect((await readTimecards(owner,period,f.db.executor)).state).toBe('unavailable');
    expect((await mutateTimecard(owner,{operationId:randomUUID(),employeeId:'c34-a',...period,expectedRevision:0,
      expectedSourceHash:'0'.repeat(32),action:'APPROVE'},f.db.executor)).status).toBe('unavailable');
  });
  it('refuses manager reads after the actor loses management authority',async()=>{
    await f.q("UPDATE employees SET role='EMPLOYEE' WHERE id='c34-owner'");
    expect((await readTimecards(owner,period,f.db.executor)).state).toBe('unavailable');
  });
  it('protects finalized captured punches and break sources from historical writes',async()=>{
    await act('APPROVE');await act('FINALIZE');
    await expect(f.q("UPDATE time_entries SET clock_out_at='2026-09-22T21:00:00Z',version=2 WHERE id='D3-T'")).rejects.toThrow('FINALIZED_PERIOD');
    await expect(f.q("INSERT INTO break_entries(id,time_entry_id,break_start_at,break_end_at) VALUES('D3-B','D3-T','2026-09-22T16:00:00Z','2026-09-22T16:15:00Z')")).rejects.toThrow('FINALIZED_PERIOD');
  });
  it('D8 protects the old finalized employee/parent when a historical record is reassigned',async()=>{
    await f.q("INSERT INTO break_entries(id,time_entry_id,break_start_at,break_end_at) VALUES('D8-B','D3-T','2026-09-22T16:00:00Z','2026-09-22T16:15:00Z')");
    await f.q("INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version) SELECT 'D8-OTHER','c34-b',location_id,device_id,clock_in_at,clock_out_at,status,version FROM time_entries WHERE id='D3-T'");
    await act('APPROVE');await act('FINALIZE');
    await expect(f.q("UPDATE time_entries SET employee_id='c34-b' WHERE id='D3-T'")).rejects.toThrow('FINALIZED_PERIOD');
    await expect(f.q("UPDATE break_entries SET time_entry_id='D8-OTHER' WHERE id='D8-B'")).rejects.toThrow('FINALIZED_PERIOD');
    expect((await f.q("SELECT employee_id FROM time_entries WHERE id='D3-T'"))[0].employee_id).toBe('c34-a');
    expect((await f.q("SELECT time_entry_id FROM break_entries WHERE id='D8-B'"))[0].time_entry_id).toBe('D3-T');
  });
  it('lets the sole Owner finalize their approved card with immutable own-change provenance', async () => {
    const own = {employeeId:'c34-owner'};
    expect(await act('FINALIZE',own)).toEqual({status:'blocked',reason:'approval_required'});
    expect(await act('APPROVE',own)).toMatchObject({status:'approved',ownChange:true,revision:1});
    const approved = await readTimecards(owner,period,f.db.executor);
    if(approved.state!=='ready')throw Error('Expected approved period');
    const current=approved.cards.find(item=>item.card.employeeId===own.employeeId)!;
    const command={...own,...period,action:'FINALIZE',operationId:randomUUID(),
      expectedRevision:current.revision,expectedSourceHash:current.sourceHash};
    const outcomes=await Promise.all([mutateTimecard(owner,command,f.db.executor),mutateTimecard(owner,command,f.db.executor)]);
    expect(outcomes[0]).toMatchObject({status:'finalized',ownChange:true,revision:2});
    expect(outcomes[1]).toEqual(outcomes[0]);
    expect(await f.q("SELECT action,own_change,actor_employee_id FROM timecard_revisions WHERE employee_id='c34-owner' ORDER BY revision")).toEqual([
      {action:'APPROVE',own_change:true,actor_employee_id:'c34-owner'},
      {action:'FINALIZE',own_change:true,actor_employee_id:'c34-owner'},
    ]);
    expect(await act('REOPEN',own)).toEqual({status:'blocked',reason:'self_review'});
  });
  it('continues to refuse open periods and entries', async () => {
    const today = Temporal.Now.zonedDateTimeISO('America/Puerto_Rico').toPlainDate().toString();
    expect((await act('APPROVE',{startDate:today,endDate:today})).status).toBe('blocked');
    await f.q("UPDATE time_entries SET clock_out_at=NULL,status='CLOCKED_IN' WHERE id='D3-T'");
    expect((await act('APPROVE')).status).toBe('blocked');
  });
});


it('preserves explicit zero-hour server approval and immutable history while blocking an open period', async () => {
 await f.q("DELETE FROM time_entries WHERE id='D3-T'");
 const empty=await card();
 expect(empty.card.recordedNanoseconds).toBe('0');
 expect(empty.card.issues).toEqual([]);
 expect(batchExclusion(empty,owner.employee.id,'APPROVE')).toBeNull();
 const reviewed=reviewTimecards(period,owner.employee.id,[empty],['c34-a'],'APPROVE',randomUUID);
 const result=await mutateTimecard(owner,reviewed.commands[0],f.db.executor);
 expect(result.status).toBe('approved');
 const approved=await card();
 expect(approved.card.recordedNanoseconds).toBe('0');
 expect(batchExclusion(approved,owner.employee.id,'APPROVE')).toBe('state');
 expect(batchExclusion(approved,owner.employee.id,'FINALIZE')).toBeNull();
 expect(approved.history[0].snapshot.entries).toEqual([]);
 const today=Temporal.Now.zonedDateTimeISO('America/Puerto_Rico').toPlainDate().toString();
 const openPeriod={startDate:today,endDate:today};
 const openRead=await readTimecards(owner,openPeriod,f.db.executor);
 if(openRead.state!=='ready')throw Error('Expected open-period read');
 const open=openRead.cards.find(item=>item.source.employeeId==='c34-a')!;
 expect(open.card.issues).toContain('period_open');
 expect(batchExclusion(open,owner.employee.id,'APPROVE')).toBe('issues');
 expect(()=>reviewTimecards(openPeriod,owner.employee.id,[open],['c34-a'],'APPROVE',randomUUID)).toThrow('not eligible');
 expect(await act('APPROVE',openPeriod)).toMatchObject({status:'blocked',reason:'unresolved_time'});
});


it('R3 preserves an approved legacy source hash through a location rename and still detects recorded work changes',async()=>{
 expect((await act('APPROVE')).status).toBe('approved');const approved=await card();
 const history=await f.q("SELECT to_jsonb(r) AS value FROM timecard_revisions r ORDER BY revision");
 await f.q("UPDATE locations SET name='Renamed historical office',short_name='Renamed' WHERE id='loc-1'");
 const renamed=await card();expect(renamed.state).toBe('APPROVED');expect(renamed.sourceHash).toBe(approved.sourceHash);expect(renamed.source.entries[0].locationName).toBe(approved.source.entries[0].locationName);
 expect(await f.q("SELECT to_jsonb(r) AS value FROM timecard_revisions r ORDER BY revision")).toEqual(history);
 expect((await act('FINALIZE')).status).toBe('finalized');
 expect((await act('REOPEN')).status).toBe('reopened');
 await f.q("UPDATE time_entries SET clock_out_at='2026-09-22T21:00:00Z',version=version+1 WHERE id='D3-T'");
 expect((await card()).sourceHash).not.toBe(approved.sourceHash);expect((await act('FINALIZE')).status).toBe('blocked');
});


it('R4 keeps current cards and exports readable after 101 revisions', async () => {
  for (let i=0;i<33;i++) { await act('APPROVE'); await act('FINALIZE'); await act('REOPEN'); }
  await act('APPROVE');
  expect((await act('FINALIZE')).status).toBe('finalized');
  const current = await card();
  expect(current.revision).toBe(101);
  expect(current.state).toBe('FINALIZED');
  expect(current.history[0].revision).toBe(101);
  expect(current.history).toHaveLength(100);
  expect(current.historyPaging).toEqual({total:101,nextBeforeRevision:2});
  const full=await readTimecards(owner,period,f.db.executor);
  expect(parseCurrentTimecards(full,period).cards.find(c=>c.card.employeeId==='c34-a')?.revision).toBe(101);
  const request={...period,employeeId:'c34-a',revision:101,beforeRevision:2};
  const older=await readTimecardHistory(owner,request,f.db.executor);
  expect(older.history.map(h=>h.revision)).toEqual([1]);
  expect(older.nextBeforeRevision).toBeNull();
  expect(new Set([...current.history,...older.history].map(h=>h.operationId)).size).toBe(101);
  expect(await readTimecardHistory(employee,request,f.db.executor)).toEqual(older);
  await expect(readTimecardHistory(employee,{...request,employeeId:'c34-owner'},f.db.executor)).rejects.toThrow();
  const captured=await readTimecardsWithInternalCapture(owner,period,f.db.executor);
  expect(captured.capture).not.toBeNull();
  expect(()=>prepareTimecardActionRows(captured.capture!)).not.toThrow();
  const exported=await createPayrollExport(owner,{operationId:randomUUID(),...period,profileId:null,profileRevision:0,
    cards:[{employeeId:'c34-a',revision:101,sourceHash:current.sourceHash,finalizationOperationId:current.history[0].operationId}]},f.db.executor);
  expect(exported.model.rows[0].revision).toBe(101);
  expect(exported.model.rows[0].recordedNanoseconds).toBe(current.card.recordedNanoseconds);
  await act('REOPEN');
  expect((await card()).revision).toBe(102);
  // The previously observed chain is immutable even when a newer revision arrives.
  expect(await readTimecardHistory(owner,request,f.db.executor)).toEqual(older);
  const live=await card();
  expect(live.state).toBe('REOPENED');
  expect(live.historyPaging).toEqual({total:102,nextBeforeRevision:3});
});

it('R4 Owner reads the recorded absence after finalization without mutation authority', async () => {
  await publishMissingShift();
  await f.q(`INSERT INTO schedule_publication_revision_shifts
    (id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time,is_callout_approved)
    VALUES('R4-SECOND','BL20-PUB','R4-SECOND-SHIFT','BL20-SCHEDULE','loc-1','c34-a','2026-09-22','17:00','18:00',false)`);
  const second={...absenceSelection,assignmentId:'R4-SECOND'};
  expect((await recordShiftAbsence(owner,{...absenceCommand(await card(),{...missed,reason:'No notice for second shift.'}),...second},f.db.executor)).status).toBe('saved');
  const current=await card();
  const command=absenceCommand(current,{...missed,notice:'RECEIVED',noticeAt:'2026-09-22T11:00:00Z',reason:'Called before the first shift.'});
  expect((await recordShiftAbsence(owner,command,f.db.executor)).status).toBe('saved');
  await act('APPROVE'); await act('FINALIZE');
  expect(await readShiftAbsence(owner,absenceSelection,f.db.executor)).toMatchObject({
    reason:'Called before the first shift.',notice:'RECEIVED',noticeAt:'2026-09-22T11:00:00Z',readOnly:true,
  });
  expect(await readShiftAbsence(owner,second,f.db.executor)).toMatchObject({reason:'No notice for second shift.',notice:'NONE',readOnly:true,
    startAt:'2026-09-22T21:00:00Z',endAt:'2026-09-22T22:00:00Z'});
  expect(await readShiftAbsence(owner,{...second,locationId:'loc-2'},f.db.executor)).toBeNull();
  expect(await readShiftAbsence(employee,absenceSelection,f.db.executor)).toBeNull();
  expect(await readShiftAbsence(proof('c34-manager','MANAGER','b'),absenceSelection,f.db.executor)).toBeNull();
  for (const decision of [missed,{action:'UNDO'},{action:'CONVERT',leaveId:randomUUID()}] as AbsenceDecision[]) {
    expect((await recordShiftAbsence(owner,absenceCommand(await card(),decision),f.db.executor)).status).toBe('finalized');
  }
});
