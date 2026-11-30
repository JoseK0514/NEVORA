import {rs,beforeAll,afterAll,expect,it} from '@rstest/core';
rs.mock('server-only',()=>({}));
import {randomUUID} from 'node:crypto';
import {createDisposableExchangeDatabase} from './local-postgres';
import {seedShiftChanges,proof,publishFixtureWeek} from './shift-change-fixture';
import {reviewedFixtureSource} from './shift-change-api';
import {executeShiftChange} from '../../lib/data/shift-changes';
import {readAbsenceCheck} from '../../lib/timecards/absence-check.server';
let db:Awaited<ReturnType<typeof createDisposableExchangeDatabase>>;
const q=(text:string,values:readonly unknown[]=[])=>db.executor.query<Record<string,unknown>>({text,values});
let requestId:string,assignmentId:string;
const selection=()=>({employeeId:'e1',assignmentId,locationId:'loc-1',startDate:'2026-09-21',endDate:'2026-09-27'});
beforeAll(async()=>{
 db=await createDisposableExchangeDatabase({mode:'current-runtime'});await seedShiftChanges(db.executor,{companyAccess:true});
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
