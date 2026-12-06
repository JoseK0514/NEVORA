import { afterEach, beforeEach, expect, it, rs } from '@rstest/core';
import { randomUUID } from 'node:crypto';
import { createDisposableFoundationDatabase } from './local-postgres';
import { seedOwnedApp } from './owned-app-fixture';
import { fixtureProof } from './shift-change-api';
import type { SessionMutationProof } from '../../lib/shift-changes/types';
import type { MemoAction } from '../../lib/employee-memos/model';
import { getWorkspace, saveWorkspaceProfile } from '../../lib/data/workspaces';

rs.mock('server-only', () => ({}));
import { applyMemoCommand, checkMemoIntent, createMemoIntent, findMemoPeople, listMemos, listMemoTemplates, readMemo } from '../../lib/employee-memos/service.server';

let db: Awaited<ReturnType<typeof createDisposableFoundationDatabase>>;
let owner: SessionMutationProof, employee: SessionMutationProof, peer: SessionMutationProof, manager: SessionMutationProof;
const incidentDate = '2025-11-24';
const q = (text: string, values: unknown[] = []) => db.executor.query({ text, values });
const run = (proof: SessionMutationProof, action: MemoAction, input: Record<string, unknown>, operation = randomUUID()) =>
  applyMemoCommand(proof, operation, { action, ...input }, db.executor);
const content = {
  revision: 0, employeeId: 'QAMEMO', subject: 'Fictional memo', category: 'general',
  facts: 'A fictional incident for local verification.', expectation: 'Discuss the facts.', nextStep: 'Follow up next week.', incidentDate,
};
const sendFields = {
  recipientName: 'Álex Rivera', recipientLocation: 'Northside Main Office', recipientRole: 'EMPLOYEE', verified: true,
};
async function draft(category = 'general') {
  const saved = await run(owner, 'save', { ...content, category });
  expect(saved.status).toBe('ok');
  return saved.memoId!;
}
const issue = (memoId: string, extra: Record<string, unknown> = {}, operation = randomUUID()) =>
  run(owner, 'send', { memoId, revision: 1, ...sendFields, ...extra }, operation);

beforeEach(async () => {
  db = await createDisposableFoundationDatabase({ mode: 'current-runtime' });
  await seedOwnedApp(db.executor);
  await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES ('QAMEMO','Álex','Rivera','555-0111','EMPLOYEE','loc-1'),('QAPEER','Álex','Rivera','555-0112','EMPLOYEE','loc-2'),('QAMGR','Fictional','Manager','555-0113','MANAGER','loc-1')");
  [owner, employee, peer, manager] = await Promise.all(['QAOWNER','QAMEMO','QAPEER','QAMGR'].map(id => fixtureProof(db.executor, id)));
});
afterEach(async () => { await db?.dispose(); });

it('keeps the issuance time zone on memo list rows after a company time-zone change', async () => {
  const id = randomUUID();
  const issued = '2026-11-25T04:30:00Z';
  const workspace = await getWorkspace(db.executor);
  await q(`INSERT INTO employee_memos(workspace_id,id,employee_id,author_id,state,category,subject,incident_date,
    facts,expectation,next_step,created_at,updated_at,issued_at,issued_by,issued_zone)
    VALUES($1,$2,'QAMEMO','QAOWNER','issued','general','Fictional memo','2026-11-25','Fictional details','','',$3,$3,$3,'QAOWNER',$4)`,
    [workspace.id,id,issued,workspace.timeZone]);
  await saveWorkspaceProfile({ name:workspace.name,timeZone:'America/New_York',actorEmployeeId:'QAOWNER',
    proof:owner,expectedUpdatedAt:workspace.updatedAt },db.executor);
  for (const [proof,mode] of [[employee,'employee'],[employee,'employee-open'],[owner,'history']] as const) {
    const result = await listMemos(proof,mode,{employee:'QAMEMO'},db.executor);
    expect(result).toMatchObject({zone:'America/New_York',rows:[{id,issuedZone:'America/Puerto_Rico'}]});
  }
  expect(await readMemo(employee,id,false,db.executor)).toMatchObject({zone:'America/Puerto_Rico'});
});

