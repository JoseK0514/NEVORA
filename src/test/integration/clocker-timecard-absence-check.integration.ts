import {rs,beforeAll,afterAll,expect,it} from '@rstest/core';
rs.mock('server-only',()=>({}));
import {randomUUID} from 'node:crypto';
import {createDisposableFoundationDatabase} from './local-postgres';
import {seedShiftChanges,proof,publishFixtureWeek} from './shift-change-fixture';
import {reviewedFixtureSource} from './shift-change-api';
import {executeShiftChange} from '../../lib/data/shift-changes';
import {readAbsenceCheck} from '../../lib/timecards/absence-check.server';
let db:Awaited<ReturnType<typeof createDisposableFoundationDatabase>>;
const q=(text:string,values:readonly unknown[]=[])=>db.executor.query<Record<string,unknown>>({text,values});
let requestId:string,assignmentId:string;
const selection=()=>({employeeId:'e1',assignmentId,locationId:'loc-1',startDate:'2026-09-21',endDate:'2026-09-27'});
beforeAll(async()=>{
 db=await createDisposableFoundationDatabase({mode:'current-runtime'});await seedShiftChanges(db.executor,{companyAccess:true});
 await q("UPDATE schedules SET week_start='2026-09-21' WHERE id='schedule'");
 await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('absence-read','schedule','e1','2026-09-22','08:00','16:00')");
 await q("INSERT INTO schedule_publication_revisions(id,week_start,revision_number,source_type,created_by) VALUES('absence-initial','2026-09-21',1,'PUBLISH','owner')");
 await publishFixtureWeek(db.executor,'2026-09-21');
 assignmentId=String((await q("SELECT p.id FROM schedule_publication_revision_shifts p JOIN schedule_publication_revisions r ON r.id=p.revision_id WHERE p.source_shift_id='absence-read' ORDER BY r.revision_number DESC LIMIT 1"))[0].id);
});
afterAll(async()=>{await db?.dispose();});
it('current unresolved assignment with no report has no link; legacy and wrong identity fail closed',async()=>{
 expect(await readAbsenceCheck(proof('owner'),selection(),db.executor)).toMatchObject({state:'ready',requestId:null});
 for(const change of [{employeeId:'e2'},{locationId:'loc-2'},{assignmentId:'absence-read'},{assignmentId:'legacy:absence-read'},{startDate:'2026-09-28',endDate:'2026-10-04'}])expect(await readAbsenceCheck(proof('owner'),{...selection(),...change},db.executor)).toEqual({state:'stale'});
});
it('links only the exact pending report and writes no domain state during a read',async()=>{
 const created=await executeShiftChange(proof('e1'),{kind:'SUBMIT_CALLOUT',operationId:randomUUID(),...await reviewedFixtureSource(db.executor,'absence-read'),reasonCode:'ILLNESS'},db.executor);
 expect(created.status).toBe('pending');if(created.status!=='pending')throw Error('Fixture report absent');requestId=created.requestId;
 const snapshot=()=>q("SELECT (SELECT count(*) FROM shift_change_events) AS events,(SELECT count(*) FROM shift_change_operations) AS operations,(SELECT count(*) FROM schedule_publication_revisions) AS publications,(SELECT count(*) FROM timecard_revisions) AS reviews,(SELECT count(*) FROM shift_callouts) AS callouts");
 const before=await snapshot();expect(await readAbsenceCheck(proof('owner'),selection(),db.executor)).toMatchObject({state:'ready',requestId});expect(await snapshot()).toEqual(before);
});
it('does not expose a pending link after live terms drift or an employee loses authority',async()=>{
 await q("UPDATE shifts SET end_time='17:00' WHERE id='absence-read'");
 expect(await readAbsenceCheck(proof('owner'),selection(),db.executor)).toMatchObject({state:'ready',requestId:null});
 await expect(readAbsenceCheck(proof('e1'),selection(),db.executor)).rejects.toThrow();
 await q("UPDATE shifts SET end_time='16:00' WHERE id='absence-read'");
 // Terms revision changed even though wall-clock values returned to their original values.
 expect(await readAbsenceCheck(proof('owner'),selection(),db.executor)).toMatchObject({state:'ready',requestId:null});
});
it('resolves a genuine no-revision legacy outcome without a permanent refresh loop',async()=>{
 await q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('older-schedule','loc-1','2026-09-14','PUBLISHED','owner')");
 await q("INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('older-shift','older-schedule','e1','2026-09-15','08:00','16:00')");
 const older={employeeId:'e1',assignmentId:'legacy:older-shift',locationId:'loc-1',startDate:'2026-09-14',endDate:'2026-09-20'};
 expect(await q("SELECT id FROM schedule_publication_revisions WHERE week_start='2026-09-14'")).toEqual([]);
 expect(await readAbsenceCheck(proof('owner'),older,db.executor)).toEqual({state:'stale'});
 await q("UPDATE shifts SET legacy_is_published=true WHERE id='older-shift'");
 expect(await readAbsenceCheck(proof('owner'),older,db.executor)).toMatchObject({state:'ready',requestId:null});
 const {readShiftChangeTerms}=await import('../../lib/data/shift-change-snapshot');
 const terms=await readShiftChangeTerms(proof('e1'),'older-shift',undefined,db.executor);
 if(!terms)throw Error('Missing exact legacy fixture terms');
 const id=randomUUID();
 await q("INSERT INTO shift_callouts(id,shift_id,employee_id,reason_code,status,legacy_manual,assignment_episode_id,source_terms) VALUES($1,'older-shift','e1','ILLNESS','PENDING',false,$2,$3)",[id,terms.source.assignmentEpisodeId,JSON.stringify(terms.source)]);
 expect(await readAbsenceCheck(proof('owner'),older,db.executor)).toMatchObject({state:'ready',requestId:id});
 expect(await q("SELECT id FROM schedule_publication_revisions WHERE week_start='2026-09-14'")).toEqual([]);
 for(const change of [{assignmentId:'legacy:other-shift'},{employeeId:'e2'},{locationId:'loc-2'}])expect(await readAbsenceCheck(proof('owner'),{...older,...change},db.executor)).toEqual({state:'stale'});
 await q("UPDATE shift_callouts SET legacy_manual=true WHERE id=$1",[id]);
 expect(await readAbsenceCheck(proof('owner'),older,db.executor)).toEqual({state:'older'});
});
