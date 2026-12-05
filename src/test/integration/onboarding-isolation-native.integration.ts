import {beforeAll,afterAll,beforeEach,afterEach,it,expect,rs} from '@rstest/core';
// The native API never reads cookies; the mock only proves that nothing falls back to them.
rs.mock('next/headers',()=>({cookies:async()=>({get:()=>undefined,getAll:()=>[]}),headers:async()=>new Headers()}));
import {ownedWorkspaceFixture} from './onboarding-workspace-fixture';
import {withWorkspaceBinding} from '@/lib/workspace-routing/context.server';
import {nativeSignIn,nativeSignOut} from '@/lib/native-api/session.server';
import {withNativeEmployee,nativeJson} from '@/lib/native-api/http.server';
import type {SqlExecutor} from '@/lib/notifications/types';

// Two fictional companies on owned loopback Postgres. Each has an Employee with the same ID, so only the company
// binding (host, workspace, incarnation) can tell their sessions apart.
let f:Awaited<ReturnType<typeof ownedWorkspaceFixture>>;
beforeAll(async()=>{
 f=await ownedWorkspaceFixture();
 for(const c of f.companies){
  await c.db.pool.query(`ALTER TABLE employees ADD first_name text,ADD last_name text DEFAULT 'Example',ADD role text DEFAULT 'EMPLOYEE',ADD primary_location_id text DEFAULT 'LOC-1',ADD active boolean DEFAULT true; UPDATE employees SET first_name=label; CREATE TABLE employee_sessions(token_hash text PRIMARY KEY,employee_id text REFERENCES employees(id),expires_at timestamptz); GRANT SELECT,INSERT,DELETE ON employee_sessions TO ${c.role}`);
  await c.db.pool.query(`CREATE TABLE employee_credentials(employee_id text PRIMARY KEY REFERENCES employees(id),password_hash text NOT NULL,must_change_password boolean NOT NULL DEFAULT false); INSERT INTO employee_credentials VALUES('EMP-1','fictional-hash',false); GRANT SELECT ON employee_credentials TO ${c.role}`);
 }
});
afterAll(async()=>{await f?.close();});
beforeEach(()=>{
 for(const [key,value] of Object.entries({NEVORA_WORKSPACE_MODE:'isolated',NEVORA_ONBOARDING_ENVIRONMENT:'test',NEVORA_PORTAL_BASE_DOMAIN:f.config.portalBaseDomain,NEVORA_CONTROL_DATABASE_URL:f.control.connectionUrl,NEVORA_ONBOARDING_TOKEN_ENCRYPTION_KEY:f.config.encryptionKey,NEVORA_WORKSPACE_TOKEN_SECRET:f.config.tokenKey,NEVORA_ONBOARDING_ENABLED:'false'}))rs.stubEnv(key,value);
});
afterEach(()=>{rs.unstubAllEnvs();});

type Company=(typeof f.companies)[number];
const label=(c:Company)=>c===f.companies[0]?'Company A':'Company B';
/** The password check is the web's and is covered elsewhere; here it is a fixed verified result. The executor writes
 * only the session digest into the signing-in company's own database, as the real transaction does. */
async function signIn(c:Company){
 const executor=():SqlExecutor=>({query:async()=>[],transaction:async(statements:{text:string;values:unknown[]}[])=>{const insert=statements.at(-1)!;await c.db.pool.query(insert.text,insert.values);return [];}} as unknown as SqlExecutor);
 const employee={id:'EMP-1',first_name:label(c),last_name:'Example',role:'EMPLOYEE',active:true,must_change_password:false,updated_at:'1',password_hash:'fictional-hash',password_updated_at:'1'};
 const result=await withWorkspaceBinding(c.binding,()=>nativeSignIn('EMP-1','fictional',null,{check:async()=>({state:'verified',employee} as never),executor}));
 if(result.state!=='signed_in')throw Error('fictional sign-in failed: '+result.state);
 return result.token;
}
function me(c:Company|null,token:string){
 const origin=c?.origin??'https://unknown.'+f.config.portalBaseDomain;
 const request=new Request(origin+'/api/mobile/v1/employee/me',{headers:{host:new URL(origin).host,authorization:'Bearer '+token}});
 const run=()=>withNativeEmployee(request,false,async proof=>nativeJson({id:proof.employee.id,firstName:proof.employee.firstName}));
 return c?withWorkspaceBinding(c.binding,run):run();
}

it('seals a native session to the company that issued it and reads that company’s own Employee',async()=>{
 const [a,b]=f.companies,token=await signIn(a);
 expect(token).toMatch(/^nw1_v1\./);
 const own=await me(a,token);
 expect([own.status,await own.json()]).toEqual([200,{id:'EMP-1',firstName:label(a)}]);
 // The same Employee ID exists at company B, and the copied token is still refused there.
 const copied=await me(b,token);
 expect([copied.status,await copied.json()]).toEqual([401,{apiVersion:1,state:'session_ended'}]);
});

it('keeps two companies’ sessions apart when both sign in, and signs each out on its own',async()=>{
 const [a,b]=f.companies,ta=await signIn(a),tb=await signIn(b);
 expect(await (await me(a,ta)).json()).toEqual({id:'EMP-1',firstName:label(a)});
 expect(await (await me(b,tb)).json()).toEqual({id:'EMP-1',firstName:label(b)});
 await withWorkspaceBinding(b.binding,()=>nativeSignOut(ta)); // A's token presented at B ends nothing at either company.
 expect((await me(a,ta)).status).toBe(200);
 await withWorkspaceBinding(a.binding,()=>nativeSignOut(ta));
 expect((await me(a,ta)).status).toBe(401);
 expect((await me(b,tb)).status).toBe(200);
});

it('refuses a raw single-company token and a host that belongs to no company',async()=>{
 const a=f.companies[0];
 const raw=await me(a,'A'.repeat(43));
 expect([raw.status,await raw.json()]).toEqual([401,{apiVersion:1,state:'session_ended'}]);
 const token=await signIn(a),nowhere=await me(null,token);
 expect([nowhere.status,await nowhere.json()]).toEqual([404,{apiVersion:1,state:'not_found'}]);
});

// Last: an incarnation only moves forward, so this company stays restored for the rest of the file.
it('ends a company’s native sessions when its registry incarnation changes',async()=>{
 const a=f.companies[0],token=await signIn(a);
 await f.control.pool.query('UPDATE nevora_onboarding.workspace_registry SET incarnation=incarnation+1,revision=revision+1 WHERE id=$1',[a.id]);
 await a.db.pool.query('UPDATE onboarding_workspace_identity SET incarnation=incarnation+1');
 const {resolveWorkspaceBinding}=await import('@/lib/workspace-routing/resolver.server');
 const restored=await resolveWorkspaceBinding({origin:a.origin},f.store,f.config);
 const request=new Request(a.origin+'/api/mobile/v1/employee/me',{headers:{host:new URL(a.origin).host,authorization:'Bearer '+token}});
 const response=await withWorkspaceBinding(restored,()=>withNativeEmployee(request,false,async()=>nativeJson({})));
 expect([response.status,await response.json()]).toEqual([401,{apiVersion:1,state:'session_ended'}]);
});
