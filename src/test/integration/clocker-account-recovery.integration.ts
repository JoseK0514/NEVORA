import {beforeEach,afterEach,it,expect,rs} from '@rstest/core';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {Client} from 'pg';
import {createPunchFixture} from './clocker-punch-fixture';
import {changeOwnPassword,issueInitialPasswordReplacement,issueAssistedRecovery,requestPasswordRecovery,resetPasswordWithProof} from '../../lib/auth/recovery.server';
import {parseEmployeeContact} from '../../lib/employee-contact';
import {hashPassword,verifyPassword} from '../../lib/auth/password';
import type {SessionMutationProof} from '../../lib/shift-changes/types';
rs.mock('next/headers',()=>({cookies:async()=>({set:rs.fn()})}));
rs.mock('../../lib/data/notification-transactions', ()=>({...rs.requireActual<typeof import('../../lib/data/notification-transactions')>('../../lib/data/notification-transactions'),neonNotificationExecutor:()=>f.db.executor}));
import {ClockerPunchService} from '../../lib/clocker/punches.server';
import {submitTimeCorrection,reviewTimeCorrection} from '../../lib/time-corrections/service';
import {createSession} from '../../lib/auth/session';
import {cancelOwnEmployeeContactEmail,confirmEmployeeContactEmail,readEmployeeProfile,readOwnEmployeeContact,saveOwnEmployeeContact} from '../../lib/data/employee-profile.server';
let f:Awaited<ReturnType<typeof createPunchFixture>>;
const owner:SessionMutationProof={employee:{id:'c34-owner',role:'OWNER',firstName:'Owner',lastName:'QA',primaryLocationId:'loc-1'},sessionTokenHash:'a'.repeat(64)};
beforeEach(async()=>{f=await createPunchFixture({breaks:true,companyAccess:true});const old=await hashPassword('Fictional previous password');await f.q('INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) SELECT id,$1,false FROM employees',[old]);await f.q("UPDATE employees SET email='avery@example.invalid' WHERE id='c34-a'; INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('b',64),'c34-a',now()+interval '1 day'),(repeat('c',64),'c34-a',now()+interval '1 day'); INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('UX1-S','loc-1','2030-10-07','DRAFT','c34-owner'); INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES('UX1-D','UX1-S','c34-a','2030-10-07','08:00','12:00');");});
afterEach(async()=>{await f?.db.dispose();});
async function issued(){const r=await issueAssistedRecovery(owner,'c34-a','Verified in person using established workplace process.',f.db.executor);if(r.state!=='issued')throw Error('Fixture proof not issued');return r;}
it.each([['twelve chars','too_short'],['qwertyuiopasdfgh','breached'],['quiet '.repeat(205),'too_long']] as const)('PB-026 refuses %s without consuming the reset proof or changing sessions',async(password,passwordReason)=>{
 const p=await issued(),before=await f.q("SELECT password_hash FROM employee_credentials WHERE employee_id='c34-a'");
 expect(await resetPasswordWithProof(p.proof,password,f.db.executor)).toEqual({state:'invalid',passwordReason});
 expect(await f.q("SELECT password_hash FROM employee_credentials WHERE employee_id='c34-a'")).toEqual(before);
 expect((await f.q('SELECT used_at FROM password_recovery_proofs WHERE token_hash=$1',[createHash('sha256').update(p.proof).digest('hex')]))[0].used_at).toBeNull();
 expect((await f.q('SELECT count(*)::int AS n FROM employee_sessions'))[0].n).toBe(3);
 expect(await resetPasswordWithProof(p.proof,'quiet meadows under winter skies',f.db.executor)).toEqual({state:'reset'});
});
it('PB-026 checks the proof-bound company name and reveals no policy context for an expired proof',async()=>{
 await f.q("UPDATE workspaces SET name='North Harbor Foods',updated_at=clock_timestamp() WHERE singleton");
 const p=await issued();expect(await resetPasswordWithProof(p.proof,'NorthHarborFoods2026!',f.db.executor)).toEqual({state:'invalid',passwordReason:'company_name'});
 await f.q("UPDATE password_recovery_proofs SET created_at=clock_timestamp()-interval '16 minutes',expires_at=clock_timestamp()-interval '1 minute' WHERE token_hash=$1",[createHash('sha256').update(p.proof).digest('hex')]);
 expect(await resetPasswordWithProof(p.proof,'NorthHarborFoods2026!',f.db.executor)).toEqual({state:'invalid'});
});
it('PB-022 delivers the actual issued expiry and canonical company/name to the registered-channel renderer',async()=>{
 const send=rs.fn();await requestPasswordRecovery('c34-a','avery@example.invalid',{send},f.db.executor);
 const [issuedRow]=await f.q<{expiresAt:string}>('SELECT expires_at::text AS "expiresAt" FROM password_recovery_proofs');
 const [company]=await f.q<{name:string}>('SELECT name FROM workspaces WHERE singleton');
 expect(send.mock.calls[0][2]).toMatchObject({companyName:company.name,firstName:'Avery',expiresAt:issuedRow.expiresAt});
});
it('UX-01 stores only a hashed expiring proof and validates the registered channel without enumeration',async()=>{
 const send=rs.fn();await requestPasswordRecovery('c34-a','avery@example.invalid',{send},f.db.executor);expect(send).toHaveBeenCalledOnce();const token=send.mock.calls[0][1];expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
 const rows=await f.q('SELECT token_hash,expires_at-created_at AS lifetime,used_at FROM password_recovery_proofs');expect(rows).toHaveLength(1);expect(rows[0].token_hash).toBe(createHash('sha256').update(token).digest('hex'));expect(JSON.stringify(rows)).not.toContain(token);expect(rows[0].used_at).toBeNull();
 await requestPasswordRecovery('unknown','avery@example.invalid',{send},f.db.executor);await requestPasswordRecovery('c34-a','wrong@example.invalid',{send},f.db.executor);await requestPasswordRecovery('c34-a','avery@example.invalid',null,f.db.executor);expect(send).toHaveBeenCalledOnce();
});
it('UX-01 per-account and global limits apply without changing credentials or locking accounts',async()=>{
 const send=rs.fn();for(let i=0;i<5;i++)await requestPasswordRecovery('c34-a','avery@example.invalid',{send},f.db.executor);expect(send).toHaveBeenCalledTimes(3);
 await f.q("UPDATE password_recovery_limits SET attempts=300 WHERE scope='global'");await requestPasswordRecovery('c34-b','blair@example.invalid',{send},f.db.executor);expect(send).toHaveBeenCalledTimes(3);expect((await f.q('SELECT count(*)::int AS n FROM employee_sessions'))[0].n).toBe(3);
});
it('UX-01 resets credentials once, invalidates every portal session and preserves unrelated account/work data and Clocker PINs',async()=>{
 const service=new ClockerPunchService(f.key,f.db.executor),identity=await f.identity();
 for(const action of ['CLOCK_IN','START_BREAK','END_BREAK','CLOCK_OUT'] as const){const view=await service.read(identity.proof),s=view.snapshot;await service.execute(identity.proof,{commandId:randomUUID(),verificationId:view.verificationId,action,expected:{revision:s.revision,timeEntryId:s.entry?.id??null,timeEntryVersion:s.entry?.version??null,breakEntryId:s.break?.id??null,breakEntryVersion:s.break?.version??null},...(action==='START_BREAK'?{breakType:{id:f.breakType!.id,version:f.breakType!.version}}:{})});}
 const employee={...owner,employee:{...owner.employee,id:'c34-a',role:'EMPLOYEE' as const},sessionTokenHash:'b'.repeat(64)};
 const correction=await submitTimeCorrection(employee,{operationId:randomUUID(),kind:'MISSING_ENTRY',locationId:'loc-1',proposedStartAt:'2026-09-28T12:00:00Z',proposedEndAt:'2026-09-28T13:00:00Z',reason:'Fictional historical correction preservation'},f.db.executor);if(correction.status!=='pending')throw Error('Fixture correction');expect((await reviewTimeCorrection(owner,{operationId:randomUUID(),requestId:correction.requestId,expectedRevision:correction.revision,decision:'APPROVE'},f.db.executor)).status).toBe('approved');
 const snapshot=()=>f.q("SELECT (SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM employees e) AS employees,(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM shifts s) AS shifts,(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM schedules s) AS schedules,(SELECT jsonb_agg(to_jsonb(s) ORDER BY employee_id,location_id) FROM employee_location_eligibility s) AS eligibility,(SELECT jsonb_agg(to_jsonb(s) ORDER BY employee_id) FROM employee_clocker_pins s) AS pins,(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM time_entries s) AS punches,(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM break_entries s) AS breaks,(SELECT jsonb_agg(to_jsonb(s) ORDER BY command_id) FROM clocker_command_ledger s) AS receipts,(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM time_correction_requests s) AS corrections,(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM time_correction_adjustments s) AS adjustments,(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM time_correction_events s) AS correction_events");
 const before=await snapshot(),proof=await issued();expect(await resetPasswordWithProof(proof.proof,'Fictional NEW password',f.db.executor)).toEqual({state:'reset'});expect(await snapshot()).toEqual(before);
 expect(await f.q("SELECT count(*)::int AS n FROM employee_sessions WHERE employee_id='c34-a'")).toEqual([{n:0}]);expect(await f.q("SELECT count(*)::int AS n FROM employee_sessions WHERE employee_id='c34-owner'")).toEqual([{n:1}]);
 const credential=(await f.q<{password_hash:string}>("SELECT password_hash FROM employee_credentials WHERE employee_id='c34-a'"))[0];expect(await verifyPassword('Fictional NEW password',credential.password_hash)).toBe(true);expect(await verifyPassword('Fictional previous password',credential.password_hash)).toBe(false);
 expect(await resetPasswordWithProof(proof.proof,'Another NEW password',f.db.executor)).toEqual({state:'invalid'});
});
it('UX-01 concurrent use has one winner and no second credential replacement',async()=>{const p=await issued();const outcomes=await Promise.all([resetPasswordWithProof(p.proof,'Fictional password ONE',f.db.executor),resetPasswordWithProof(p.proof,'Fictional password TWO',f.db.executor)]);expect(outcomes.filter(x=>x.state==='reset')).toHaveLength(1);expect(outcomes.filter(x=>x.state==='invalid')).toHaveLength(1);});
it('UX-01 expired, retired, inactive or credential/profile-changed proof cannot reset',async()=>{
 let p=await issued();await f.q("UPDATE password_recovery_proofs SET created_at=clock_timestamp()-interval '16 minutes',expires_at=clock_timestamp()-interval '1 minute' WHERE token_hash=$1",[createHash('sha256').update(p.proof).digest('hex')]);expect((await resetPasswordWithProof(p.proof,'Fictional new password',f.db.executor)).state).toBe('invalid');
 p=await issued();const newer=await issued();expect((await resetPasswordWithProof(p.proof,'Fictional new password',f.db.executor)).state).toBe('invalid');await f.q("UPDATE employees SET active=false WHERE id='c34-a'");expect((await resetPasswordWithProof(newer.proof,'Fictional new password',f.db.executor)).state).toBe('invalid');
});
it('UX-01 a channel/profile change invalidates previously issued proof without replacing account data',async()=>{const p=await issued();await f.q("UPDATE employees SET email='changed@example.invalid',updated_at=clock_timestamp() WHERE id='c34-a'");expect((await resetPasswordWithProof(p.proof,'Fictional new password',f.db.executor)).state).toBe('invalid');});
it('UX-01 assisted recovery requires current authority, independent verification record and existing Owner hierarchy',async()=>{
 expect(await issueAssistedRecovery(owner,'c34-owner','Verified established process',f.db.executor)).toEqual({state:'unavailable'});expect(await issueAssistedRecovery(owner,'c34-a','short',f.db.executor)).toEqual({state:'unavailable'});
 await f.q("UPDATE employees SET role='MANAGER' WHERE id='c34-owner'; UPDATE employees SET role='OWNER' WHERE id='c34-b'");expect(await issueAssistedRecovery({...owner,employee:{...owner.employee,role:'MANAGER'}},'c34-b','Verified established process',f.db.executor)).toEqual({state:'unavailable'});
 await f.q("DELETE FROM employee_sessions WHERE employee_id='c34-owner'");expect(await issueAssistedRecovery(owner,'c34-a','Verified established process',f.db.executor)).toEqual({state:'unavailable'});
});
it('UX-01 invalid/oversized inputs and missing schema do not expose account data',async()=>{expect((await resetPasswordWithProof('invalid','password',f.db.executor)).state).toBe('invalid');const p=await issued();expect((await resetPasswordWithProof(p.proof,'x'.repeat(1025),f.db.executor)).state).toBe('invalid');await f.q('DROP TABLE password_recovery_proofs');expect((await resetPasswordWithProof(p.proof,'Fictional new password',f.db.executor)).state).toBe('unavailable');});
it('UX-01 a previously reviewed login cannot create a new session after reset',async()=>{
 const [old]=await f.q<{updated_at:string;password_hash:string;password_updated_at:string}>("SELECT e.updated_at::text,c.password_hash,c.password_updated_at::text FROM employees e JOIN employee_credentials c ON c.employee_id=e.id WHERE e.id='c34-a'");const p=await issued();expect((await resetPasswordWithProof(p.proof,'Fictional new password',f.db.executor)).state).toBe('reset');
 await expect(createSession('c34-a',old)).rejects.toThrow('session_login_changed');expect(await f.q("SELECT count(*)::int AS n FROM employee_sessions WHERE employee_id='c34-a'")).toEqual([{n:0}]);
 const [current]=await f.q<typeof old>("SELECT e.updated_at::text,c.password_hash,c.password_updated_at::text FROM employees e JOIN employee_credentials c ON c.employee_id=e.id WHERE e.id='c34-a'");await createSession('c34-a',current);expect(await f.q("SELECT count(*)::int AS n FROM employee_sessions WHERE employee_id='c34-a'")).toEqual([{n:1}]);
});
it('UX-01 reset detaches push material and cancels pending deliveries while preserving the installation tombstone',async()=>{
 await f.q("INSERT INTO push_subscriptions(id,employee_id,installation_hash,environment,endpoint_fingerprint,encrypted_material,generation,session_hash,status) VALUES('UX1-P','c34-a','fictional-installation','test','fictional-endpoint','fictional-ciphertext','old-generation',repeat('b',64),'active')");
 await f.q("INSERT INTO notifications(id,employee_id,type,title,body) VALUES('UX1-N','c34-a','TEST','Fictional','Fictional')");
 await f.q("INSERT INTO push_deliveries(id,notification_id,subscription_id,generation,status,next_attempt_at,expires_at) VALUES('UX1-D','UX1-N','UX1-P','old-generation','queued',clock_timestamp(),clock_timestamp()+interval '1 hour')");
 const p=await issued();expect((await resetPasswordWithProof(p.proof,'Fictional new password',f.db.executor)).state).toBe('reset');
 expect(await f.q("SELECT status,encrypted_material,generation<>'old-generation' AS rotated,installation_hash FROM push_subscriptions WHERE id='UX1-P'")).toEqual([{status:'detached',encrypted_material:null,rotated:true,installation_hash:'fictional-installation'}]);expect(await f.q("SELECT status FROM push_deliveries WHERE id='UX1-D'")).toEqual([{status:'cancelled'}]);
});
it('P1 requests that match no account and email use up no budget, so nobody can be locked out of self-recovery',async()=>{
 const send=rs.fn();for(let i=0;i<12;i++)await requestPasswordRecovery('c34-a','wrong@example.invalid',{send},f.db.executor);
 for(let i=0;i<12;i++)await requestPasswordRecovery(`unknown-${i}`,'avery@example.invalid',{send},f.db.executor);
 expect(await f.q('SELECT count(*)::int AS n FROM password_recovery_limits')).toEqual([{n:0}]);
 await requestPasswordRecovery('c34-a','avery@example.invalid',{send},f.db.executor);expect(send).toHaveBeenCalledOnce();
});
it('P1 random reset codes use up no budget; a real code still resets and the person is told by email',async()=>{
 for(let i=0;i<30;i++)expect(await resetPasswordWithProof(randomBytes(32).toString('base64url'),'Fictional new password',f.db.executor)).toEqual({state:'invalid'});
 expect(await f.q('SELECT count(*)::int AS n FROM password_recovery_limits')).toEqual([{n:0}]);
 const notifyReset=rs.fn(async()=>{}),p=await issued();
 expect(await resetPasswordWithProof(p.proof,'Fictional NEW password',f.db.executor,{send:rs.fn(),notifyReset})).toEqual({state:'reset'});
 expect(notifyReset).toHaveBeenCalledExactlyOnceWith('avery@example.invalid',{companyName:'Fuel Coffee Drive',firstName:'Avery',timeZone:'America/Puerto_Rico'});
});
it('P1 a failed notice never undoes the reset, and a person without an email is simply not emailed',async()=>{
 const failing=rs.fn(async()=>{throw Error('fictional mail outage');});let p=await issued();
 expect(await resetPasswordWithProof(p.proof,'Fictional NEW password',f.db.executor,{send:rs.fn(),notifyReset:failing})).toEqual({state:'reset'});expect(failing).toHaveBeenCalledOnce();
 await f.q("UPDATE employees SET email=NULL WHERE id='c34-a'");const quiet=rs.fn(async()=>{});p=await issued();
 expect(await resetPasswordWithProof(p.proof,'Fictional newer password',f.db.executor,{send:rs.fn(),notifyReset:quiet})).toEqual({state:'reset'});expect(quiet).not.toHaveBeenCalled();
});

