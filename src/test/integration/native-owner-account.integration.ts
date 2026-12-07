import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
import {createHash} from 'node:crypto';
import {createPunchFixture} from './clocker-punch-fixture';
import {hashPassword} from '../../lib/auth/password';
import type {SessionMutationProof} from '../../lib/shift-changes/types';
rs.mock('next/headers',()=>({cookies:async()=>({set:rs.fn()})}));
rs.mock('../../lib/data/notification-transactions',()=>({...rs.requireActual<typeof import('../../lib/data/notification-transactions')>('../../lib/data/notification-transactions'),neonNotificationExecutor:()=>f.db.executor}));
import {confirmOwnerEmailChange} from '../../lib/data/owner-account.server';
import {cancelNativeOwnerEmail,readNativeOwnerAccount,requestNativeOwnerEmail,saveNativeOwnerPhone} from '../../lib/native-api/profile.server';

// The Owner's own phone and sign-in email from the iPhone app (Jose, Dec 6, 2026, option A; migration 0104), end to end
// on an owned, disposable PostgreSQL with fictional people. Both messages go to a fixture mailbox; no email or SMS is sent.
let f:Awaited<ReturnType<typeof createPunchFixture>>;
const current='Fictional previous password';
const owner:SessionMutationProof={employee:{id:'c34-owner',role:'OWNER',firstName:'Owner',lastName:'QA',primaryLocationId:'loc-1'},sessionTokenHash:'a'.repeat(64)};
const employee:SessionMutationProof={employee:{id:'c34-a',role:'EMPLOYEE',firstName:'Avery',lastName:'QA',primaryLocationId:'loc-1'},sessionTokenHash:'b'.repeat(64)};
type Account={phone:string;email:string;version:string;pending:{email:string;expiresAt:string}|null};
const hash=(token:string)=>createHash('sha256').update(token).digest('hex');

beforeEach(async()=>{
 f=await createPunchFixture({breaks:true,companyAccess:true});
 await f.q('INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) SELECT id,$1,false FROM employees',[await hashPassword(current)]);
 await f.q(`UPDATE workspaces SET time_zone='America/Puerto_Rico';
  UPDATE employees SET email='owner@example.invalid',phone='787-555-0100' WHERE id='c34-owner';
  UPDATE employees SET email='avery@example.invalid' WHERE id='c34-a';
  UPDATE employees SET email='blair@example.invalid',contact_email='blair.contact@example.invalid' WHERE id='c34-b';
  INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('b',64),'c34-a',now()+interval '1 day')`);
});
afterEach(async()=>{await f?.db.dispose();});

function mailbox(){
 return {confirm:rs.fn(async(_email:string,_proof:string,_context:unknown)=>{}),
  notifyChanged:rs.fn(async(_email:string,_context:{newEmail:string;companyName:string})=>{})};
}
async function read():Promise<Account>{
 const r=await readNativeOwnerAccount(owner,f.db.executor);
 expect(r.status).toBe(200);
 expect(r.body).toMatchObject({state:'ready',timeZone:'America/Puerto_Rico'});
 return r.body.contact as Account;
}
const signInEmail=async()=>(await f.q<{email:string}>("SELECT email FROM employees WHERE id='c34-owner'"))[0].email;
const ask=(email:string,mail:ReturnType<typeof mailbox>|null,token?:string,password=current)=>
 requestNativeOwnerEmail(owner,{currentPassword:password,email},'203.0.113.9',mail,f.db.executor,token);

