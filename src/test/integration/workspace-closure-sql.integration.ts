// Company closure and Owner transfer (Phase 0B, Jose Dec 5, 2026; docs/native/company-closure-contract.md).
// Every statement runs on a disposable PostgreSQL with fictional people. Billing is a recorded fake: commerce has its
// own tests (services/commerce/closure-route.test.ts), and no Stripe call or real email is made here.
import {createHash,randomUUID} from 'node:crypto';
import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
import type {SqlExecutor,SqlStatement} from '../../lib/notifications/types';
const context=await rs.hoisted(async()=>({executor:null as SqlExecutor|null}));
rs.mock('@/lib/db',()=>{
 const statement=(text:string,values:readonly unknown[]=[])=>({statement:{text,values},then:(yes:(r:unknown[])=>unknown,no:(e:unknown)=>unknown)=>context.executor!.query({text,values}).then(yes,no)});
 const tagged=Object.assign((strings:TemplateStringsArray,...values:unknown[])=>statement(strings.reduce((t,p,i)=>t+(i?'$'+i:'')+p,''),values),{
  query:statement,transaction:(queries:{statement:SqlStatement}[])=>context.executor!.transaction(queries.map(q=>q.statement)),
 });
 return {getDb:()=>tagged,queryRows:(r:unknown)=>r};
});
rs.mock('next/headers',()=>({cookies:async()=>({get:()=>undefined,set:()=>undefined,delete:()=>undefined}),headers:async()=>new Headers({'x-forwarded-for':'198.51.100.7'})}));
rs.mock('next/navigation',()=>({redirect:(destination:string)=>{throw Object.assign(new Error('redirect'),{destination});},notFound:()=>{throw new Error('notFound');}}));
import {createDisposableExchangeDatabase} from './local-postgres';
import {seedOwnedApp,seedOwnedScenarioOwner,TEST_PASSWORD} from './owned-app-fixture';
import {fixtureProof} from './shift-change-api';
import {hashPassword} from '../../lib/auth/password';
import {prepareSession} from '../../lib/auth/session-issuance';
import {nativeSignIn} from '../../lib/native-api/session.server';
import {login} from '../../app/login/actions';
import {POLICY_VERSION} from '../../lib/legal/policies';
import {saveEmployeeCoreAccessProfile} from '../../lib/company-access/employee-profile.server';
import {readOperationalEmployeeProfile} from '../../lib/company-access/operational-read.server';
import {cancelClosure,checkOwnerTransfer,closureStatus,finalizeDueClosures,requestClosure,type ClosureDeps} from '../../lib/workspace-closure/service.server';
import {workspaceClosed} from '../../lib/workspace-closure/state.server';
import {sendClosureNotices} from '../../lib/workspace-closure/notices.server';
import type {ClosureBilling} from '../../lib/commerce/closure.server';

let db:Awaited<ReturnType<typeof createDisposableExchangeDatabase>>;
const q=<T=Record<string,unknown>>(text:string,values:readonly unknown[]=[])=>db.executor.query<T>({text,values});
const hash=(token:string)=>createHash('sha256').update(token).digest('hex');
const later=()=>new Date(Date.now()+10*86400000).toISOString();
let billing:ClosureBilling;let billingCalls:[string,string][];let billingFails=false;
const deps=():Partial<ClosureDeps>=>({executor:()=>db.executor,readBilling:async()=>billing,
 changeBilling:async(operation,mode)=>{billingCalls.push([operation,mode]);if(billingFails)throw Error('commerce down');return 'done';}});
const owner='QAOWNER',ownerToken=hash('closure-owner-phone');
const close=(mode:'now'|'period_end',operationId:string=randomUUID(),password=TEST_PASSWORD)=>
 requestClosure({ownerId:owner,sessionTokenHash:ownerToken,password,mode,operationId,channel:'ios',policyVersion:POLICY_VERSION},deps());
const count=async(text:string,values:readonly unknown[]=[])=>(await q<{n:number}>(`SELECT count(*)::int AS n FROM ${text}`,values))[0].n;

