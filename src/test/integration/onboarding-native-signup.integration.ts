import {it,expect,rs} from '@rstest/core';
import {randomUUID} from 'node:crypto';
// The native API never reads cookies or request headers through Next; the mocks only prove nothing falls back to them.
rs.mock('next/headers',()=>({cookies:async()=>({get:()=>undefined,getAll:()=>[]}),headers:async()=>new Headers()}));
import {onboardingJourneyFixture} from './onboarding-journey-fixture';
import {nativeSignupHandlers} from '@/lib/native-api/signup.server';
import {registrationHttpHandlers} from '@/lib/onboarding/registration-http.server';
import {provisioningHttpHandlers} from '@/lib/onboarding/provisioning/http.server';
import {ownerActivationHttpHandlers} from '@/lib/onboarding/owner-activation-http.server';
import {claimProvisioningJob} from '@/lib/onboarding/provisioning/store.server';
import {runProvisioningJob} from '@/lib/onboarding/provisioning/orchestrator.server';
import {runOwnerActivationWorker} from '@/lib/onboarding/owner-activation.server';
import {resolveWorkspaceBinding} from '@/lib/workspace-routing/resolver.server';
import {withWorkspaceBinding} from '@/lib/workspace-routing/context.server';
import {POST as signInRoute} from '@/app/api/mobile/v1/auth/sign-in/route';
import {GET as ownerMeRoute} from '@/app/api/mobile/v1/owner/me/route';

type Fixture=Awaited<ReturnType<typeof onboardingJourneyFixture>>;
const SIGNUP='https://signup.example.invalid';
/** The adapter wired to the fixture's real control store, with mail captured instead of sent. */
function native(f:Fixture,mail:{proof:string;sent:number}){
 const delivery={async send(m:{proof:string}){mail.proof=m.proof;mail.sent++;return {providerAccepted:true as const};}};
 return nativeSignupHandlers(()=>({config:f.config,senderConfigured:true,admission:{mode:'open'},
  registration:registrationHttpHandlers({config:f.config,store:f.store,delivery,admission:{mode:'open'}}),
  provisioning:provisioningHttpHandlers({config:f.config,store:f.store}),
  activation:ownerActivationHttpHandlers({config:f.config,store:f.store})}));
}
const post=(origin:string,path:string,body:unknown,session?:string)=>new Request(origin+'/api/mobile/v1/'+path,{method:'POST',headers:{'content-type':'application/json',...(session?{'x-nevora-signup':session}:{})},body:JSON.stringify(body)});
const get=(origin:string,path:string,session?:string)=>new Request(origin+'/api/mobile/v1/'+path,{headers:session?{'x-nevora-signup':session}:{}});
const read=async(r:Response)=>({status:r.status,body:await r.json() as Record<string,unknown>});
function env(f:Fixture){for(const [k,v] of Object.entries({NEVORA_WORKSPACE_MODE:'isolated',NEVORA_ONBOARDING_ENVIRONMENT:'test',NEVORA_PORTAL_BASE_DOMAIN:f.config.portalBaseDomain,NEVORA_CONTROL_DATABASE_URL:f.db.connectionUrl,NEVORA_ONBOARDING_TOKEN_ENCRYPTION_KEY:f.config.encryptionKey,NEVORA_WORKSPACE_TOKEN_SECRET:f.config.workspaceTokenKey}))rs.stubEnv(k,v);}

/** Registration through verification: the app's first two screens. Returns the signup session. */
async function verified(f:Fixture,h:ReturnType<typeof native>,mail:{proof:string;sent:number},email:string){
 const registration={schemaVersion:1,operationId:randomUUID(),email,locale:'en',termsVersion:f.config.termsVersion,privacyVersion:f.config.privacyVersion};
 expect(await read(await h.register(post(SIGNUP,'signup/registration',registration)))).toMatchObject({status:202,body:{apiVersion:1,state:'verification_requested'}});
 // A lost reply is replayed with the identical body and changes nothing.
 expect(await read(await h.register(post(SIGNUP,'signup/registration',registration)))).toMatchObject({status:202,body:{state:'verification_requested'}});
 expect(mail.sent).toBe(1);
 const claim={schemaVersion:1,operationId:randomUUID(),proof:mail.proof};
 const first=await read(await h.verify(post(SIGNUP,'signup/verification',claim)));
 expect(first).toMatchObject({status:200,body:{apiVersion:1,state:'verified',snapshot:{registrationState:'EMAIL_VERIFIED'}}});
 const token=first.body.signupToken as string;expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
 // Replaying the same claim (the reply was lost) returns the same session; a new claim of a used link does not.
 expect((await read(await h.verify(post(SIGNUP,'signup/verification',claim)))).body.signupToken).toBe(token);
 expect(await read(await h.verify(post(SIGNUP,'signup/verification',{...claim,operationId:randomUUID()})))).toMatchObject({status:400,body:{state:'invalid'}});
 return {token,snapshot:first.body.snapshot as {version:string}};
}