async function initialReplacement(){
 await f.q("UPDATE employee_credentials SET must_change_password=true WHERE employee_id='c34-a'");
 const [reviewed]=await f.q<{updated_at:string;password_hash:string;password_updated_at:string}>("SELECT e.updated_at::text,c.password_hash,c.password_updated_at::text FROM employees e JOIN employee_credentials c ON c.employee_id=e.id WHERE e.id='c34-a'");
 return {reviewed,issued:await issueInitialPasswordReplacement('c34-a',reviewed,f.db.executor)};
}
it('operator password requires replacement before session issuance; the proof is single-use and cannot reuse the password',async()=>{
 const {reviewed,issued:p}=await initialReplacement();expect(p.state).toBe('issued');if(p.state!=='issued')throw Error('Expected proof');
 await expect(createSession('c34-a',reviewed)).rejects.toThrow('session_login_changed');
 expect(await f.q("SELECT method,actor_employee_id,attestation FROM password_recovery_proofs")).toEqual([{method:'INITIAL_PASSWORD',actor_employee_id:null,attestation:null}]);
 expect(await resetPasswordWithProof(p.proof,'Fictional previous password',f.db.executor)).toEqual({state:'invalid',passwordReason:'temporary_password'});
 expect(await resetPasswordWithProof(p.proof,'Fictional replacement password',f.db.executor)).toEqual({state:'reset'});
 expect(await f.q("SELECT must_change_password FROM employee_credentials WHERE employee_id='c34-a'")).toEqual([{must_change_password:false}]);
 expect(await f.q("SELECT count(*)::int AS n FROM employee_sessions WHERE employee_id='c34-a'")).toEqual([{n:0}]);
 expect(await resetPasswordWithProof(p.proof,'Another replacement password',f.db.executor)).toEqual({state:'invalid'});
});
it('initial replacement proofs bind the reviewed password and lifecycle and retire their predecessors',async()=>{
 const {reviewed,issued:first}=await initialReplacement();expect(first.state).toBe('issued');if(first.state!=='issued')throw Error('Expected proof');
 const second=await issueInitialPasswordReplacement('c34-a',reviewed,f.db.executor);expect(second.state).toBe('issued');if(second.state!=='issued')throw Error('Expected proof');
 expect(await resetPasswordWithProof(first.proof,'Fictional replacement password',f.db.executor)).toEqual({state:'invalid'});
 await f.q("UPDATE employee_credentials SET password_updated_at=clock_timestamp() WHERE employee_id='c34-a'");
 expect((await issueInitialPasswordReplacement('c34-a',reviewed,f.db.executor)).state).toBe('unavailable');
 expect(await resetPasswordWithProof(second.proof,'Fictional replacement password',f.db.executor)).toEqual({state:'invalid'});
});
it.each(['EMAIL','ASSISTED'] as const)('a legitimate %s recovery cannot keep an operator password or bypass required replacement',async method=>{
 await f.q("UPDATE employee_credentials SET must_change_password=true WHERE employee_id='c34-a'");let token='';
 if(method==='ASSISTED')token=(await issued()).proof;
 else await requestPasswordRecovery('c34-a','avery@example.invalid',{send:async(_email,proof)=>{token=proof;}},f.db.executor);
 expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
 expect(await resetPasswordWithProof(token,'Fictional previous password',f.db.executor)).toEqual({state:'invalid',passwordReason:'temporary_password'});
 expect(await f.q("SELECT must_change_password FROM employee_credentials WHERE employee_id='c34-a'")).toEqual([{must_change_password:true}]);
 expect(await resetPasswordWithProof(token,'Fictional alternate replacement password',f.db.executor)).toEqual({state:'reset'});
 expect(await f.q("SELECT must_change_password FROM employee_credentials WHERE employee_id='c34-a'")).toEqual([{must_change_password:false}]);
});
it('a replacement requirement changed after recovery pre-read cannot be cleared without comparing the current credential',async()=>{
 const p=await issued();let changed=false;
 const ex:import('../../lib/notifications/types').SqlExecutor={...f.db.executor,query:async<T>(statement:import('../../lib/notifications/types').SqlStatement)=>{
  const result=await f.db.executor.query<T>(statement);
  if(statement.text.startsWith('SELECT p.employee_id')&&!changed){changed=true;await f.q("UPDATE employee_credentials SET must_change_password=true WHERE employee_id='c34-a'");}
  return result;
 }};
 expect(await resetPasswordWithProof(p.proof,'Fictional previous password',ex)).toEqual({state:'invalid'});expect(changed).toBe(true);
 expect(await f.q("SELECT must_change_password FROM employee_credentials WHERE employee_id='c34-a'")).toEqual([{must_change_password:true}]);
});
it('P5 a reset during the sign-in pause is allowed and lets the person sign in with the new password straight away',async()=>{
 const {admitLogin,admitLoginAttempt,LOGIN_LIMITS}=await import('../../lib/auth/login-limits.server');
 const {consumeLoginAttempt}=await import('../../lib/auth/login-limits');
 const address='198.51.100.41',other='198.51.100.42';
 // The pause: the per-ID budget is spent (password and passkey limiters), and this address has failures too.
 for(let i=0;i<LOGIN_LIMITS.perId;i++)expect(await admitLoginAttempt('c34-a',address,f.db.executor)).toBe(true);
 for(let i=0;i<10;i++)expect(await consumeLoginAttempt('c34-a',f.db.executor)).toBe(true);
 for(let i=0;i<LOGIN_LIMITS.perId+1;i++)await admitLoginAttempt('c34-b',other,f.db.executor);
 expect((await admitLogin('C34-A',other,f.db.executor)).admitted).toBe(false);expect(await consumeLoginAttempt('c34-a',f.db.executor)).toBe(false);
 // Asking for a reset is not blocked by the pause (recovery has its own budget).
 const send=rs.fn();await requestPasswordRecovery('c34-a','avery@example.invalid',{send},f.db.executor);expect(send).toHaveBeenCalledOnce();
 expect(await resetPasswordWithProof(send.mock.calls[0][1],'Fictional NEW password',f.db.executor)).toEqual({state:'reset'});
 // The reset proves control of the account, so its own per-ID pause ends; typed in any case.
 expect((await admitLogin('c34-A',other,f.db.executor)).admitted).toBe(true);expect(await consumeLoginAttempt('C34-a',f.db.executor)).toBe(true);
 // Nothing else is released: another person's pause, and the address budget, stay as they were.
 expect((await admitLogin('c34-b','198.51.100.43',f.db.executor)).admitted).toBe(false);
 const addressRow=await f.q<{n:number}>("SELECT count(*)::int AS n FROM password_recovery_limits WHERE scope=encode(sha256(convert_to('NEVORA login limit address v1:198.51.100.41','UTF8')),'hex')");expect(addressRow).toEqual([{n:1}]);
});
it('P5 a refused or failed reset never ends the sign-in pause',async()=>{
 const {admitLogin,admitLoginAttempt,LOGIN_LIMITS}=await import('../../lib/auth/login-limits.server');
 for(let i=0;i<LOGIN_LIMITS.perId;i++)await admitLoginAttempt('c34-a',null,f.db.executor);
 expect((await resetPasswordWithProof(randomBytes(32).toString('base64url'),'Fictional NEW password',f.db.executor)).state).toBe('invalid');
 const p=await issued();await f.q("UPDATE password_recovery_proofs SET created_at=clock_timestamp()-interval '16 minutes',expires_at=clock_timestamp()-interval '1 minute' WHERE token_hash=$1",[createHash('sha256').update(p.proof).digest('hex')]);
 expect((await resetPasswordWithProof(p.proof,'Fictional NEW password',f.db.executor)).state).toBe('invalid');
 expect((await admitLogin('c34-a',null,f.db.executor)).admitted).toBe(false);
});

