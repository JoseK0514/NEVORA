import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
import {createPunchFixture} from './clocker-punch-fixture';
import {hashPassword,verifyPassword} from '../../lib/auth/password';
import type {SessionMutationProof} from '../../lib/shift-changes/types';
rs.mock('next/headers',()=>({cookies:async()=>({set:rs.fn()})}));
rs.mock('../../lib/data/notification-transactions',()=>({...rs.requireActual<typeof import('../../lib/data/notification-transactions')>('../../lib/data/notification-transactions'),neonNotificationExecutor:()=>f.db.executor}));
import {confirmEmployeeContactEmail} from '../../lib/data/employee-profile.server';
import {cancelNativeContact,changeNativePassword,readNativeContact,saveNativeContact} from '../../lib/native-api/profile.server';

// The iPhone app's own contact details and password (Phase 1, Dec 6, 2026), end to end on an owned, disposable
// PostgreSQL with fictional people. The confirmation link goes to a fixture mailbox; no email or SMS is sent.
let f:Awaited<ReturnType<typeof createPunchFixture>>;
const current='Fictional previous password',next='quiet meadows under winter skies';
const employee:SessionMutationProof={employee:{id:'c34-a',role:'EMPLOYEE',firstName:'Avery',lastName:'QA',primaryLocationId:'loc-1'},sessionTokenHash:'b'.repeat(64)};
const owner:SessionMutationProof={employee:{id:'c34-owner',role:'OWNER',firstName:'Owner',lastName:'QA',primaryLocationId:'loc-1'},sessionTokenHash:'a'.repeat(64)};
type Contact={phone:string;email:string;version:string;pending:{email:string;expiresAt:string}|null};

beforeEach(async()=>{
 f=await createPunchFixture({breaks:true,companyAccess:true});
 await f.q('INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) SELECT id,$1,false FROM employees',[await hashPassword(current)]);
 await f.q(`UPDATE workspaces SET time_zone='America/Puerto_Rico';
  UPDATE employees SET email='avery@example.invalid' WHERE id='c34-a';
  INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('b',64),'c34-a',now()+interval '1 day'),(repeat('c',64),'c34-a',now()+interval '1 day')`);
});
afterEach(async()=>{await f?.db.dispose();});

function mailbox(){
 const confirm=rs.fn(async(_email:string,_proof:string,_context:unknown)=>{});
 return {confirm};
}
async function read():Promise<Contact>{
 const r=await readNativeContact(employee,f.db.executor);
 expect(r.status).toBe(200);
 expect(r.body).toMatchObject({state:'ready',timeZone:'America/Puerto_Rico'});
 return r.body.contact as Contact;
}
const sessions=async(id:string)=>Number((await f.q<{n:number}>('SELECT count(*)::int AS n FROM employee_sessions WHERE employee_id=$1',[id]))[0].n);

it('saves a phone at once and keeps the sign-in email', async()=>{
 const before=await read();
 expect(before).toMatchObject({email:'avery@example.invalid',pending:null});
 const saved=await saveNativeContact(employee,{phone:'(787) 555‑0123',email:before.email,version:before.version},null,f.db.executor);
 expect(saved).toMatchObject({status:200,body:{state:'saved',contact:{phone:'787-555-0123',email:'avery@example.invalid',pending:null}}});
 expect(saved.body.sentTo).toBeUndefined();
 expect(await f.q("SELECT phone,email,contact_email FROM employees WHERE id='c34-a'")).toEqual([{phone:'787-555-0123',email:'avery@example.invalid',contact_email:null}]);
 // The reply was lost and the app sends the same thing again: still saved, nothing else changes.
 expect((await saveNativeContact(employee,{phone:'(787) 555‑0123',email:before.email,version:before.version},null,f.db.executor)).status).toBe(200);
 expect(await saveNativeContact(employee,{phone:'call me',email:before.email,version:(await read()).version},null,f.db.executor))
  .toEqual({status:422,body:{state:'invalid_phone'}});
});

it('changes the email only after the link sent to the new address is opened', async()=>{
 const before=await read(),mail=mailbox(),token='A'.repeat(43);
 const asked=await saveNativeContact(employee,{phone:before.phone,email:'work@example.invalid',version:before.version},mail,f.db.executor,token);
 expect(asked).toMatchObject({status:200,body:{state:'saved',sentTo:'work@example.invalid',
  contact:{email:'avery@example.invalid',pending:{email:'work@example.invalid'}}}});
 expect(mail.confirm).toHaveBeenCalledOnce();
 expect(mail.confirm.mock.calls[0][0]).toBe('work@example.invalid');
 expect((await read()).pending?.email).toBe('work@example.invalid');
 expect(await f.q("SELECT contact_email FROM employees WHERE id='c34-a'")).toEqual([{contact_email:null}]);

 expect(await confirmEmployeeContactEmail(token,f.db.executor)).toEqual({state:'confirmed',email:'work@example.invalid'});
 expect(await read()).toMatchObject({email:'work@example.invalid',pending:null});
 // The sign-in and recovery address stays as it was.
 expect(await f.q("SELECT email FROM employees WHERE id='c34-a'")).toEqual([{email:'avery@example.invalid'}]);
});