it('finds same-name employees and keeps a draft and issued contents scoped to the exact recipient', async () => {
  const roster = await findMemoPeople(owner, { search: 'alex rivera', pick: true }, db.executor);
  expect(roster.people.map(person => [person.id, person.location])).toEqual([['QAMEMO','Northside Main Office'],['QAPEER','Northside West Office']]);
  await q("INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES ('QATWIN','Alex','Rivera','555-0114','EMPLOYEE','loc-1')");
  const sameLocation = await findMemoPeople(owner,{search:'alex rivera'},db.executor);
  expect(Object.fromEntries(sameLocation.people.map(person=>[person.id,person.sharedIdentity]))).toEqual({
    QAMEMO:true,QAPEER:false,QATWIN:true,
  });
  expect((await findMemoPeople(employee,{search:'alex rivera'},db.executor)).people).toEqual([]);
  const id = await draft();
  expect(await readMemo(employee, id, false, db.executor)).toBeNull();
  expect(await run(manager, 'save', content)).toEqual({ status: 'denied' });
  expect(await issue(id, { recipientLocation: 'Northside West Office' })).toEqual({ status: 'conflict' });
  const op = randomUUID();
  const results = await Promise.all([issue(id, {}, op), issue(id, {}, op)]);
  expect(results).toEqual([{ status: 'ok', memoId: id }, { status: 'ok', memoId: id }]);
  expect(await readMemo(employee, id, false, db.executor)).toMatchObject({ state: 'issued', recipient: 'Álex Rivera', events: [{ kind: 'issued' }] });
  expect(await readMemo(peer, id, false, db.executor)).toBeNull();
  expect(await readMemo(manager, id, true, db.executor)).toBeNull();
  expect(await run(peer, 'acknowledge', { memoId: id, revision: 1 })).toEqual({ status: 'denied' });
  expect(await run(owner, 'save', { ...content, memoId: id, revision: 1 })).toEqual({ status: 'conflict' });
  await expect(q("UPDATE employee_memos SET subject='Changed' WHERE id=$1", [id])).rejects.toThrow('issued_employee_memo_immutable');
  expect((await listMemos(employee,'employee-open',{},db.executor)).rows.map(memo => memo.id)).toEqual([id]);
  expect((await listMemos(owner,'history',{ employee: 'QAMEMO' },db.executor)).rows.map(memo => memo.id)).toEqual([id]);
});

it('keeps acknowledgement, decline, employee response and Owner review distinct', async () => {
  const id = await draft();
  const ref = { memoId: id, revision: 1 };
  expect((await issue(id)).status).toBe('ok');
  const intent = createMemoIntent(employee, 'view', id, 1);
  expect(checkMemoIntent(employee, intent)).toBe(true);
  expect(checkMemoIntent(peer, intent)).toBe(false);
  expect(checkMemoIntent(employee, { ...intent, action: 'acknowledge' })).toBe(false);
  expect((await run(employee,'view',ref)).status).toBe('ok');
  expect((await run(employee,'decline',ref)).status).toBe('ok');
  expect(await run(employee,'acknowledge',ref)).toEqual({ status: 'conflict' });
  expect((await run(employee,'respond',{ ...ref, note: 'Fictional context.' })).status).toBe('ok');
  expect((await listMemos(owner,'attention',{},db.executor)).rows).toMatchObject([{ id, receipt: 'declined', viewed: true, responseWaiting: true }]);
  const observed = await readMemo(owner,id,true,db.executor);
  expect((await run(employee,'respond',{ ...ref, note: 'One more fictional detail.' })).status).toBe('ok');
  expect(await run(owner,'review',{ ...ref, reviewCursor:observed?.reviewCursor })).toEqual({ status:'conflict' });
  const current = await readMemo(owner,id,true,db.executor);
  expect((await run(owner,'review',{ ...ref, reviewCursor:current?.reviewCursor })).status).toBe('ok');
  expect((await listMemos(owner,'attention',{},db.executor)).rows).toEqual([]);
  expect((await readMemo(employee,id,false,db.executor))?.events.map(e=>e.kind)).toEqual(['issued','viewed','declined','response','response']);
  expect((await listMemos(employee,'employee-open',{},db.executor)).rows).toEqual([]);
});