it('explains temporary password reuse and accepts a different password with the same proof',async()=>{
 const {issued:p}=await initialReplacement();if(p.state!=='issued')throw Error('Expected proof');
 expect(await resetPasswordWithProof(p.proof,'Fictional previous password',f.db.executor)).toEqual({state:'invalid',passwordReason:'temporary_password'});
 expect((await f.q('SELECT used_at FROM password_recovery_proofs WHERE token_hash=$1',[createHash('sha256').update(p.proof).digest('hex')]))[0].used_at).toBeNull();
 expect(await resetPasswordWithProof(p.proof,'quiet meadows under winter skies',f.db.executor)).toEqual({state:'reset'});
});


it('lets a signed-in Owner change their own password once and ends only their sessions',async()=>{
 const current='Fictional previous password',next='quiet meadows under winter skies';
 const change=(currentPassword=current,newPassword=next,proof=owner)=>changeOwnPassword(proof,currentPassword,newPassword,null,f.db.executor);
 await f.q("UPDATE employees SET email='owner@example.invalid' WHERE id='c34-owner'; INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('e',64),'c34-owner',now()+interval '1 day')");
 const send=rs.fn();
 await requestPasswordRecovery(owner.employee.id,'owner@example.invalid',{send},f.db.executor);
 expect(send).toHaveBeenCalledOnce();
 expect(await change('incorrect fictional password')).toEqual({state:'wrong_password'});
 expect(await change(current,current)).toEqual({state:'same_password'});
 expect(await change(current,'short')).toEqual({state:'policy',reason:'too_short'});
 expect(await change(current,next,{...owner,sessionTokenHash:'f'.repeat(64)})).toEqual({state:'session_ended'});
 expect((await f.q("SELECT count(*)::int AS n FROM employee_sessions WHERE employee_id='c34-owner'"))[0].n).toBe(2);

 const results=await Promise.all([change(),change(current,'quiet rivers beneath summer stars')]);
 expect(results.map(r=>r.state).sort()).toEqual(['changed','session_ended']);
 const [stored]=await f.q<{passwordHash:string}>("SELECT password_hash AS \"passwordHash\" FROM employee_credentials WHERE employee_id='c34-owner'");
 expect(await verifyPassword(current,stored.passwordHash)).toBe(false);
 expect(await verifyPassword(results[0].state==='changed' ? next : 'quiet rivers beneath summer stars',stored.passwordHash)).toBe(true);
 expect(await f.q("SELECT employee_id FROM employee_sessions ORDER BY token_hash")).toEqual([{employee_id:'c34-a'},{employee_id:'c34-a'}]);
 expect((await f.q('SELECT retired_at FROM password_recovery_proofs'))[0].retired_at).not.toBeNull();
 expect(await resetPasswordWithProof(send.mock.calls[0][1],next,f.db.executor)).toEqual({state:'invalid'});
});