it('creates a company from the iPhone: verify, set up, activate the Owner and sign in at the new company',async()=>{
 const f=await onboardingJourneyFixture();env(f);const mail={proof:'',sent:0},h=native(f,mail);
 try{
  expect(await read(h.config(get(SIGNUP,'signup')))).toMatchObject({status:200,body:{apiVersion:1,state:'open',terms:{version:f.config.termsVersion}}});
  const {token,snapshot}=await verified(f,h,mail,'owner-north@example.invalid');
  // Resume: the app relaunches and asks where the signup stands.
  expect(await read(await h.current(get(SIGNUP,'signup/current',token)))).toMatchObject({status:200,body:{state:'ready',snapshot:{registrationState:'EMAIL_VERIFIED'}}});
  expect((await h.current(get(SIGNUP,'signup/current'))).status).toBe(401);

  const workspace={schemaVersion:1,operationId:randomUUID(),expectedVersion:snapshot.version,payload:{businessName:'Fictional North Bakery',timeZone:'America/Puerto_Rico',requestedSlug:'north-bakery',initialLocation:{name:'Main Street',shortName:'Main',key:'main-street'},ownerProfile:{id:'MARISOL',firstName:'Marisol',lastName:'Vega',phone:'787-555-0101'}}};
  const reserved=await read(await h.createWorkspace(post(SIGNUP,'signup/workspace',workspace,token)));
  expect(reserved).toMatchObject({status:202,body:{state:'pending',operationId:workspace.operationId}});
  // Same command again (lost reply): the same operation. A second company for this registration: refused.
  expect((await read(await h.createWorkspace(post(SIGNUP,'signup/workspace',workspace,token)))).body).toMatchObject({state:'pending',operationId:workspace.operationId});
  const second=await read(await h.createWorkspace(post(SIGNUP,'signup/workspace',{...workspace,operationId:randomUUID(),payload:{...workspace.payload,requestedSlug:'north-bakery-two'}},token)));
  expect(second).toMatchObject({status:409,body:{state:'conflict'}});

  const job=await claimProvisioningJob(f.provisionerStore,f.config);expect(job).not.toBeNull();
  expect((await runProvisioningJob(job!,{store:f.provisionerStore,config:f.config,provider:f.provider,connect:f.provider.connect})).state).toBe('complete');
  const op=(await f.db.pool.query('SELECT * FROM nevora_onboarding.provisioning_operations WHERE operation_id=$1',[workspace.operationId])).rows[0];
  await f.connectCompany(op.workspace_id,f.provider.resources.get(op.resource.projectId)!.db.connectionUrl);
  const progress=await read(await h.operation(get(SIGNUP,'signup/operations/'+workspace.operationId,token),workspace.operationId));
  expect(progress).toMatchObject({status:202,body:{state:'pending',stage:'OWNER_ACTIVATION_REQUIRED'}});
  // A relaunch that lost the operation ID reads the same progress as `current`.
  expect(await read(await h.operation(get(SIGNUP,'signup/operations/current',token),'current'))).toMatchObject({status:202,body:{operationId:workspace.operationId,stage:'OWNER_ACTIVATION_REQUIRED'}});

  const grantCommand={schemaVersion:1,operationId:randomUUID()};
  const work=async()=>{for(let i=0;i<20;i++){await f.db.pool.query('UPDATE nevora_onboarding.provisioning_operations SET not_before=clock_timestamp()');const r=await runOwnerActivationWorker({store:f.provisionerStore,config:f.config,connect:f.provider.connect});if(r.state==='idle'||r.operationId===workspace.operationId)return;}};
  let grant=await read(await h.grant(post(SIGNUP,'signup/owner-grant',grantCommand,token)));
  if(grant.body.state!=='ready'){expect(grant.body.state).toBe('pending');await work();grant=await read(await h.grant(post(SIGNUP,'signup/owner-grant',grantCommand,token)));}
  const origin='https://north-bakery.'+f.config.portalBaseDomain;
  expect(grant).toMatchObject({status:200,body:{apiVersion:1,state:'ready',origin}});
  expect(grant.body).not.toHaveProperty('url');

  const password='Fictional Owner passphrase 123!',activation={schemaVersion:1,operationId:randomUUID(),proof:grant.body.proof,password};
  // Activation answers only at the company, never on the signup origin.
  expect((await h.activate(post(SIGNUP,'signup/activation',activation))).status).toBe(404);
  let activated=await read(await h.activate(post(origin,'signup/activation',activation)));
  for(let i=0;i<5&&activated.body.state!=='activated';i++){await work();activated=await read(await h.activate(post(origin,'signup/activation',activation)));}
  expect(activated).toMatchObject({status:200,body:{state:'activated',employeeId:'MARISOL',nextAction:'SIGN_IN'}});
  await work();

  // The app now signs in at the company's origin with the password just set, and lands on Owner Home.
  const binding=await resolveWorkspaceBinding({origin},f.store,f.routing);
  const signIn=await read(await withWorkspaceBinding(binding,()=>signInRoute(post(origin,'auth/sign-in',{employeeId:'marisol',password}))));
  expect(signIn).toMatchObject({status:200,body:{state:'signed_in',employee:{id:'MARISOL',role:'OWNER'}}});
  const bearer=signIn.body.token as string;expect(bearer).toMatch(/^nw1_v1\./);
  const me=await read(await withWorkspaceBinding(binding,()=>ownerMeRoute(new Request(origin+'/api/mobile/v1/owner/me',{headers:{authorization:'Bearer '+bearer}}))));
  expect(me).toMatchObject({status:200,body:{state:'ready',employee:{id:'MARISOL',role:'OWNER'},profile:{workspace:'Fictional North Bakery',locations:['Main Street']}}});
  // The signup session still reads its state after the company exists, so a relaunch knows setup moved past email.
  const after=await read(await h.current(get(SIGNUP,'signup/current',token)));
  expect(after.status).toBe(200);expect((after.body.snapshot as {registrationState:string}).registrationState).not.toBe('EMAIL_VERIFIED');
 }finally{rs.unstubAllEnvs();await f.close();}
});