it('preserves a corrected copy and removes an incorrectly addressed copy from employee reads', async () => {
  const id = await draft();
  expect((await issue(id)).status).toBe('ok');
  const replacement = (await run(owner, 'replace', { memoId: id, revision: 1 })).memoId!;
  expect(await readMemo(owner,id,true,db.executor)).toMatchObject({ replacementDraft: replacement, replacement: null });
  expect(await readMemo(employee,id,false,db.executor)).toMatchObject({ replacementDraft: null, replacement: null });
  expect(await readMemo(employee,replacement,false,db.executor)).toBeNull();
  expect((await issue(replacement)).status).toBe('ok');
  expect(await readMemo(owner,id,true,db.executor)).toMatchObject({ replacementDraft: null, replacement });
  expect(await readMemo(employee,id,false,db.executor)).toMatchObject({ replacement, replaced: true, state: 'withdrawn' });
  expect(await readMemo(employee,replacement,false,db.executor)).toMatchObject({ replaces: id });
  expect((await run(owner, 'restrict', { memoId: id, revision: 1, note: 'Fictional access correction.' })).status).toBe('ok');
  expect(await readMemo(employee,id,false,db.executor)).toBeNull();
  expect(await readMemo(employee,replacement,false,db.executor)).toMatchObject({ replaces: null });
  expect(await readMemo(owner,id,true,db.executor)).toMatchObject({ restricted: true });
});

it('opens a general memo even when the attendance query cannot initialize', async () => {
  const id = await draft();
  await q(`SET check_function_bodies = off;
    CREATE OR REPLACE FUNCTION public.nevora_employee_memo_attendance(p_workspace text,p_employee text,p_day date,p_zone text)
    RETURNS TABLE (fingerprint text, blocked boolean)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public SET TimeZone='UTC'
    AS $$ SELECT fingerprint,blocked FROM public.unavailable_attendance_fixture $$;
    RESET check_function_bodies;`);
  expect(await readMemo(owner,id,true,db.executor)).toMatchObject({
    id, category:'general', attendanceFingerprint:null, attendanceBlocked:false,
  });
});

it('holds pending leave, detects changed source facts and blocks stale acknowledgement', async () => {
  const id = await draft('attendance');
  const before = await readMemo(owner,id,true,db.executor);
  expect(before).toMatchObject({ attendanceBlocked: false, attendanceFingerprint: expect.any(String) });
  await q("INSERT INTO time_off_requests(id,employee_id,start_date,end_date,status,reason) VALUES('memo-leave','QAMEMO',$1,$1,'PENDING','Fictional private reason')", [incidentDate]);
  expect(await readMemo(owner,id,true,db.executor)).toMatchObject({ attendanceBlocked: true });
  expect(await issue(id, { attendanceFingerprint: before?.attendanceFingerprint })).toEqual({ status: 'attendance_hold' });
  await q("UPDATE time_off_requests SET status='DENIED' WHERE id='memo-leave'");
  expect(await issue(id, { attendanceFingerprint: before?.attendanceFingerprint })).toEqual({ status: 'conflict' });
  const clean = await readMemo(owner,id,true,db.executor);
  expect(await issue(id, { attendanceFingerprint: clean?.attendanceFingerprint, verified: false })).toEqual({ status: 'verify_attendance' });
  expect((await issue(id, { attendanceFingerprint: clean?.attendanceFingerprint })).status).toBe('ok');
  await q("UPDATE time_off_requests SET status='APPROVED' WHERE id='memo-leave'");
  expect((await listMemos(owner,'attention',{},db.executor)).rows).toMatchObject([{ id, attendanceChanged: true }]);
  expect(await run(employee,'acknowledge',{ memoId:id,revision:1 })).toEqual({ status: 'attendance_hold' });
  expect((await q("SELECT * FROM time_entries WHERE employee_id='QAMEMO'"))).toEqual([]);
});