beforeEach(async()=>{
 db=await createDisposableExchangeDatabase({mode:'current-runtime'});context.executor=db.executor;billingCalls=[];billingFails=false;
 billing={source:'trial',periodEnd:later()};
 await seedOwnedApp(db.executor);
 const passwordHash=await hashPassword(TEST_PASSWORD);
 // Ana has an email, Luis has none, Old is inactive, New still has a temporary password.
 for(const [id,role,email,active,temporary] of [['CL-ANA','EMPLOYEE','ana@example.test',true,false],['CL-LUIS','MANAGER',null,true,false],
  ['CL-OLD','EMPLOYEE','old@example.test',false,false],['CL-NEW','LEAD','new@example.test',true,true]] as const){
  await q("INSERT INTO employees(id,first_name,last_name,phone,email,role,primary_location_id,active) VALUES($1,'Fictional',$1,'555-0181',$2,$3,'loc-1',$4)",[id,email,role,active]);
  await q('INSERT INTO employee_credentials(employee_id,password_hash,must_change_password) VALUES($1,$2,$3)',[id,passwordHash,temporary]);
  await q("INSERT INTO employee_location_eligibility VALUES($1,'loc-1')",[id]);
 }
 await q("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 day'),($3,'CL-ANA',clock_timestamp()+interval '1 day')",[ownerToken,owner,hash('ana-phone')]);
 await q("INSERT INTO calendar_subscriptions(id,workspace_id,employee_id,digest,generation,allowed_location_ids) VALUES(gen_random_uuid(),'workspace-fuel','CL-ANA',$1,gen_random_uuid(),ARRAY['loc-1'])",[hash('calendar:CL-ANA')]);
});
afterEach(async()=>{context.executor=null;await db.dispose();});

it('shows the only Owner what closing means and who could take over',async()=>{
 const status=await closureStatus(owner,deps());
 expect(status).toMatchObject({onlyOwner:true,company:'Northside QA Workforce',billing,closure:null});
 expect(status!.candidates.map(c=>c.id).sort()).toEqual(['CL-ANA','CL-LUIS']);
 expect(status!.candidates[0].version).toEqual(expect.any(String));
});

it('closes now in one commit: company inactive, every session and feed ended, notices queued, Owner deletion saved',async()=>{
 const operationId=randomUUID();
 const result=await close('now',operationId);
 expect(result).toMatchObject({outcome:'closed',closure:{reference:expect.stringMatching(/^CLS-[A-HJ-NP-Z2-9]{8}$/),status:'closed'},
  deletionReference:expect.stringMatching(/^DEL-[A-HJ-NP-Z2-9]{8}$/)});
 // A trial has nothing that renews; the call is still made, best effort.
 expect(billingCalls).toEqual([[operationId,'now']]);
 expect(await q('SELECT active FROM workspaces')).toEqual([{active:false}]);
 expect(await count('employee_sessions')).toBe(0);
 expect(await q("SELECT revoked_at IS NOT NULL AS revoked FROM calendar_subscriptions WHERE employee_id='CL-ANA'")).toEqual([{revoked:true}]);
 expect((await q<{employee_id:string}>('SELECT employee_id FROM workspace_closure_notices ORDER BY employee_id')).map(r=>r.employee_id)).toEqual(['CL-ANA','CL-LUIS','CL-NEW']);
 expect(await q("SELECT channel,status FROM account_deletion_requests WHERE employee_id=$1",[owner])).toEqual([{channel:'ios',status:'received'}]);
 // A retry after a lost reply returns the same closure and changes nothing more.
 expect(await close('now',operationId)).toEqual(result);
 expect(await count('workspace_closures')).toBe(1);
 expect(await count('account_deletion_requests')).toBe(1);
 expect(await workspaceClosed(db.executor)).toBe(true);

 // Sign-in says closed only after the right password, on the app and the web, and issues nothing.
 expect(await nativeSignIn('cl-ana',TEST_PASSWORD,'198.51.100.7')).toEqual({state:'workspace_closed'});
 expect(await nativeSignIn('cl-ana','wrong-fictional','198.51.100.7')).toEqual({state:'invalid'});
 const web=new FormData();web.set('employeeId','CL-ANA');web.set('password',TEST_PASSWORD);
 await expect(login(web)).rejects.toMatchObject({destination:'/login?error=closed'});
 const [reviewed]=await q<{updated_at:string;password_hash:string;password_updated_at:string}>("SELECT e.updated_at::text,c.password_hash,c.password_updated_at::text FROM employees e JOIN employee_credentials c ON c.employee_id=e.id WHERE e.id='CL-ANA'");
 const issuance=prepareSession('CL-ANA',reviewed);
 await expect(db.executor.transaction([...issuance.guards,issuance.insert])).rejects.toThrow(/session_workspace_closed/);
 expect(await count('employee_sessions')).toBe(0);

 // Notices: one email each, a person without an address is skipped, a retry sends nothing twice.
 const sent:string[]=[];const sender={origin:'http://localhost:3000',send:async(email:string,message:{subject:string})=>{sent.push(`${email}|${message.subject}`);}};
 expect(await sendClosureNotices(sender,db.executor)).toEqual({sent:2,skipped:1,failed:0});
 expect(sent.map(s=>s.split('|')[0]).sort()).toEqual(['ana@example.test','new@example.test']);
 expect(sent[0]).toContain('Northside QA Workforce closed its NEVORA account');
 expect(await sendClosureNotices(sender,db.executor)).toEqual({sent:0,skipped:0,failed:0});
});