it('limits repeated current-password checks and keeps the Manager role outside self-service',async()=>{
 const current='Fictional previous password',next='quiet meadows under winter skies';
 const manager:SessionMutationProof={...owner,employee:{...owner.employee,role:'MANAGER'}};
 expect(await changeOwnPassword(manager,current,next,null,f.db.executor)).toEqual({state:'session_ended'});
 for(let i=0;i<10;i++){
  expect(await changeOwnPassword(owner,'incorrect fictional password',next,null,f.db.executor)).toEqual({state:'wrong_password'});
 }
 expect(await changeOwnPassword(owner,current,next,null,f.db.executor)).toEqual({state:'limited'});
 expect((await f.q("SELECT count(*)::int AS n FROM employee_sessions WHERE employee_id='c34-owner'"))[0].n).toBe(1);
});

const selfContactProof:SessionMutationProof={employee:{
 id:'c34-a',role:'EMPLOYEE',firstName:'Avery',lastName:'QA',primaryLocationId:'loc-1',
},sessionTokenHash:'b'.repeat(64)};
async function contactNow(){
 const before=await readOwnEmployeeContact(selfContactProof,f.db.executor);
 if(!before)throw Error('Employee contact fixture unavailable');
 return before;
}
const typed=(before:{phone:string;email:string;version:string},change:Partial<{phone:string;email:string}>)=>({phone:before.phone,email:before.email,version:before.version,...change});
function mailbox(){
 const confirm=rs.fn(async(_email:string,_proof:string,_context:unknown)=>{});
 return {delivery:{confirm},confirm,proof:(call=0)=>confirm.mock.calls[call][1]};
}
const hashed=(token:string)=>createHash('sha256').update(token).digest('hex');