it('saves the Owner phone at once against the version shown', async()=>{
 const before=await read();
 expect(before).toMatchObject({phone:'787-555-0100',email:'owner@example.invalid',pending:null});
 const saved=await saveNativeOwnerPhone(owner,{phone:'(787) 555‑0123',version:before.version},f.db.executor);
 expect(saved).toMatchObject({status:200,body:{state:'saved',contact:{phone:'787-555-0123',email:'owner@example.invalid'}}});
 // The same save again (a lost reply) is still saved; an old version with a new value is a conflict.
 expect((await saveNativeOwnerPhone(owner,{phone:'(787) 555-0123',version:before.version},f.db.executor)).status).toBe(200);
 expect(await saveNativeOwnerPhone(owner,{phone:'787-555-0999',version:before.version},f.db.executor))
  .toMatchObject({status:409,body:{state:'conflict',contact:{phone:'787-555-0123'}}});
 expect(await saveNativeOwnerPhone(owner,{phone:'call me',version:(await read()).version},f.db.executor)).toEqual({status:422,body:{state:'invalid_phone'}});
 expect(await saveNativeOwnerPhone(owner,{phone:'787',version:'x',extra:1} as unknown,f.db.executor)).toEqual({status:400,body:{state:'invalid'}});
 // Employees keep their own contact flow; this one is the Owner's alone.
 expect((await readNativeOwnerAccount(employee,f.db.executor)).status).toBe(503);
 expect((await saveNativeOwnerPhone(employee,{phone:'787-555-0111',version:before.version},f.db.executor)).status).toBe(503);
});

it('changes the sign-in email only after the link is opened, once, and tells the old address', async()=>{
 const mail=mailbox(),token='O'.repeat(43);
 await f.q(`INSERT INTO password_recovery_proofs(token_hash,employee_id,credential_updated_at,employee_updated_at,method,expires_at)
  SELECT repeat('9',64),e.id,c.password_updated_at,e.updated_at,'EMAIL',clock_timestamp()+interval '15 minutes'
  FROM employees e JOIN employee_credentials c ON c.employee_id=e.id WHERE e.id='c34-owner'`);
 const asked=await ask('ana.new@example.invalid',mail,token);
 expect(asked).toMatchObject({status:200,body:{state:'sent',sentTo:'ana.new@example.invalid',
  contact:{email:'owner@example.invalid',pending:{email:'ana.new@example.invalid'}}}});
 expect(mail.confirm).toHaveBeenCalledOnce();
 expect(mail.confirm.mock.calls[0][0]).toBe('ana.new@example.invalid');
 expect(mail.confirm.mock.calls[0][1]).toBe(token);
 expect(await signInEmail()).toBe('owner@example.invalid');
 expect(await f.q('SELECT token_hash,previous_email,EXTRACT(EPOCH FROM expires_at-requested_at)::int AS lifetime FROM owner_email_changes'))
  .toEqual([{token_hash:hash(token),previous_email:'owner@example.invalid',lifetime:86400}]);

 expect(await confirmOwnerEmailChange(token,mail,f.db.executor)).toEqual({state:'confirmed',email:'ana.new@example.invalid'});
 expect(await signInEmail()).toBe('ana.new@example.invalid');
 expect(mail.notifyChanged).toHaveBeenCalledOnce();
 expect(mail.notifyChanged.mock.calls[0][0]).toBe('owner@example.invalid');
 expect(mail.notifyChanged.mock.calls[0][1]).toMatchObject({newEmail:'ana.new@example.invalid'});
 // A reset link sent to the old address stops working.
 expect(await f.q("SELECT retired_at IS NOT NULL AS retired FROM password_recovery_proofs WHERE token_hash=repeat('9',64)")).toEqual([{retired:true}]);
 expect((await read())).toMatchObject({email:'ana.new@example.invalid',pending:null});

 // The link is single use: opening it again changes nothing and sends nothing.
 expect(await confirmOwnerEmailChange(token,mail,f.db.executor)).toEqual({state:'invalid'});
 expect(mail.notifyChanged).toHaveBeenCalledOnce();
 expect(await confirmOwnerEmailChange('N'.repeat(43),mail,f.db.executor)).toEqual({state:'invalid'});
});

it('refuses an expired link and keeps the old sign-in email', async()=>{
 const mail=mailbox(),token='E'.repeat(43);
 expect((await ask('late@example.invalid',mail,token)).status).toBe(200);
 await f.q("UPDATE owner_email_changes SET requested_at=clock_timestamp()-interval '2 days',expires_at=clock_timestamp()-interval '1 day'");
 expect(await confirmOwnerEmailChange(token,mail,f.db.executor)).toEqual({state:'expired'});
 expect(await signInEmail()).toBe('owner@example.invalid');
 expect(mail.notifyChanged).not.toHaveBeenCalled();
 expect((await read()).pending).toBeNull();
});