it('fences a sign-in that verified its password before the closing commit',async()=>{
 const [reviewed]=await q<{updated_at:string;password_hash:string;password_updated_at:string}>("SELECT e.updated_at::text,c.password_hash,c.password_updated_at::text FROM employees e JOIN employee_credentials c ON c.employee_id=e.id WHERE e.id='CL-ANA'");
 const issuance=prepareSession('CL-ANA',reviewed);
 expect(await close('now')).toMatchObject({outcome:'closed'});
 await expect(db.executor.transaction([...issuance.guards,issuance.insert])).rejects.toThrow(/session_login_changed|session_workspace_closed/);
 expect(await count('employee_sessions')).toBe(0);
});

it('refuses without changing anything: wrong password, another usable Owner, no period, billing that cannot confirm',async()=>{
 expect(await close('now',randomUUID(),'wrong-fictional')).toEqual({outcome:'wrong_password'});
 billing={source:'none',periodEnd:null};
 expect(await close('period_end')).toEqual({outcome:'refused',reason:'no_period'});
 billing={source:'stripe',periodEnd:later()};billingFails=true;
 expect(await close('now')).toEqual({outcome:'billing_unavailable'});
 billingFails=false;billingCalls=[];
 await seedOwnedScenarioOwner(db.executor,'CLOSURE');
 expect(await close('now')).toEqual({outcome:'refused',reason:'other_owners'});
 expect((await closureStatus(owner,deps()))?.onlyOwner).toBe(false);
 expect(billingCalls).toEqual([]);
 expect(await count('workspace_closures')).toBe(0);
 expect(await q('SELECT active FROM workspaces')).toEqual([{active:true}]);
 expect(await count("employee_sessions WHERE employee_id=$1",[owner])).toBe(1);
});