it('saves a pasted phone at once and keeps the registered recovery address',async()=>{
 const ex=f.db.executor,before=await contactNow();
 expect(before).toMatchObject({email:'avery@example.invalid',pending:null});
 // A phone pasted from a contact card: a direction mark and a non-breaking hyphen.
 const input=typed(before,{phone:'‎(787) 555‑0123'});
 const result=await saveOwnEmployeeContact(selfContactProof,input,ex);
 expect(result).toMatchObject({state:'saved',contact:{phone:'787-555-0123',email:'avery@example.invalid',pending:null}});
 expect(await saveOwnEmployeeContact(selfContactProof,input,ex)).toEqual(result);
 expect(await f.q("SELECT phone,email,contact_email FROM employees WHERE id='c34-a'")).toEqual([
  {phone:'787-555-0123',email:'avery@example.invalid',contact_email:null},
 ]);
});

it('changes the contact email only after the link sent to the new address is opened, newest link only',async()=>{
 const ex=f.db.executor,before=await contactNow(),mail=mailbox();
 const asked=await saveOwnEmployeeContact(selfContactProof,typed(before,{phone:'787-555-0123',email:'work-contact@example.invalid'}),ex,mail);
 expect(asked).toMatchObject({state:'saved',sentTo:'work-contact@example.invalid',
  contact:{phone:'787-555-0123',email:'avery@example.invalid',pending:{email:'work-contact@example.invalid'}}});
 expect(mail.confirm).toHaveBeenCalledOnce();
 expect(mail.confirm.mock.calls[0][0]).toBe('work-contact@example.invalid');
 expect(mail.confirm.mock.calls[0][2]).toMatchObject({firstName:'Avery',timeZone:expect.any(String)});
 const first=mail.proof();
 expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
 const [row]=await f.q<{token_hash:string;lifetime:number;previous_email:string}>(
  "SELECT token_hash,EXTRACT(EPOCH FROM expires_at-requested_at)::int AS lifetime,previous_email FROM employee_contact_email_changes");
 expect(row).toEqual({token_hash:hashed(first),lifetime:24*60*60,previous_email:'avery@example.invalid'});
 // Nothing changed yet: Profile and the manager's page read the confirmed address.
 expect(await f.q("SELECT email,contact_email FROM employees WHERE id='c34-a'")).toEqual([{email:'avery@example.invalid',contact_email:null}]);
 expect(await readEmployeeProfile(selfContactProof,ex)).toMatchObject({state:'ready',profile:{email:'avery@example.invalid',phone:'787-555-0123'}});
 if(asked.state!=='saved')throw Error('Email change not requested');
 // A newer request replaces the older one; the older link stops working.
 const again=await saveOwnEmployeeContact(selfContactProof,typed(asked.contact,{email:'second@example.invalid'}),ex,mail);
 expect(again).toMatchObject({state:'saved',sentTo:'second@example.invalid',contact:{pending:{email:'second@example.invalid'}}});
 const second=mail.proof(1);
 expect(await f.q("SELECT count(*)::int AS n FROM employee_contact_email_changes WHERE confirmed_at IS NULL AND cancelled_at IS NULL")).toEqual([{n:1}]);
 expect(await confirmEmployeeContactEmail(first,ex)).toEqual({state:'invalid'});
 expect(await confirmEmployeeContactEmail(second,ex)).toEqual({state:'confirmed',email:'second@example.invalid'});
 expect(await confirmEmployeeContactEmail(second,ex)).toEqual({state:'confirmed',email:'second@example.invalid'});
 expect(await confirmEmployeeContactEmail('x'.repeat(43),ex)).toEqual({state:'invalid'});
 expect(await f.q("SELECT email,contact_email FROM employees WHERE id='c34-a'")).toEqual([{email:'avery@example.invalid',contact_email:'second@example.invalid'}]);
 expect(await readOwnEmployeeContact(selfContactProof,ex)).toMatchObject({email:'second@example.invalid',pending:null});
 // Password recovery still goes to the registered address only.
 const send=rs.fn();
 await requestPasswordRecovery('c34-a','second@example.invalid',{send},ex);
 expect(send).not.toHaveBeenCalled();
 await requestPasswordRecovery('c34-a','avery@example.invalid',{send},ex);
 expect(send).toHaveBeenCalledOnce();
});