it('keeps two companies created from two phones apart, each Owner signed in only at their own',async()=>{
 const f=await onboardingJourneyFixture();env(f);
 try{
  const owners=[];
  for(const [slug,email] of [['alpha-cafe','alpha@example.invalid'],['beta-cafe','beta@example.invalid']]){
   const mail={proof:'',sent:0},h=native(f,mail),{token,snapshot}=await verified(f,h,mail,email);
   const workspace={schemaVersion:1,operationId:randomUUID(),expectedVersion:snapshot.version,payload:{businessName:'Fictional '+slug,timeZone:'America/Puerto_Rico',requestedSlug:slug,initialLocation:{name:'Main',shortName:'Main',key:'main'},ownerProfile:{id:'OWNER-1',firstName:'Fictional',lastName:'Owner',phone:'787-555-0101'}}};
   expect((await read(await h.createWorkspace(post(SIGNUP,'signup/workspace',workspace,token)))).body.state).toBe('pending');
   expect((await runProvisioningJob((await claimProvisioningJob(f.provisionerStore,f.config))!,{store:f.provisionerStore,config:f.config,provider:f.provider,connect:f.provider.connect})).state).toBe('complete');
   const op=(await f.db.pool.query('SELECT * FROM nevora_onboarding.provisioning_operations WHERE operation_id=$1',[workspace.operationId])).rows[0];
   await f.connectCompany(op.workspace_id,f.provider.resources.get(op.resource.projectId)!.db.connectionUrl);
   const grantCommand={schemaVersion:1,operationId:randomUUID()},work=async()=>{for(let i=0;i<20;i++){await f.db.pool.query('UPDATE nevora_onboarding.provisioning_operations SET not_before=clock_timestamp()');const r=await runOwnerActivationWorker({store:f.provisionerStore,config:f.config,connect:f.provider.connect});if(r.state==='idle'||r.operationId===workspace.operationId)return;}};
   let grant=await read(await h.grant(post(SIGNUP,'signup/owner-grant',grantCommand,token)));
   if(grant.body.state!=='ready'){await work();grant=await read(await h.grant(post(SIGNUP,'signup/owner-grant',grantCommand,token)));}
   const origin=grant.body.origin as string,password='Fictional '+slug+' passphrase 123!',activation={schemaVersion:1,operationId:randomUUID(),proof:grant.body.proof,password};
   let activated=await read(await h.activate(post(origin,'signup/activation',activation)));
   for(let i=0;i<5&&activated.body.state!=='activated';i++){await work();activated=await read(await h.activate(post(origin,'signup/activation',activation)));}
   expect(activated.body.state).toBe('activated');await work();
   const binding=await resolveWorkspaceBinding({origin},f.store,f.routing);
   const signIn=await read(await withWorkspaceBinding(binding,()=>signInRoute(post(origin,'auth/sign-in',{employeeId:'OWNER-1',password}))));
   expect(signIn.status).toBe(200);owners.push({slug,origin,binding,bearer:signIn.body.token as string});
  }
  const [a,b]=owners,me=(o:typeof a,bearer:string)=>withWorkspaceBinding(o.binding,()=>ownerMeRoute(new Request(o.origin+'/api/mobile/v1/owner/me',{headers:{authorization:'Bearer '+bearer}})));
  expect((await read(await me(a,a.bearer))).body).toMatchObject({profile:{workspace:'Fictional alpha-cafe'}});
  expect((await read(await me(b,b.bearer))).body).toMatchObject({profile:{workspace:'Fictional beta-cafe'}});
  // Same Owner ID at both companies; each token opens only its own.
  expect((await me(b,a.bearer)).status).toBe(401);
  expect((await me(a,b.bearer)).status).toBe(401);
  // Alpha's password does not sign in at Beta.
  expect((await withWorkspaceBinding(b.binding,()=>signInRoute(post(b.origin,'auth/sign-in',{employeeId:'OWNER-1',password:'Fictional alpha-cafe passphrase 123!'})))).status).toBe(401);
 }finally{rs.unstubAllEnvs();await f.close();}
});
