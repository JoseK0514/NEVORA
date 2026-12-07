import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
import {createPunchFixture} from './clocker-punch-fixture';
import type {SessionMutationProof} from '../../lib/shift-changes/types';
rs.mock('next/headers',()=>({cookies:async()=>({set:rs.fn()})}));
rs.mock('../../lib/data/notification-transactions',()=>({...rs.requireActual<typeof import('../../lib/data/notification-transactions')>('../../lib/data/notification-transactions'),neonNotificationExecutor:()=>f.db.executor}));
import {readShiftCoworkers} from '../../lib/data/employee-shift-coworkers.server';

// Coworkers on Home's next shift (Phase 1, Dec 6, 2026), on an owned, disposable PostgreSQL with fictional people.
let f:Awaited<ReturnType<typeof createPunchFixture>>;
const avery:SessionMutationProof={employee:{id:'c34-a',role:'EMPLOYEE',firstName:'Avery',lastName:'QA',primaryLocationId:'loc-1'},sessionTokenHash:'b'.repeat(64)};
const owner:SessionMutationProof={employee:{id:'c34-owner',role:'OWNER',firstName:'Owner',lastName:'QA',primaryLocationId:'loc-1'},sessionTokenHash:'a'.repeat(64)};

beforeEach(async()=>{
 f=await createPunchFixture({companyAccess:true});
 await f.q(`INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('b',64),'c34-a',now()+interval '1 day');
  INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id,active) VALUES
   ('cw-c','Casey','Rivera Soto','558','EMPLOYEE','loc-1',true),('cw-d','Dana','Gone','559','EMPLOYEE','loc-1',false),('cw-e','Emery','Plaza','560','EMPLOYEE','loc-2',true);
  INSERT INTO employee_location_eligibility(employee_id,location_id) VALUES('cw-c','loc-1'),('cw-d','loc-1'),('cw-e','loc-2');
  INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES
   ('cw-loc1','loc-1','2026-12-07','PUBLISHED','c34-owner'),('cw-loc2','loc-2','2026-12-07','PUBLISHED','c34-owner'),('cw-draft','loc-1','2026-12-14','DRAFT','c34-owner');
  INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES
   ('mine','cw-loc1','c34-a','2026-12-08','09:00','17:00'),
   ('blair','cw-loc1','c34-b','2026-12-08','12:00','20:00'),
   ('casey-night','cw-loc1','cw-c','2026-12-07','22:00','10:00'),
   ('casey-after','cw-loc1','cw-c','2026-12-08','17:00','22:00'),
   ('dana','cw-loc1','cw-d','2026-12-08','09:00','17:00'),
   ('emery','cw-loc2','cw-e','2026-12-08','09:00','17:00'),
   ('blair-other-day','cw-loc1','c34-b','2026-12-10','09:00','17:00'),
   ('mine-draft','cw-draft','c34-a','2026-12-15','09:00','17:00'),
   ('blair-draft','cw-draft','c34-b','2026-12-15','09:00','17:00')`);
});
afterEach(async()=>{await f?.db.dispose();});

it('lists the people at the same place whose published shifts overlap, by short name', async()=>{
 expect(await readShiftCoworkers(avery,'mine',f.db.executor)).toEqual({state:'ready',more:false,coworkers:[
  // Casey's overnight shift from the day before runs into Avery's; the shift that starts as Avery's ends doesn't count.
  {name:'Casey S.',startTime:'22:00',endTime:'10:00',positionName:null},
  {name:'Blair Q.',startTime:'12:00',endTime:'20:00',positionName:null},
 ]});
});

it('reads only the person’s own published shifts, and nothing for other roles', async()=>{
 expect(await readShiftCoworkers(avery,'blair',f.db.executor)).toEqual({state:'not_found'});
 expect(await readShiftCoworkers(avery,'mine-draft',f.db.executor)).toEqual({state:'not_found'});
 expect(await readShiftCoworkers(avery,'no-such-shift',f.db.executor)).toEqual({state:'not_found'});
 expect(await readShiftCoworkers(owner,'mine',f.db.executor)).toEqual({state:'not_found'});
});

it('says nobody when nobody else works then, and returns no names after sign-out', async()=>{
 await f.q(`UPDATE shifts SET end_time='12:00' WHERE id='mine'; DELETE FROM shifts WHERE id='casey-night'`);
 expect(await readShiftCoworkers(avery,'mine',f.db.executor)).toEqual({state:'ready',more:false,coworkers:[]});
 await f.q(`DELETE FROM employee_sessions WHERE employee_id='c34-a'`);
 expect(await readShiftCoworkers(avery,'mine',f.db.executor)).toEqual({state:'unavailable'});
});