it('schedules a paid company for the period end, undoes it, and closes it when the date comes',async()=>{
 billing={source:'stripe',periodEnd:later()};
 const first=randomUUID();
 const scheduled=await close('period_end',first);
 expect(scheduled).toMatchObject({outcome:'scheduled',closure:{status:'scheduled',closesAt:billing.periodEnd}});
 expect(billingCalls).toEqual([[first,'period_end']]);
 // Nothing else changes until the date: the company and every session stay.
 expect(await q('SELECT active FROM workspaces')).toEqual([{active:true}]);
 expect(await count('employee_sessions')).toBe(2);
 expect(await workspaceClosed(db.executor)).toBe(false);
 expect((await closureStatus(owner,deps()))?.closure).toMatchObject({status:'scheduled'});
 expect(await close('period_end')).toEqual({outcome:'refused',reason:'already_scheduled'});

 const undo=randomUUID();
 expect(await cancelClosure({ownerId:owner,operationId:undo},deps())).toEqual({outcome:'cancelled'});
 expect(billingCalls.at(-1)).toEqual([undo,'resume']);
 expect(await cancelClosure({ownerId:owner,operationId:undo},deps())).toEqual({outcome:'cancelled'});
 expect(await cancelClosure({ownerId:owner,operationId:randomUUID()},deps())).toEqual({outcome:'refused',reason:'not_scheduled'});

 // Schedule again, then let the date pass.
 const second=randomUUID();
 expect(await close('period_end',second)).toMatchObject({outcome:'scheduled'});
 await q("UPDATE workspace_closures SET closes_at=clock_timestamp()-interval '1 second' WHERE operation_id=$1",[second]);
 expect(await workspaceClosed(db.executor)).toBe(true);
 expect(await nativeSignIn('cl-ana',TEST_PASSWORD,'198.51.100.7')).toEqual({state:'workspace_closed'});
 expect(await cancelClosure({ownerId:owner,operationId:randomUUID()},deps())).toEqual({outcome:'refused',reason:'too_late'});
 billingCalls=[];
 expect(await finalizeDueClosures(deps())).toBe(1);
 expect(billingCalls).toEqual([[second,'now']]);
 expect(await finalizeDueClosures(deps())).toBe(0);
 expect(await q('SELECT active FROM workspaces')).toEqual([{active:false}]);
 expect(await count('employee_sessions')).toBe(0);
 expect(await q("SELECT status FROM workspace_closures ORDER BY created_at")).toEqual([{status:'cancelled'},{status:'closed'}]);
 expect(await count("account_deletion_requests WHERE employee_id=$1",[owner])).toBe(1);
});

it('makes an activated person Owner with the web\'s own command, after which the first Owner may leave',async()=>{
 expect(await checkOwnerTransfer({ownerId:owner,employeeId:'CL-ANA',password:'wrong-fictional'},db.executor)).toBe('wrong_password');
 expect(await checkOwnerTransfer({ownerId:owner,employeeId:'CL-NEW',password:TEST_PASSWORD},db.executor)).toBe('not_eligible');
 expect(await checkOwnerTransfer({ownerId:owner,employeeId:'CL-OLD',password:TEST_PASSWORD},db.executor)).toBe('not_eligible');
 expect(await checkOwnerTransfer({ownerId:owner,employeeId:'CL-ANA',password:TEST_PASSWORD},db.executor)).toBe('ok');
 const proof=await fixtureProof(db.executor,owner);
 const read=await readOperationalEmployeeProfile(proof,'CL-ANA',db.executor);
 if(read.state!=='ready')throw Error('expected the profile');
 const person=read.data.profile;
 const [version]=await q<{v:string}>("SELECT GREATEST(updated_at,contact_updated_at)::text AS v FROM employees WHERE id='CL-ANA'");
 const result=await saveEmployeeCoreAccessProfile(proof,{operationId:randomUUID(),employeeId:'CL-ANA',expectedEmployeeUpdatedAt:version.v,
  profile:{firstName:person.firstName,lastName:person.lastName,phone:person.phone,email:person.email??null,role:'OWNER',active:true,primaryLocationId:person.primaryLocationId}});
 expect(result.state).toBe('saved');
 expect(await q("SELECT role FROM employees WHERE id='CL-ANA'")).toEqual([{role:'OWNER'}]);
 expect((await closureStatus(owner,deps()))?.onlyOwner).toBe(false);
 // A stale version is refused, as on the web.
 const again=await saveEmployeeCoreAccessProfile(proof,{operationId:randomUUID(),employeeId:'CL-LUIS',expectedEmployeeUpdatedAt:'2000-01-01 00:00:00+00',
  profile:{firstName:'Fictional',lastName:'CL-LUIS',phone:'555-0181',email:null,role:'OWNER',active:true,primaryLocationId:'loc-1'}});
 expect(again.state).toBe('conflict');
});