it('asks for the current password first and counts a wrong one like a failed sign-in', async()=>{
 const mail=mailbox();
 expect(await ask('ana.new@example.invalid',mail,undefined,'Not the password')).toEqual({status:422,body:{state:'wrong_password'}});
 expect(mail.confirm).not.toHaveBeenCalled();
 expect(await f.q('SELECT count(*)::int AS n FROM owner_email_changes')).toEqual([{n:0}]);
 expect(Number((await f.q<{n:number}>('SELECT count(*)::int AS n FROM password_recovery_limits WHERE attempts>0'))[0].n)).toBeGreaterThan(0);
 // A missing password is a malformed request, not a wrong one.
 expect(await requestNativeOwnerEmail(owner,{email:'ana.new@example.invalid'},null,mail,f.db.executor)).toEqual({status:400,body:{state:'invalid'}});
 // Employees can't reach it.
 expect(await requestNativeOwnerEmail(employee,{currentPassword:current,email:'x@example.invalid'},null,mail,f.db.executor))
  .toEqual({status:401,body:{state:'session_ended'}});
});

it('refuses an address someone else already uses, at the request and at the link', async()=>{
 const mail=mailbox();
 expect(await ask('avery@example.invalid',mail)).toEqual({status:422,body:{state:'email_taken'}});
 expect(await ask('blair.contact@example.invalid',mail)).toEqual({status:422,body:{state:'email_taken'}});
 expect(await ask('OWNER@example.invalid',mail)).toEqual({status:422,body:{state:'same_email'}});
 expect(await ask('not an address',mail)).toEqual({status:422,body:{state:'invalid_email'}});
 expect(mail.confirm).not.toHaveBeenCalled();
 // Free when asked for, taken by the time the link is opened.
 const token='T'.repeat(43);
 expect((await ask('shared@example.invalid',mail,token)).status).toBe(200);
 await f.q("UPDATE employees SET email='shared@example.invalid' WHERE id='c34-a'");
 expect(await confirmOwnerEmailChange(token,mail,f.db.executor)).toEqual({state:'taken'});
 expect(await signInEmail()).toBe('owner@example.invalid');
 expect(mail.notifyChanged).not.toHaveBeenCalled();
});

it('resends the open link without the password, replaces older links, cancels, and stops at the daily limit', async()=>{
 const mail=mailbox();
 const first='F'.repeat(43),second='S'.repeat(43);
 expect((await ask('ana.new@example.invalid',mail,first)).status).toBe(200);
 expect(await requestNativeOwnerEmail(owner,{resend:true},null,mail,f.db.executor,second))
  .toMatchObject({status:200,body:{state:'sent',sentTo:'ana.new@example.invalid'}});
 expect(await confirmOwnerEmailChange(first,mail,f.db.executor)).toEqual({state:'invalid'});
 const cancelled=await cancelNativeOwnerEmail(owner,f.db.executor);
 expect(cancelled).toMatchObject({status:200,body:{state:'cancelled',contact:{pending:null}}});
 expect(await confirmOwnerEmailChange(second,mail,f.db.executor)).toEqual({state:'invalid'});
 expect(await requestNativeOwnerEmail(owner,{resend:true},null,mail,f.db.executor)).toEqual({status:409,body:{state:'no_request'}});
 for (let i=0;i<3;i++) expect((await ask(`n${i}@example.invalid`,mail)).status).toBe(200);
 expect(await ask('n9@example.invalid',mail)).toEqual({status:429,body:{state:'email_limited'}});
 expect(await signInEmail()).toBe('owner@example.invalid');
});

it('withdraws the request when the link cannot be sent, and needs a way to send one', async()=>{
 const failing={confirm:rs.fn(async()=>{throw Error('fixture transport down');}),notifyChanged:rs.fn(async()=>{})};
 expect(await ask('ana.new@example.invalid',failing)).toMatchObject({status:503,body:{state:'email_not_sent',contact:{pending:null}}});
 expect(await f.q('SELECT count(*)::int AS n FROM owner_email_changes WHERE cancelled_at IS NULL')).toEqual([{n:0}]);
 expect(await ask('ana.new@example.invalid',null)).toEqual({status:503,body:{state:'email_unavailable'}});
});