it('lets an Owner edit, add and remove templates while preserving copied drafts', async () => {
  const available = await listMemoTemplates(owner,'en',db.executor);
  const spanish = await listMemoTemplates(owner,'es',db.executor);
  expect(available).toHaveLength(5);
  expect(spanish).toHaveLength(5);
  for (const starter of [...available,...spanish]) {
    expect(starter).toMatchObject({ facts:'',nextStep:'',guide:{ facts:expect.any(String),nextStep:expect.any(String) } });
  }
  const sample = available[0];
  const id = (await run(owner,'save',{ ...content, subject:sample.subject })).memoId!;
  const updated = { templateId:sample.id, revision:0, name:'Arrivals', subject:'Updated', category:sample.category, facts:'Use facts', nextStep:'Follow up' };
  expect((await run(owner,'template_save',updated)).status).toBe('ok');
  expect((await run(owner,'template_save',updated)).status).toBe('conflict');
  const customized = (await listMemoTemplates(owner,'es',db.executor)).find(template=>template.id===sample.id);
  expect(customized).toMatchObject({facts:'Use facts',nextStep:'Follow up'});
  expect(customized?.guide).toBeUndefined();
  expect((await run(owner,'template_save',{ ...updated, templateId:undefined, name:'Another template' })).status).toBe('ok');
  expect((await run(owner,'template_delete',{ templateId:sample.id, revision:1 })).status).toBe('ok');
  expect((await listMemoTemplates(owner,'es',db.executor)).map(template=>template.id)).not.toContain(sample.id);
  expect(await readMemo(owner,id,true,db.executor)).toMatchObject({ subject:sample.subject });
  expect(await listMemoTemplates(employee,'en',db.executor)).toEqual([]);
});

it('tracks published attendance and release-ready shift absences that overlap the incident day', async () => {
  await q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('memo-schedule','loc-1',$1,'PUBLISHED','QAOWNER')",[incidentDate]);
  await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('memo-shift','memo-schedule','QAMEMO',$1,'08:00','16:00')",[incidentDate]);
  await q("INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by) VALUES('memo-live',$1,1,'PUBLISH','QAOWNER')",[incidentDate]);
  await q("INSERT INTO schedule_publication_revision_shifts(id,revision_id,source_shift_id,schedule_id,location_id,employee_id,date,start_time,end_time) VALUES('memo-live-shift','memo-live','memo-shift','memo-schedule','loc-1','QAMEMO',$1,'08:00','16:00')",[incidentDate]);
  const id=await draft('attendance');
  const reviewed=await readMemo(owner,id,true,db.executor);
  await q("UPDATE shifts SET start_time='09:00' WHERE id='memo-shift'");
  expect((await readMemo(owner,id,true,db.executor))?.attendanceFingerprint).toBe(reviewed?.attendanceFingerprint);
  expect((await issue(id,{attendanceFingerprint:reviewed?.attendanceFingerprint})).status).toBe('ok');
  await q(`INSERT INTO shift_absence_events(operation_id,command_hash,workspace_id,employee_id,assignment_id,shift_key,location_id,shift_date,starts_at,ends_at,action,notice,reason,actor_id)
    VALUES($1,repeat('b',64),'workspace-fuel','QAMEMO','memo-live-shift','memo-shift','loc-1',$2,'2025-11-24 12:00Z','2025-11-24 20:00Z','RECORD','NONE','Fictional note','QAOWNER')`,
    [randomUUID(),incidentDate]);
  expect((await listMemos(owner,'attention',{},db.executor)).rows).toMatchObject([{id,attendanceChanged:true}]);
  expect(await run(employee,'acknowledge',{memoId:id,revision:1})).toEqual({status:'attendance_hold'});
});
