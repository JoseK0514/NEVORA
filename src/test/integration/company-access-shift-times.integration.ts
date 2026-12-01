import {it,expect,rs} from '@rstest/core';
import {randomUUID} from 'node:crypto';
import {companyAccessFixture} from './company-access-fixture';
import {readOwnerOperationalScope,assignOperationalScope,isOperationalAuthorizationError} from '../../lib/company-access/operational-scope.server';
import {isManagementAuthorizationError} from '../../lib/data/management-session';
import {saveShiftTime,saveShiftTimes} from '../../lib/data/schedule-health';
rs.mock('server-only',()=>({}));

type Row={day_of_week:number;start_time:string;end_time:string;minimum_staff:number|null};
const rows=async(f:Awaited<ReturnType<typeof companyAccessFixture>>,location='loc-2')=>
 (await f.q<Row>("SELECT day_of_week,to_char(start_time,'HH24:MI') AS start_time,to_char(end_time,'HH24:MI') AS end_time,minimum_staff FROM location_coverage_windows WHERE location_id=$1 ORDER BY start_time,day_of_week",[location]))
  .map(r=>`${r.day_of_week} ${r.start_time}-${r.end_time} x${r.minimum_staff}`);

/** Shift times (Jose, Nov 29, 2026): one shift time saved across its days in one transaction, with the same company
 * authority as a single coverage window. */
it('adds, edits, refuses a duplicate, keeps position needs and removes a shift time across its days',async()=>{
 const f=await companyAccessFixture();
 try{
  const save=(input:Omit<Parameters<typeof saveShiftTime>[0],'actorEmployeeId'|'proof'|'locationId'>&{locationId?:string})=>
   saveShiftTime({locationId:'loc-2',...input,actorEmployeeId:f.owner.employee.id,proof:f.owner},f.db.executor);
  // Jose's example: 6:00 AM – 2:30 PM with two people, every day, in one save.
  await save({startTime:'06:00',endTime:'14:30',minimumStaff:2,days:[1,2,3,4,5,6,0]});
  expect(await rows(f)).toEqual([0,1,2,3,4,5,6].map(d=>`${d} 06:00-14:30 x2`));
  // Saving the same hours again updates the people, never adds a second row for a day.
  await save({startTime:'06:00',endTime:'14:30',minimumStaff:3,days:[1,2]});
  expect((await rows(f)).filter(r=>r.endsWith('x3'))).toEqual(['1 06:00-14:30 x3','2 06:00-14:30 x3']);
  expect(await rows(f)).toHaveLength(7);
  // A position need on Monday survives an edit that keeps Monday.
  await f.q(`INSERT INTO positions(id,workspace_id,name) SELECT 'st-p',id,'Shift time position' FROM workspaces WHERE singleton`);
  await f.q(`INSERT INTO coverage_window_position_requirements SELECT id,'st-p',1 FROM location_coverage_windows WHERE location_id='loc-2' AND day_of_week=1`);
  await save({previous:{startTime:'06:00',endTime:'14:30'},startTime:'06:00',endTime:'14:00',minimumStaff:2,days:[1,2,3,4,5,6]});
  expect(await rows(f)).toEqual([1,2,3,4,5,6].map(d=>`${d} 06:00-14:00 x2`));
  expect(await f.q("SELECT count(*)::int AS n FROM coverage_window_position_requirements r JOIN location_coverage_windows w ON w.id=r.coverage_window_id WHERE w.location_id='loc-2' AND w.day_of_week=1")).toEqual([{n:1}]);
  // The afternoon shift, then an edit onto the morning's exact hours on a shared day is refused and changes nothing.
  await save({startTime:'14:30',endTime:'20:00',minimumStaff:2,days:[1,2]});
  const before=await rows(f);
  await expect(save({previous:{startTime:'14:30',endTime:'20:00'},startTime:'06:00',endTime:'14:00',minimumStaff:2,days:[1,2]})).rejects.toMatchObject({code:'23505'});
  expect(await rows(f)).toEqual(before);
  // Invalid hours and an empty new shift time are refused before any write.
  await expect(save({startTime:'14:00',endTime:'09:00',minimumStaff:1,days:[1]})).rejects.toThrow('Enter a valid coverage period');
  await expect(save({startTime:'09:00',endTime:'17:00',minimumStaff:1,days:[]})).rejects.toThrow('Enter a valid coverage period');
  await expect(save({startTime:'09:00',endTime:'17:00',minimumStaff:0,days:[1]})).rejects.toThrow('Enter a valid coverage period');
  // Removing the afternoon removes only its rows.
  await save({previous:{startTime:'14:30',endTime:'20:00'},startTime:'14:30',endTime:'20:00',minimumStaff:2,days:[]});
  expect(await rows(f)).toEqual([1,2,3,4,5,6].map(d=>`${d} 06:00-14:00 x2`));
  // A Manager limited to one location has no company authority here, and nothing changes.
  const view=await readOwnerOperationalScope(f.owner,'manager',f.db.executor);if(view.state!=='ready')throw Error('Owner context');const c=view.data.current;
  expect((await assignOperationalScope(f.owner,'manager',{action:'ASSIGN',operationId:randomUUID(),expectedEmployeeVersion:c.employeeUpdatedAt,expectedRoleGeneration:c.roleGeneration,expectedScopeRevision:c.scopeRevision,scope:{mode:'LOCATIONS',locationIds:['loc-1']}},f.db.executor)).state).toBe('saved');
  const denied=await saveShiftTime({locationId:'loc-2',startTime:'15:00',endTime:'21:00',minimumStaff:1,days:[1],actorEmployeeId:f.manager.employee.id,proof:f.manager},f.db.executor).catch((error:unknown)=>error);
  expect(isOperationalAuthorizationError(denied)||isManagementAuthorizationError(denied)).toBe(true);
  expect(await rows(f)).toEqual([1,2,3,4,5,6].map(d=>`${d} 06:00-14:00 x2`));
 }finally{await f.db.dispose();}
});

it('rolls back every copied shift time when the second insert fails, then retries without duplicates',async()=>{
 const f=await companyAccessFixture();
 try{
  const shifts=[{startTime:'06:00',endTime:'14:00',minimumStaff:2,days:[1,2]},
   {startTime:'14:00',endTime:'22:00',minimumStaff:3,days:[1,2]}];
  const copy=()=>saveShiftTimes({shifts,locationId:'loc-2',actorEmployeeId:'owner',proof:f.owner},f.db.executor);
  await f.q(`CREATE FUNCTION fail_second_copy() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
   IF NEW.location_id='loc-2' AND NEW.start_time=time '14:00' THEN RAISE EXCEPTION 'fixture second copy failure'; END IF; RETURN NEW; END $$;
   CREATE TRIGGER fail_second_copy BEFORE INSERT ON location_coverage_windows FOR EACH ROW EXECUTE FUNCTION fail_second_copy()`);
  await expect(copy()).rejects.toThrow('fixture second copy failure');
  expect(await rows(f)).toEqual([]);
  await f.q('DROP TRIGGER fail_second_copy ON location_coverage_windows');
  await copy();await copy();
  expect(await rows(f)).toEqual(['1 06:00-14:00 x2','2 06:00-14:00 x2','1 14:00-22:00 x3','2 14:00-22:00 x3']);
 }finally{await f.db.dispose();}
});