it('refuses an address another active employee uses as sign-in or contact email, in any case',async()=>{
 const ex=f.db.executor,before=await contactNow(),mail=mailbox();
 await f.q("UPDATE employees SET email='blair@example.invalid',contact_email='blair.work@example.invalid' WHERE id='c34-b'");
 for(const email of ['blair@example.invalid','BLAIR.WORK@example.invalid']){
  expect(await saveOwnEmployeeContact(selfContactProof,typed(before,{phone:'787-555-0199',email}),ex,mail)).toEqual({state:'email_taken'});
 }
 expect(mail.confirm).not.toHaveBeenCalled();
 expect(await readOwnEmployeeContact(selfContactProof,ex)).toEqual(before);
 // An address taken after the link went out is refused when the link is opened.
 const asked=await saveOwnEmployeeContact(selfContactProof,typed(before,{email:'later@example.invalid'}),ex,mail);
 expect(asked.state).toBe('saved');
 await f.q("UPDATE employees SET contact_email='later@example.invalid' WHERE id='c34-b'");
 expect(await confirmEmployeeContactEmail(mail.proof(),ex)).toEqual({state:'taken'});
 await f.q("UPDATE employees SET active=false WHERE id='c34-b'");
 expect(await confirmEmployeeContactEmail(mail.proof(),ex)).toEqual({state:'confirmed',email:'later@example.invalid'});
});

it('keeps phone edits available before the confirmation migration and never saves an unconfirmed address',async()=>{
 const ex=f.db.executor,mail=mailbox();
 await f.q(`DROP FUNCTION nevora_employee_contact_email_confirm(text);
  DROP FUNCTION nevora_employee_contact_save(text,text,text,text,text,text,boolean,boolean,text,integer,integer);
  DROP FUNCTION nevora_employee_contact_view(text,text);
  DROP TABLE employee_contact_email_changes;`);
 const before=await contactNow();
 expect(before).toMatchObject({email:'avery@example.invalid',pending:null});
 const result=await saveOwnEmployeeContact(selfContactProof,typed(before,{phone:'787-555-0125'}),ex,mail);
 expect(result).toMatchObject({state:'saved',contact:{phone:'787-555-0125',email:before.email,pending:null}});
 expect(await saveOwnEmployeeContact(selfContactProof,typed(before,{email:'new@example.invalid'}),ex,mail))
  .toEqual({state:'email_unavailable'});
 expect(mail.confirm).not.toHaveBeenCalled();
 expect(await f.q("SELECT email,contact_email FROM employees WHERE id='c34-a'"))
  .toEqual([{email:'avery@example.invalid',contact_email:null}]);
});

