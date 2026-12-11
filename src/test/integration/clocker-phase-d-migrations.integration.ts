import {readFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {it,expect} from '@rstest/core';
import {createPunchFixture,reviewHistoricalTimeCorrection} from './clocker-punch-fixture';
import {ClockerPunchService} from '../../lib/clocker/punches.server';
import {submitTimeCorrection} from '../../lib/time-corrections/service';
import {readTimecards} from '../../lib/timecards/service';
import {CURRENT_MIGRATIONS} from './local-postgres';
it('D8 upgrades the frozen D2 schema without changing actual punches, breaks, receipts, PINs, credentials or approved corrections',async()=>{
 const f=await createPunchFixture({breaks:true,migrationStage:'phase-d2',companyAccess:true});
 try{
  const proof={employee:{id:'c34-owner',role:'OWNER' as const,firstName:'Owner',lastName:'QA',primaryLocationId:'loc-1'},sessionTokenHash:'a'.repeat(64)};
  // The migration preserves an already established portal account, not an initial operator password.
  await f.q("INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES('c34-a','fictional-existing-hash',false);INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('b',64),'c34-a',clock_timestamp()+interval '1 day')");
  const service=new ClockerPunchService(f.key,f.db.executor),identity=await f.identity();
  for(const action of ['CLOCK_IN','START_BREAK','END_BREAK','CLOCK_OUT'] as const){const view=await service.read(identity.proof),s=view.snapshot;await service.execute(identity.proof,{commandId:randomUUID(),verificationId:view.verificationId,action,expected:{revision:s.revision,timeEntryId:s.entry?.id??null,timeEntryVersion:s.entry?.version??null,breakEntryId:s.break?.id??null,breakEntryVersion:s.break?.version??null},...(action==='START_BREAK'?{breakType:{id:f.breakType!.id,version:f.breakType!.version}}:{})});}
  const employee={...proof,employee:{...proof.employee,id:'c34-a',role:'EMPLOYEE' as const},sessionTokenHash:'b'.repeat(64)};
  const correction=await submitTimeCorrection(employee,{operationId:randomUUID(),kind:'MISSING_ENTRY',locationId:'loc-1',proposedStartAt:'2026-09-28T12:00:00Z',proposedEndAt:'2026-09-28T13:00:00Z',reason:'Fictional preserved D2 adjustment'},f.db.executor);if(correction.status!=='pending')throw Error('Fixture correction');expect((await reviewHistoricalTimeCorrection(f,{operationId:randomUUID(),requestId:correction.requestId,expectedRevision:correction.revision,decision:'APPROVE'})).status).toBe('approved');
  const tables=['employees','employee_credentials','employee_sessions','employee_location_eligibility','employee_clocker_pins','clocker_devices','clocker_device_credentials','time_entries','break_entries','clocker_command_ledger','time_correction_requests','time_correction_adjustments','time_correction_events'];
  const snapshot=async()=>Promise.all(tables.map(table=>f.q(`SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY to_jsonb(t)::text`)));
  const before=await snapshot();
  for(const file of ['0018_timecards.sql','0019_payroll_export_mappings.sql','0020_account_recovery.sql','0021_timecard_reassignment_interlock.sql','0022_timecard_reopen_revision_authority.sql'])await f.q(await readFile('db/migrations/'+file,'utf8'));
  expect(await snapshot()).toEqual(before);
  expect(await f.q('SELECT (SELECT count(*)::int FROM timecard_revisions) AS reviews,(SELECT count(*)::int FROM payroll_export_receipts) AS exports,(SELECT count(*)::int FROM password_recovery_proofs) AS proofs')).toEqual([{reviews:0,exports:0,proofs:0}]);
  const [historical] = await f.q<{source: {entries: unknown[]}}>(`
    SELECT nevora_timecard_source(id,'c34-a','2026-09-28','2026-10-04') AS source
    FROM workspaces WHERE singleton
  `);
  expect(historical.source.entries).toHaveLength(1);
  expect(historical.source.entries[0]).toMatchObject({sourceKind:'ADJUSTMENT',rawStartAt:null});

  // The current reader requires later migrations. The fixture installed these
  // two base migrations early to provision fictional PINs and Company Access.
  const installed = new Set(['0024_schedule_copy_receipts.sql','0038_clocker_pin_operation_reference.sql']);
  const historicalEnd = CURRENT_MIGRATIONS.indexOf('0022_timecard_reopen_revision_authority.sql');
  for (const file of CURRENT_MIGRATIONS.slice(historicalEnd + 1)) {
    if (!installed.has(file)) await f.q(await readFile('db/migrations/'+file,'utf8'));
  }
  expect(await snapshot()).toMatchObject(before);
  const cards=await readTimecards(employee,{startDate:'2026-09-28',endDate:'2026-10-04'},f.db.executor);expect(cards.state).toBe('ready');if(cards.state==='ready'){expect(cards.cards).toHaveLength(1);expect(cards.cards[0].card.recordedNanoseconds).toBe('3600000000000');expect(cards.cards[0].card.entries[0]).toMatchObject({sourceKind:'ADJUSTMENT',rawStartAt:null});}
 }finally{await f.db.dispose();}
});

it('upgrades an existing historical finalized period and retains all revisions after restoring the old command', async () => {
 const historical=await createPunchFixture({migrationStage:'phase-d2'});
 const workspace='workspace-fuel',employeeId='c34-a',actorId='c34-owner';
 const dates=['2026-09-21','2026-09-27'];
 try {
  for (const migration of ['0018_timecards.sql','0019_payroll_export_mappings.sql','0020_account_recovery.sql','0021_timecard_reassignment_interlock.sql']) {
   await historical.q(await readFile('db/migrations/'+migration,'utf8'));
  }
  const [original]=await historical.q<{definition:string}>(`
   SELECT pg_get_functiondef('nevora_timecard_command(uuid,text,text,text,date,date,integer,text,text,text,text)'::regprocedure) AS definition
  `);
  await historical.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
   VALUES('AUDIT-T',$1,'loc-1',$2,'2026-09-22T12:00:00Z','2026-09-22T20:00:00Z','CLOCKED_OUT',1)`,[employeeId,historical.devices[0].device.id]);
  const [source]=await historical.q<{hash:string}>(
   'SELECT md5(nevora_timecard_source($1,$2,$3::date,$4::date)::text) AS hash',[workspace,employeeId,...dates]);
  const revisions=()=>historical.q('SELECT to_jsonb(t) AS row FROM timecard_revisions t ORDER BY revision');
  async function command(action:'APPROVE'|'FINALIZE'|'REOPEN',expectedRevision:number) {
   const id=randomUUID();
   const [row]=await historical.q<{result:{status:string;revision:number}}>(
    'SELECT nevora_timecard_command($1::uuid,$2,$3,$4,$5::date,$6::date,$7,$8,$9,$10,$11) AS result',
    [id,workspace,employeeId,actorId,...dates,expectedRevision,source.hash,action,
     action==='REOPEN'?'Fictional historical correction.':null,createHash('sha256').update(id).digest('hex')]);
   return row.result;
  }
  expect(await command('APPROVE',0)).toMatchObject({status:'approved',revision:1});
  expect(await command('FINALIZE',1)).toMatchObject({status:'finalized',revision:2});
  const before=await revisions();
  await historical.q('UPDATE employees SET first_name=$1 WHERE id=$2',['Renamed',employeeId]);
  await expect(command('REOPEN',2)).rejects.toThrow('nevora_timecard_CONFLICT');
  expect(await revisions()).toEqual(before);

  await historical.q(await readFile('db/migrations/0022_timecard_reopen_revision_authority.sql','utf8'));
  expect(await revisions()).toEqual(before);
  expect(await command('REOPEN',2)).toMatchObject({status:'reopened',revision:3});
  const retained=await revisions();
  expect(retained.slice(0,2)).toEqual(before);
  expect(retained).toHaveLength(3);
  await historical.q(original.definition);
  expect(await revisions()).toEqual(retained);
 } finally {
  await historical.db.dispose();
 }
});
