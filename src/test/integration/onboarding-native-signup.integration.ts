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
import {GET as teamRoute,POST as addRoute} from '@/app/api/mobile/v1/owner/team/route';
import {GET as personRoute,POST as editRoute} from '@/app/api/mobile/v1/owner/team/[employeeId]/route';
import {POST as statusRoute} from '@/app/api/mobile/v1/owner/team/[employeeId]/status/route';
import {POST as invitationRoute} from '@/app/api/mobile/v1/owner/team/[employeeId]/invitation/route';
import {POST as activationRoute} from '@/app/api/mobile/v1/auth/activation/route';
import {neonNotificationExecutor} from '@/lib/data/notification-transactions';
import {getWorkspace} from '@/lib/data/workspaces';
import {GET as employeeMeRoute} from '@/app/api/mobile/v1/employee/me/route';
import {fakeInvitationSmtp} from './company-access-smtp.test-support';
import * as runtimeConfig from '../../lib/workspace-routing/runtime-config.server';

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
  await teamJourney(origin,binding,bearer);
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

type Binding=Awaited<ReturnType<typeof resolveWorkspaceBinding>>;
/** The new Owner adds their first person and invites them from the phone; the person accepts in the app and signs in. */
async function teamJourney(origin:string,binding:Binding,bearer:string){
 const smtp=await fakeInvitationSmtp();
 try{
  rs.spyOn(runtimeConfig,'workspaceRuntimeEnvironment').mockResolvedValue({...smtp.env,FUEL_PORTAL_ORIGIN:origin});
  const owner=(path:string,body?:unknown)=>new Request(origin+'/api/mobile/v1/'+path,body===undefined?{headers:{authorization:'Bearer '+bearer}}:{method:'POST',headers:{authorization:'Bearer '+bearer,'content-type':'application/json'},body:JSON.stringify(body)});
  const at=<T,>(work:()=>Promise<T>)=>withWorkspaceBinding(binding,work);
  // Two fictional positions: one in use, one retired (the app shows only the first; the web keeps the second).
  const sql=(text:string,values:unknown[])=>at(async()=>neonNotificationExecutor().query({text,values}));
  const workspaceId=(await at(()=>getWorkspace(neonNotificationExecutor()))).id;
  await sql("INSERT INTO positions(id,workspace_id,name,active) VALUES('pos-barista',$1,'Barista',true),('pos-retired',$1,'Retired',false)",[workspaceId]);
  const team=await read(await at(()=>teamRoute(owner('owner/team'))));
  expect(team).toMatchObject({status:200,body:{state:'ready',people:[{id:'MARISOL',role:'OWNER',active:true}],locations:[{name:'Main Street'}]}});
  const locationId=(team.body.locations as {id:string}[])[0].id;
  const add={operationId:randomUUID(),employee:{id:'1',firstName:'Rosa',lastName:'Fictional',phone:'787-555-0123',email:'rosa@example.invalid',role:'EMPLOYEE',locationId,positionIds:[]}};
  expect(await read(await at(()=>addRoute(owner('owner/team',add))))).toMatchObject({status:200,body:{state:'done',employeeId:'1'}});
  // A lost reply: the same operation replays its receipt and adds no one.
  expect(await read(await at(()=>addRoute(owner('owner/team',add))))).toMatchObject({status:200,body:{state:'done',employeeId:'1'}});
  // The same Employee ID again is refused by name.
  expect(await read(await at(()=>addRoute(owner('owner/team',{...add,operationId:randomUUID(),employee:{...add.employee,email:'other@example.invalid'}}))))).toMatchObject({status:400,body:{state:'invalid',reason:'id_or_email_in_use'}});
  // A Manager can't be added from the phone, because the app doesn't serve that role.
  expect((await at(()=>addRoute(owner('owner/team',{...add,operationId:randomUUID(),employee:{...add.employee,id:'2',role:'MANAGER'}})))).status).toBe(400);
  const listed=await read(await at(()=>teamRoute(owner('owner/team'))));
  expect((listed.body.people as {id:string}[]).map(p=>p.id).sort()).toEqual(['1','MARISOL']);

  const person=await read(await at(()=>personRoute(owner('owner/team/1'),{params:Promise.resolve({employeeId:'1'})})));
  expect(person).toMatchObject({status:200,body:{state:'ready',person:{id:'1',firstName:'Rosa',locationName:'Main Street'},invitation:{state:'ready',eligibility:'INVITABLE',canSend:true,current:null}}});
  const inv=person.body.invitation as {employeeVersion:string;revision:number};
  const issue={action:'ISSUE',operationId:randomUUID(),expectedEmployeeVersion:inv.employeeVersion,expectedInvitationRevision:inv.revision};
  const sent=await read(await at(()=>invitationRoute(owner('owner/team/1/invitation',issue),{params:Promise.resolve({employeeId:'1'})})));
  expect(sent).toMatchObject({status:200,body:{state:'done',action:'sent',delivery:'sent'}});
  expect(smtp.messages).toHaveLength(1);
  // Replaying the same tap sends no second email.
  expect((await read(await at(()=>invitationRoute(owner('owner/team/1/invitation',issue),{params:Promise.resolve({employeeId:'1'})})))).body.state).toBe('done');
  expect(smtp.messages).toHaveLength(1);
  const after=await read(await at(()=>personRoute(owner('owner/team/1'),{params:Promise.resolve({employeeId:'1'})})));
  expect(after.body.invitation).toMatchObject({current:{state:'ISSUED'},canCancel:true});

  // The person pastes the link from the email into the app and chooses a password there.
  const body=smtp.messages[0].replace(/=\r\n/g,'').replace(/=3D/g,'=');
  const link=new RegExp(origin.replace(/[.]/g,'\\.')+'/activate#proof=([A-Za-z0-9._-]+)').exec(body);
  expect(link).not.toBeNull();
  const proof=decodeURIComponent(link![1]);
  const activate=(password:string)=>at(()=>activationRoute(new Request(origin+'/api/mobile/v1/auth/activation',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({proof,password})})));
  expect(await read(await activate('short'))).toMatchObject({status:400,body:{state:'invalid',passwordReason:'too_short'}});
  const password='Fictional Rosa passphrase 456!';
  expect(await read(await activate(password))).toMatchObject({status:200,body:{state:'activated',employeeId:'1'}});
  // The link works once.
  expect((await read(await activate(password))).body.state).toBe('invalid');
  const signIn=await read(await at(()=>signInRoute(post(origin,'auth/sign-in',{employeeId:'1',password}))));
  expect(signIn).toMatchObject({status:200,body:{state:'signed_in',employee:{id:'1',role:'EMPLOYEE'}}});
  const me=await read(await at(()=>employeeMeRoute(new Request(origin+'/api/mobile/v1/employee/me',{headers:{authorization:'Bearer '+(signIn.body.token as string)}}))));
  expect(me.status).toBe(200);
  // An Employee's session can't read the Owner's Team.
  expect((await at(()=>teamRoute(new Request(origin+'/api/mobile/v1/owner/team',{headers:{authorization:'Bearer '+(signIn.body.token as string)}})))).status).toBe(403);

  // The Owner edits Rosa's details and positions from the phone.
  const one={params:Promise.resolve({employeeId:'1'})},rosa=async()=>(await read(await at(()=>personRoute(owner('owner/team/1'),{params:Promise.resolve({employeeId:'1'})})))).body.person as Record<string,unknown>;
  expect(team.body.positions).toEqual([{id:'pos-barista',name:'Barista'}]);
  await sql("INSERT INTO employee_positions(employee_id,position_id) VALUES('1','pos-retired')",[]);
  const positionIds=['pos-barista'];
  const opened=await rosa();
  expect(opened).toMatchObject({active:true,self:false,canChangeStatus:true,locationId,followUp:[]});
  const edit={operationId:randomUUID(),expectedVersion:opened.version,person:{firstName:'Rosa',lastName:'Fictional-Edited',phone:'787-555-0124',email:'rosa.edited@example.invalid',locationId,positionIds}};
  expect(await read(await at(()=>editRoute(owner('owner/team/1',edit),one)))).toMatchObject({status:200,body:{state:'done',employeeId:'1'}});
  // A lost reply: the same edit replays and changes nothing more.
  expect(await read(await at(()=>editRoute(owner('owner/team/1',edit),{params:Promise.resolve({employeeId:'1'})})))).toMatchObject({status:200,body:{state:'done'}});
  const edited=await rosa();
  expect(edited).toMatchObject({lastName:'Fictional-Edited',email:'rosa.edited@example.invalid',positionIds:['pos-barista','pos-retired'],positions:['Barista','Retired']});
  expect(edited.version).not.toBe(opened.version);
  // An edit made against the old version is refused instead of overwriting the newer details.
  expect(await read(await at(()=>editRoute(owner('owner/team/1',{...edit,operationId:randomUUID(),person:{...edit.person,lastName:'Stale'}}),{params:Promise.resolve({employeeId:'1'})})))).toMatchObject({status:409,body:{state:'changed'}});

  // Deactivate: Rosa is signed out right away and her page lists what's left to review.
  const off={operationId:randomUUID(),expectedVersion:edited.version,active:false};
  expect(await read(await at(()=>statusRoute(owner('owner/team/1/status',off),{params:Promise.resolve({employeeId:'1'})})))).toMatchObject({status:200,body:{state:'done'}});
  expect((await at(()=>employeeMeRoute(new Request(origin+'/api/mobile/v1/employee/me',{headers:{authorization:'Bearer '+(signIn.body.token as string)}})))).status).not.toBe(200);
  expect((await at(()=>signInRoute(post(origin,'auth/sign-in',{employeeId:'1',password})))).status).not.toBe(200);
  const deactivated=await rosa();
  expect(deactivated).toMatchObject({active:false,canChangeStatus:true});
  expect(Array.isArray(deactivated.followUp)).toBe(true);
  // The Owner can't deactivate their own account here.
  expect(await read(await at(()=>statusRoute(owner('owner/team/MARISOL/status',{...off,operationId:randomUUID()}),{params:Promise.resolve({employeeId:'MARISOL'})})))).toMatchObject({status:400,body:{state:'invalid',reason:'self'}});
  // Reactivate, and Rosa signs in again with her password.
  expect(await read(await at(()=>statusRoute(owner('owner/team/1/status',{operationId:randomUUID(),expectedVersion:deactivated.version,active:true}),{params:Promise.resolve({employeeId:'1'})})))).toMatchObject({status:200,body:{state:'done'}});
  expect((await rosa()).active).toBe(true);
  expect((await at(()=>signInRoute(post(origin,'auth/sign-in',{employeeId:'1',password})))).status).toBe(200);
 }finally{rs.restoreAllMocks();await smtp.close();}
}