it('allows only one employee to confirm the same contact email when both links are opened together',async()=>{
 const ex=f.db.executor,firstMail=mailbox(),secondMail=mailbox(),first=await contactNow();
 const secondProof={...selfContactProof,employee:{...selfContactProof.employee,id:'c34-b'},sessionTokenHash:'d'.repeat(64)};
 await f.q("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('d',64),'c34-b',now()+interval '1 day')");
 const second=await readOwnEmployeeContact(secondProof,ex);
 if(!second)throw Error('Second employee contact fixture unavailable');
 const email='shared@example.invalid';
 expect(await saveOwnEmployeeContact(selfContactProof,typed(first,{email}),ex,firstMail)).toMatchObject({state:'saved'});
 expect(await saveOwnEmployeeContact(secondProof,typed(second,{email:'SHARED@example.invalid'}),ex,secondMail)).toMatchObject({state:'saved'});
 const firstConnection=new Client({connectionString:f.db.connectionString});
 await firstConnection.connect();
 // Hold the first confirmation uncommitted until the second is either finished or waiting on its address lock.
 let competing:ReturnType<typeof confirmEmployeeContactEmail>|undefined;
 try {
  await firstConnection.query('BEGIN');
  await firstConnection.query('SELECT nevora_employee_contact_email_confirm($1)',[hashed(firstMail.proof())]);
  competing=confirmEmployeeContactEmail(secondMail.proof(),ex);
  const deadline=Date.now()+1000;
  let ready=false;
  const finished=competing.then(()=>{ready=true;});
  while(!ready&&Date.now()<deadline){
   const [lock]=await f.q<{waiting:boolean}>("SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted AND database=(SELECT oid FROM pg_database WHERE datname=current_database())) AS waiting");
   if(lock.waiting)break;
   await Promise.race([finished,new Promise(resolve=>setTimeout(resolve,10))]);
  }
  await firstConnection.query('COMMIT');
 }finally{await firstConnection.end();}
 expect(await competing).toEqual({state:'taken'});
 expect(await f.q("SELECT id FROM employees WHERE lower(contact_email)='shared@example.invalid' ORDER BY id")).toEqual([{id:'c34-a'}]);
});

it('withdraws a request on Cancel, refuses an expired link and limits links to five a day',async()=>{
 const ex=f.db.executor,before=await contactNow(),mail=mailbox();
 const asked=await saveOwnEmployeeContact(selfContactProof,typed(before,{email:'one@example.invalid'}),ex,mail);
 expect(asked.state).toBe('saved');
 expect(await cancelOwnEmployeeContactEmail(selfContactProof,ex)).toEqual({state:'cancelled',contact:{...before,pending:null}});
 expect(await confirmEmployeeContactEmail(mail.proof(),ex)).toEqual({state:'invalid'});
 await saveOwnEmployeeContact(selfContactProof,typed(before,{email:'two@example.invalid'}),ex,mail);
 await f.q("UPDATE employee_contact_email_changes SET requested_at=requested_at-interval '2 days',expires_at=clock_timestamp()-interval '1 minute' WHERE token_hash=$1",[hashed(mail.proof(1))]);
 expect(await readOwnEmployeeContact(selfContactProof,ex)).toMatchObject({pending:null});
 expect(await confirmEmployeeContactEmail(mail.proof(1),ex)).toEqual({state:'expired'});
 for(let i=0;i<4;i++)expect((await saveOwnEmployeeContact(selfContactProof,typed(before,{email:`n${i}@example.invalid`}),ex,mail)).state).toBe('saved');
 expect(await saveOwnEmployeeContact(selfContactProof,typed(before,{email:'six@example.invalid'}),ex,mail)).toEqual({state:'email_limited'});
 expect(await f.q("SELECT email,contact_email FROM employees WHERE id='c34-a'")).toEqual([{email:'avery@example.invalid',contact_email:null}]);
});

it('says why a link could not go out, keeps a phone saved with it and accepts an internationalised address',async()=>{
 const ex=f.db.executor,before=await contactNow();
 expect(await saveOwnEmployeeContact(selfContactProof,typed(before,{phone:'787-555-0150',email:'new@example.invalid'}),ex)).toEqual({state:'email_unavailable'});
 expect(await readOwnEmployeeContact(selfContactProof,ex)).toEqual(before);
 const failing={confirm:rs.fn(async()=>{throw Error('fictional transport refused');})};
 const plain=await saveOwnEmployeeContact(selfContactProof,typed(before,{phone:'787-555-0150',email:'new@example.invalid'}),ex,{delivery:failing});
 expect(plain).toMatchObject({state:'email_not_sent',contact:{phone:'787-555-0150',email:'avery@example.invalid',pending:null}});
 if(plain.state!=='email_not_sent')throw Error('Expected a failed link');
 const accented=await saveOwnEmployeeContact(selfContactProof,typed(plain.contact,{email:'josé@correo.mx'}),ex,{delivery:failing});
 expect(accented).toMatchObject({state:'email_unsupported',contact:{pending:null}});
 expect(await f.q("SELECT count(*)::int AS n FROM employee_contact_email_changes WHERE cancelled_at IS NULL")).toEqual([{n:0}]);
 const mail=mailbox();
 const sent=await saveOwnEmployeeContact(selfContactProof,typed(plain.contact,{email:'josé@correo.mx'}),ex,mail);
 expect(sent).toMatchObject({state:'saved',sentTo:'josé@correo.mx',contact:{pending:{email:'josé@correo.mx'}}});
 expect(await confirmEmployeeContactEmail(mail.proof(),ex)).toEqual({state:'confirmed',email:'josé@correo.mx'});
});