it('withdraws a pending change so its link stops working', async()=>{
 const before=await read(),token='B'.repeat(43);
 await saveNativeContact(employee,{phone:before.phone,email:'later@example.invalid',version:before.version},mailbox(),f.db.executor,token);
 const cancelled=await cancelNativeContact(employee,f.db.executor);
 expect(cancelled).toMatchObject({status:200,body:{state:'cancelled',contact:{email:'avery@example.invalid',pending:null}}});
 expect(await confirmEmployeeContactEmail(token,f.db.executor)).toEqual({state:'invalid'});
 expect((await read()).email).toBe('avery@example.invalid');
});

it('refuses a save against details that changed elsewhere and returns the latest', async()=>{
 const before=await read();
 await saveNativeContact(employee,{phone:'787-555-0111',email:before.email,version:before.version},null,f.db.executor);
 const stale=await saveNativeContact(employee,{phone:'787-555-0122',email:before.email,version:before.version},null,f.db.executor);
 expect(stale).toMatchObject({status:409,body:{state:'conflict',contact:{phone:'787-555-0111'}}});
 expect((await read()).phone).toBe('787-555-0111');
});

it('says email changes are unavailable when the company cannot send the link, and saves nothing', async()=>{
 const before=await read();
 const r=await saveNativeContact(employee,{phone:'787-555-0199',email:'new@example.invalid',version:before.version},null,f.db.executor);
 expect(r).toEqual({status:503,body:{state:'email_unavailable'}});
 expect(await read()).toMatchObject({phone:before.phone,email:'avery@example.invalid',pending:null});
});

it('says a link that could not be sent was not sent, withdraws it and keeps the phone', async()=>{
 const before=await read(),token='C'.repeat(43);
 const broken={confirm:async()=>{throw Error('fixture mail transport down');}};
 const r=await saveNativeContact(employee,{phone:'787-555-0177',email:'lost@example.invalid',version:before.version},broken,f.db.executor,token);
 expect(r).toMatchObject({status:503,body:{state:'email_not_sent',contact:{phone:'787-555-0177',pending:null}}});
 expect(await confirmEmployeeContactEmail(token,f.db.executor)).toEqual({state:'invalid'});
});

it('refuses malformed bodies before any write', async()=>{
 expect(await saveNativeContact(employee,{phone:'1',email:'',version:'v',extra:1},null,f.db.executor)).toEqual({status:400,body:{state:'invalid'}});
 expect(await changeNativePassword(employee,{currentPassword:current,newPassword:next},null,null,f.db.executor)).toEqual({status:400,body:{state:'invalid'}});
});

it('keeps contact edits to Employees: an Owner proof reads nothing', async()=>{
 expect((await readNativeContact(owner,f.db.executor)).status).toBe(503);
});

it.each([['Employee',employee],['Owner',owner]] as const)('lets an %s change their password once and ends every session of theirs', async(_role,proof)=>{
 const id=proof.employee.id,send=(body:Record<string,string>)=>changeNativePassword(proof,body,null,null,f.db.executor);
 const others=id==='c34-a'?'c34-owner':'c34-a',othersBefore=await sessions(others);
 expect(await send({currentPassword:'incorrect fictional password',newPassword:next,confirmation:next})).toEqual({status:422,body:{state:'wrong_password'}});
 expect(await send({currentPassword:current,newPassword:next,confirmation:'something else'})).toEqual({status:422,body:{state:'mismatch'}});
 expect(await send({currentPassword:current,newPassword:current,confirmation:current})).toEqual({status:422,body:{state:'same_password'}});
 expect(await send({currentPassword:current,newPassword:'short',confirmation:'short'})).toEqual({status:422,body:{state:'policy',reason:'too_short'}});
 // None of those ended the session or changed the password.
 expect(await sessions(id)).toBeGreaterThan(0);
 expect(await send({currentPassword:current,newPassword:next,confirmation:next})).toEqual({status:200,body:{state:'changed'}});
 const [stored]=await f.q<{h:string}>('SELECT password_hash AS h FROM employee_credentials WHERE employee_id=$1',[id]);
 expect(await verifyPassword(next,stored.h)).toBe(true);
 expect(await sessions(id)).toBe(0);
 expect(await sessions(others)).toBe(othersBefore);
 // The same request again (a lost reply) finds the session gone: the app signs in with the new password.
 expect(await send({currentPassword:current,newPassword:next,confirmation:next})).toEqual({status:401,body:{state:'session_ended'}});
});