it('rejects invalid contact changes and chooses one concurrent edit without touching another employee',async()=>{
 const ex=f.db.executor,before=await contactNow(),mail=mailbox();
 expect(await saveOwnEmployeeContact(selfContactProof,typed(before,{phone:'not a phone'}),ex,mail)).toEqual({state:'invalid_phone'});
 expect(await saveOwnEmployeeContact(selfContactProof,typed(before,{email:'wrong address'}),ex,mail)).toEqual({state:'invalid_email'});
 expect(await saveOwnEmployeeContact(selfContactProof,typed(before,{email:'name@example..invalid'}),ex,mail)).toEqual({state:'invalid_email'});
 expect(await readOwnEmployeeContact(selfContactProof,ex)).toEqual(before);
 const other=await f.q("SELECT phone,email FROM employees WHERE id='c34-b'");
 const attempts=await Promise.all(['787-555-0101','787-555-0102'].map(phone=>saveOwnEmployeeContact(selfContactProof,typed(before,{phone}),ex)));
 expect(attempts.map(result=>result.state).sort()).toEqual(['conflict','saved']);
 // The conflict carries the latest details, so the screen can load them.
 const saved=attempts.find(result=>result.state==='saved'),conflict=attempts.find(result=>result.state==='conflict');
 expect(conflict).toEqual({state:'conflict',contact:saved&&'contact' in saved?saved.contact:null});
 expect(await f.q("SELECT phone,email FROM employees WHERE id='c34-b'")).toEqual(other);
 await f.q("DELETE FROM employee_sessions WHERE employee_id='c34-a'");
 expect(await saveOwnEmployeeContact(selfContactProof,before,ex)).toEqual({state:'unavailable'});
 expect(await cancelOwnEmployeeContactEmail(selfContactProof,ex)).toEqual({state:'unavailable'});
});

it('honors an issued recovery link after a confirmed contact email change',async()=>{
 const ex=f.db.executor, send=rs.fn(), mail=mailbox();
 await requestPasswordRecovery('c34-a','avery@example.invalid',{send},ex);
 expect(send).toHaveBeenCalledOnce();
 const before=await contactNow();
 expect(await saveOwnEmployeeContact(selfContactProof,typed(before,{email:'work@example.invalid'}),ex,mail)).toMatchObject({state:'saved'});
 expect(await confirmEmployeeContactEmail(mail.proof(),ex)).toMatchObject({state:'confirmed'});
 expect(await resetPasswordWithProof(send.mock.calls[0][1],'quiet mornings under winter skies',ex)).toEqual({state:'reset'});
});

it('lets a legacy email with trailing whitespace survive a phone-only edit',async()=>{
 const ex=f.db.executor;
 await f.q("UPDATE employees SET email=$1 WHERE id='c34-a'",['avery@example.invalid\t']);
 const before=await contactNow();
 expect(before.email).toBe('avery@example.invalid');
 const input=parseEmployeeContact(typed(before,{phone:'787-555-0124'}));
 if(!input)throw Error('Email whitespace blocked the form input');
 expect(await saveOwnEmployeeContact(selfContactProof,input,ex))
  .toMatchObject({state:'saved',contact:{phone:input.phone,email:input.email}});
 expect(await f.q("SELECT email,contact_email FROM employees WHERE id='c34-a'"))
  .toEqual([{email:'avery@example.invalid\t',contact_email:null}]);
});

it.each(['EMPLOYEE','LEAD'] as const)('lets a signed-in %s change their own password without touching the Owner',async role=>{
 const ex=f.db.executor;
 await f.q("UPDATE employees SET role=$1 WHERE id='c34-a'",[role]);
 const proof={...selfContactProof,employee:{...selfContactProof.employee,role}};
 const current='Fictional previous password',next='quiet meadows under winter skies';
 expect(await changeOwnPassword(proof,'incorrect fictional password',next,null,ex)).toEqual({state:'wrong_password'});
 expect(await changeOwnPassword(proof,current,next,null,ex)).toEqual({state:'changed'});
 expect(await f.q("SELECT employee_id FROM employee_sessions ORDER BY employee_id")).toEqual([{employee_id:'c34-owner'}]);
 const [saved]=await f.q<{hash:string}>("SELECT password_hash AS hash FROM employee_credentials WHERE employee_id='c34-a'");
 const [other]=await f.q<{hash:string}>("SELECT password_hash AS hash FROM employee_credentials WHERE employee_id='c34-owner'");
 expect(await verifyPassword(next,saved.hash)).toBe(true);
 expect(await verifyPassword(current,saved.hash)).toBe(false);
 expect(await verifyPassword(current,other.hash)).toBe(true);
});

it('rejects accent encoding and surrounding spaces as the only change to a legacy Owner password',async()=>{
 const current='Fictional Cafe\u0301 password ';
 await f.q("UPDATE employee_credentials SET password_hash=$1 WHERE employee_id='c34-owner'",[await hashPassword(current)]);
 const change=(candidate:string)=>changeOwnPassword(owner,current,candidate,null,f.db.executor);
 expect(await change(current.normalize('NFC'))).toEqual({state:'same_password'});
 expect(await change(current.trimEnd()+'  ')).toEqual({state:'same_password'});
 expect((await f.q("SELECT count(*)::int AS n FROM employee_sessions WHERE employee_id='c34-owner'"))[0].n).toBe(1);
});

it('stores an Owner password that verifies with either accent encoding and preserves spaces',async()=>{
 const next='Fictional Cafe\u0301  password';
 const result=await changeOwnPassword(owner,'Fictional previous password',next,null,f.db.executor);
 expect(result).toEqual({state:'changed'});
 const [saved]=await f.q<{hash:string}>("SELECT password_hash AS hash FROM employee_credentials WHERE employee_id='c34-owner'");
 expect(await verifyPassword(next,saved.hash)).toBe(true);
 expect(await verifyPassword(next.normalize('NFC'),saved.hash)).toBe(true);
 expect(await verifyPassword(next.replace('  ',' '),saved.hash)).toBe(false);
});
