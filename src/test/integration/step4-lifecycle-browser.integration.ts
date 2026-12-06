import {it,expect,rs} from '@rstest/core';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {onboardingJourneyFixture} from './onboarding-journey-fixture';
import {createOwnedNextApp} from './owned-next-app';
import {withOwnedTestResources} from './owned-test-resources';
import {activateInitialOwner} from '@/lib/onboarding/owner-activation.server';
import {openOnboardingValue} from '@/lib/onboarding/crypto.server';
import {verifyOwnedIsolatedRuntime} from './owned-isolated-runtime';
import {startOwnedDomainProxy} from './owned-domain-proxy';
import {startOwnedTlsProxy} from './owned-tls-proxy';
import {checkProductionWorkspaceScreens,type ProductionWorkspaceScreen} from './step4-production-screens';
import {createOwnedSmtp} from './owned-smtp';
import {resolveWorkspaceBinding} from '@/lib/workspace-routing/resolver.server';
import {withWorkspaceBinding} from '@/lib/workspace-routing/context.server';
import {getWorkspaceDb} from '@/lib/workspace-routing/transport.server';
import type {SessionMutationProof} from '@/lib/shift-changes/types';
import {ensureSchedule,insertShift} from '@/lib/data/schedules';
import {replaceAvailability} from '@/lib/data/availability';
import {publishScheduleWithRevision} from '@/lib/data/publication-revisions';
import {saveBreakType} from '@/lib/clocker/break-types.server';
import {weekStartFor} from '@/lib/date-utils';
import {correctionAuthority} from '@/lib/time-corrections/authority.server';
import {readTimecards,mutateTimecard} from '@/lib/timecards/service';
import {readPeriodClose,savePeriodPopulation} from '@/lib/period-close/service';
import {saveSettings,command as payrollCommand,readRun} from '@/lib/payroll/service';
import {saveNativeProfile} from '@/lib/payroll/native/profiles.server';
import {workerOnce} from '@/lib/payroll/worker';
import {input as nativeInput} from '@/lib/payroll/native/fixtures.test-support';
import {fictionalWorkweekPolicy} from '@/lib/payroll/native/workweek-fixtures.test-support';
import {freshOnboardingDatabase} from './onboarding-fixture';
import {CommerceStore,type Business} from '../../../services/commerce/store';
import {createCommerce} from '../../../services/commerce/service';
import {StripeBilling} from '../../../services/commerce/stripe';
import {StripeFixture} from '../../../services/commerce/stripe-fixture';
import Stripe from 'stripe';
import {workerOnce as commerceWorkerOnce} from '../../../services/commerce/worker';
import {startOwnedFinanceBridge,ownedHttpRequest} from './owned-isolated-finance';
import {AUTH_COPY,type AuthLang} from '@/lib/auth-copy';
import {withManagementBrowserEvidence} from './management-browser-evidence';

const production=process.env.NEVORA_OWNED_ONBOARDING_PRODUCTION_BUILD==='1';
it(production?'exercises authenticated billing, staff import and paused Clocker in the production build':
 'completes the fictional-company lifecycle and restricted recovery resilience on actual owned company databases',async()=>{
 const root=process.env.NEVORA_STEP4_EVIDENCE;if(!root)throw Error('Explicit Step4 evidence directory required');await mkdir(root,{recursive:true});
 const runtime=createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
 const {observeWindowExceptions}=await import(pathToFileURL(resolve('scripts/browser-navigation-diagnostic.mjs')).href);
 const runtimeErrors:{context:string;kind:string;path:string}[]=[],windowExceptions:{context:string;kind:string}[]=[];let runtimeErrorsDropped=0;
 const watchContext=async(context:{on(event:string,listener:(target:{on(event:string,listener:(error:Error)=>void):unknown;url():string})=>void):unknown},label:string)=>{
  context.on('page',target=>target.on('pageerror',()=>{if(runtimeErrors.length<64)runtimeErrors.push({context:label,kind:'pageerror',path:new URL(target.url()).pathname});else runtimeErrorsDropped++;}));
  await observeWindowExceptions(context,(_page:unknown,kind:string)=>{if(windowExceptions.length<64)windowExceptions.push({context:label,kind});else runtimeErrorsDropped++;});
 };
 const sourceSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),tree=execFileSync('git',['rev-parse','HEAD^{tree}'],{encoding:'utf8'}).trim();
 const stages:{stage:string;state:string}[]=[],network:{path:string;method:string;status:number;ownedDomain:boolean}[]=[],browserDiagnostics:Record<string,unknown>={},ownedAppRoots:string[]=[],matrix:unknown[]=[],matrixClosed:string[]=[];let admissionComplete=false,lifecycleComplete=false,resilienceComplete=false,networkDropped=0;
 const productionScreens:ProductionWorkspaceScreen[]=[];let productionScreensComplete=false;
 await withOwnedTestResources(async defer=>{
  defer(async()=>{
   if(production){
    const ownership=ownedAppRoots[0]?JSON.parse(await readFile(join(ownedAppRoots[0],'ownership.json'),'utf8')):null;
    const cleanupVerified=ownership?.closed===true&&ownership.sourceVerified===true&&ownership.mirrorVerified===true;
    const complete=productionScreensComplete&&cleanupVerified&&Boolean(ownership?.productionBuild)&&runtimeErrors.length===0&&windowExceptions.length===0&&runtimeErrorsDropped===0&&networkDropped===0&&network.every(entry=>entry.ownedDomain);
    await writeFile(join(root,'production-report.json'),JSON.stringify({sourceSha,tree,production:true,complete,cleanupVerified,stages,productionScreens,network,runtimeErrors,windowExceptions,runtimeErrorsDropped,networkDropped},null,2)+'\n');
    if(productionScreensComplete)expect(complete).toBe(true);
    return;
   }
   const ownership=await Promise.all(ownedAppRoots.map(async appRoot=>{const value=JSON.parse(await readFile(join(appRoot,'ownership.json'),'utf8'));return {closed:value.closed===true,sourceVerified:value.sourceVerified===true,mirrorVerified:value.mirrorVerified===true};}));const internalRedirectFailures=(await Promise.all(ownedAppRoots.map(appRoot=>readFile(join(appRoot,'next.log'),'utf8')))).flatMap(log=>log.split('\n').filter(line=>line.includes('failed to get redirect response')||line.includes('Owned isolated ingress: refused-'))).length;const cleanupVerified=ownership.length===2&&ownership.every(value=>value.closed&&value.sourceVerified&&value.mirrorVerified);await writeFile(join(root,'report.json'),JSON.stringify({sourceSha,tree,complete:lifecycleComplete&&resilienceComplete&&cleanupVerified&&internalRedirectFailures===0&&runtimeErrors.length===0&&windowExceptions.length===0&&runtimeErrorsDropped===0,admissionComplete,lifecycleComplete,resilienceComplete,cleanupVerified,internalRedirectFailures,ownership,stages,network,networkDropped,runtimeErrors,windowExceptions,runtimeErrorsDropped,browserDiagnostics,matrix,matrixClosed,scope:'Combined local source; owned provisioning and actual browser password sign-in/SQL/SDK. Explicit local HTTP/domain and Neon SQL transports, controlled application/commerce clock and provider/delivery fixtures. No hosted/TLS/physical-device/legal/provider acceptance.'},null,2));expect(internalRedirectFailures).toBe(0);});
  const catalog=await freshOnboardingDatabase();defer(()=>catalog.close());await catalog.pool.query(await readFile(new URL('../../../services/commerce/schema.sql',import.meta.url),'utf8'));
  const store=new CommerceStore(catalog.pool,Buffer.alloc(32,19)),bindingKey=Buffer.alloc(32,23).toString('base64url'),provider=new StripeFixture();
  const f=await onboardingJourneyFixture({commerce:{key:bindingKey,workerKey:Buffer.alloc(32,24).toString('base64url'),enroll:input=>store.enrollWorkspace(input)}});defer(()=>f.close());
  defer(()=>{rs.unstubAllEnvs();});
  for(const [name,value] of Object.entries({NEVORA_WORKSPACE_MODE:'isolated',NEVORA_ONBOARDING_ENVIRONMENT:'test',NEVORA_PORTAL_BASE_DOMAIN:f.config.portalBaseDomain,NEVORA_CONTROL_DATABASE_URL:f.db.connectionUrl,NEVORA_ONBOARDING_TOKEN_ENCRYPTION_KEY:f.config.encryptionKey,NEVORA_WORKSPACE_TOKEN_SECRET:f.config.workspaceTokenKey,NEVORA_PAYROLL_ENABLED:'true',NEVORA_PAYROLL_CALCULATION_MODE:'native_provisional'}))rs.stubEnv(name,value);
  const company=await f.createCompany('step4-alpha','step4-alpha@example.invalid'),grant=await company.grant(),password='Fictional Step4 Owner password 123!';
  expect((await activateInitialOwner(company.binding,{schemaVersion:1,operationId:randomUUID(),proof:grant.proof,password})).state).toBe('activated');expect((await company.work()).state).toBe('complete');
  expect((await company.resource.db.pool.query('SELECT count(*)::int n FROM employee_sessions')).rows).toEqual([{n:0}]);stages.push({stage:'registration-provisioning-original-owner-activation',state:'passed'});
  const second=await f.createCompany('step4-beta','step4-beta@example.invalid'),secondGrant=await second.grant();expect((await activateInitialOwner(second.binding,{schemaVersion:1,operationId:randomUUID(),proof:secondGrant.proof,password})).state).toBe('activated');expect((await second.work()).state).toBe('complete');
  const companies=[company,second],apps=new Map<string,Awaited<ReturnType<typeof createOwnedNextApp>>>(),realFetch=globalThis.fetch,realNow=Date.now;
  const headcount=async(business:Business)=>{const current=companies.find(c=>c.row.workspace_id===business.id);if(!current)throw Error('Unowned billing company');return Number((await current.appPool.query('SELECT count(*)::int n FROM employees WHERE active')).rows[0].n);};
  const finance=await startOwnedFinanceBridge(async request=>{
   const bearer=request.headers.get('authorization')?.replace(/^Bearer /,'')??'',id=request.headers.get('x-nevora-installation')??(await store.tokenOwner(bearer))?.businessId,current=companies.find(c=>c.row.workspace_id===id);if(!current)return Response.json({error:{code:'unauthorized'}},{status:401});
   return commerceFor(current)(request,'127.0.0.1');
  });defer(()=>finance.close());for(const current of companies)finance.register(current.origin);
  const billingFor=(current:typeof company)=>new StripeBilling(store,provider.client,{origin:'https://www.thevelani.com',prices:{small:'price_small',team:'price_team'},webhookSecret:'whsec_fictional_step4_only',expectedAccountId:'acct_fictional',live:false,now:()=>realNow()+finance.offset(current.origin),facts:headcount});
  const commerceFor=(current:typeof company)=>createCommerce({store,origin:'https://billing.step4.example.invalid',uiOrigin:'https://www.thevelani.com',allowedOrigins:['https://www.thevelani.com'],provisioningMode:'onboarding',now:()=>realNow()+finance.offset(current.origin),headcount,billing:billingFor(current)});
  // Reverse transport reaches the original company authority endpoints. It
  // carries their real SQL-authenticated responses without manufacturing facts.
  globalThis.fetch=async(input,init)=>{const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url),app=apps.get(url.origin);if(!app||!['/api/commerce/facts','/api/commerce/policy','/api/commerce/owner'].includes(url.pathname)||url.search||input instanceof Request)throw Error('Unowned reverse financial request');return ownedHttpRequest(app.url,url.pathname,url.origin,init);};defer(()=>{globalThis.fetch=realFetch;});
  const originalTrials=(await catalog.pool.query('SELECT id,trial_started_at,trial_ends_at FROM commerce.businesses ORDER BY id')).rows;expect(originalTrials).toHaveLength(2);for(const row of originalTrials)expect(row.trial_ends_at.getTime()-row.trial_started_at.getTime()).toBe(30*86400000);
  const marker='nevora-step4-owned:'+randomUUID();await company.resource.db.pool.query(`COMMENT ON DATABASE "${company.resource.db.name}" IS '${marker}'`);
  const oid=Number((await company.resource.db.pool.query('SELECT oid FROM pg_database WHERE datname=current_database()')).rows[0].oid);
  const secrets=(await f.db.pool.query("SELECT * FROM nevora_onboarding.workspace_secrets WHERE workspace_id=$1 AND role_kind='APP' AND active",[company.row.workspace_id])).rows;
  const targets=secrets.map(secret=>{
   const uri=openOnboardingValue(secret.ciphertext,'workspace-secret:test:'+company.row.workspace_id+':1:APP:'+secret.id,f.config.encryptionKey);if(!uri)throw Error('Owned company APP URI absent');
   const target=new URL(company.resource.db.connectionUrl),source=new URL(uri);target.username=source.username;target.password=source.password;
   return {uri,connectionUrl:target.href,name:company.resource.db.name,oid,marker};
  });
  const options={emptyDatabase:true,isolatedWorkspaces:{environment:'test' as const,controlDatabaseUrl:f.db.connectionUrl,encryptionKey:f.config.encryptionKey,tokenKey:f.config.workspaceTokenKey,portalBaseDomain:f.config.portalBaseDomain,origins:[company.origin],targets,finance:{bridge:finance.bridge,bindingKey}}};
  await verifyOwnedIsolatedRuntime(options.isolatedWorkspaces);
  await company.resource.db.pool.query(`COMMENT ON DATABASE "${company.resource.db.name}" IS 'foreign-marker'`);
  await expect(verifyOwnedIsolatedRuntime(options.isolatedWorkspaces)).rejects.toThrow('Invalid owned isolated browser runtime');
  await company.resource.db.pool.query(`COMMENT ON DATABASE "${company.resource.db.name}" IS '${marker}'`);
  stages.push({stage:'substituted-company-identity-refused-before-launch',state:'passed'});
  const smtp=await createOwnedSmtp();defer(()=>smtp.close());
  const app=await createOwnedNextApp(join(root,'app'),{...options,production,...(production?{}:{invitationSmtpPort:smtp.port}),payrollEnabled:true,clockerPunchEnabled:true,clockerPinKey:Buffer.alloc(32,61).toString('hex')});defer(()=>app.close());
  ownedAppRoots.push(app.root);
  apps.set(company.origin,app);
  const front=production?company.origin:'http://alpha.step4.localhost';
  const proxy=production?await startOwnedTlsProxy({[front]:app.url}):await startOwnedDomainProxy(app.url,{[front]:company.origin});defer(()=>proxy.close());
  const contextOptions={serviceWorkers:'block' as const,proxy:{server:proxy.server},ignoreHTTPSErrors:production};
  const browser=await runtime.chromium.launch({headless:true});defer(()=>browser.close());const context=await browser.newContext(contextOptions);await watchContext(context,'primary');const page=await context.newPage();page.setDefaultTimeout(15000);
  await context.tracing.start({screenshots:true,snapshots:true});defer(()=>context.tracing.stop({path:join(root,'admission-trace.zip')}));
  const observe=(target:typeof page,expectedOrigin=front)=>target.on('response',(response:{url():string;status():number;request():{method():string}})=>{const url=new URL(response.url());if(url.pathname.startsWith('/_next/')||url.pathname.startsWith('/fonts/')||url.pathname.startsWith('/images/'))return;if(network.length<512)network.push({path:url.pathname,method:response.request().method(),status:response.status(),ownedDomain:url.origin===expectedOrigin});else networkDropped++;});observe(page);
  await page.goto(front+'/login');expect(await page.evaluate(()=>({secure:isSecureContext,randomUUID:typeof crypto.randomUUID}))).toEqual({secure:true,randomUUID:'function'});await page.getByLabel('Employee ID',{exact:true}).fill('OWNER-1');await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL(front+'/app');
  expect((await company.resource.db.pool.query("SELECT count(*)::int n FROM employee_sessions WHERE employee_id='OWNER-1'")).rows).toEqual([{n:1}]);stages.push({stage:'normal-owner-browser-sign-in-on-provisioned-company',state:'passed'});
  const setup=await page.evaluate(async()=>{const response=await fetch('/api/onboarding/state',{credentials:'same-origin',cache:'no-store'});return {status:response.status,body:await response.json()};});
  expect(setup.status).toBe(200);expect(setup.body.state).toBe('ready');expect(setup.body.configuration.people.map((person:{id:string})=>person.id)).toContain('OWNER-1');stages.push({stage:'actual-owner-setup-http-and-company-authority',state:'passed'});
  await page.goto(front+'/app/employees/import');
  await page.getByRole('heading',{name:'Import a staff list',exact:true}).first().waitFor();
  await page.getByRole('textbox',{name:'Staff list',exact:true}).waitFor();
  await page.screenshot({path:join(root,'owner-staff-list-import.png')});
  browserDiagnostics.ownerStaffListImport = { formRendered: true, screenshot: 'owner-staff-list-import.png' };
  await page.goto(front+'/app');
  const billingStatus=await page.evaluate(async()=>{const response=await fetch('/api/commerce/status',{credentials:'same-origin',cache:'no-store'});return {status:response.status,body:await response.json()};});expect(billingStatus.status).toBe(200);expect(billingStatus.body.state).toBe('trial');expect(billingStatus.body.operational).toBe(true);stages.push({stage:'actual-enrolled-catalog-trial-and-company-owner-browser-billing-authority',state:'passed'});
  if(production){
   const id=setup.body.configuration.locations[0].id as string;
   const location=await company.resource.db.pool.query('SELECT clocker_key FROM locations WHERE id=$1',[id]);
   const trialEnd=(await store.business(company.row.workspace_id)).trialEnd;
   if(trialEnd===null||!location.rows[0]?.clocker_key)throw Error('Production fixture requires the provisioned trial and location');
   await checkProductionWorkspaceScreens({
    runtime,browser,page,contextOptions,origin:front,password,location:{id,clockerKey:location.rows[0].clocker_key},
    directory:root,watch:watchContext,results:productionScreens,
    async verifyImport(employeeId){
     const {rows}=await company.resource.db.pool.query('SELECT id,role,primary_location_id FROM employees WHERE id=$1',[employeeId]);
     expect(rows).toEqual([{id:employeeId,role:'EMPLOYEE',primary_location_id:id}]);
    },
    async pause(){
     // A canceled subscription after the original trial exercises the real
     // Clocker document redirect without taking the trial-continuation exception.
     const result=await catalog.pool.query("UPDATE commerce.businesses SET subscription_status='canceled' WHERE id=$1",[company.row.workspace_id]);
     expect(result.rowCount).toBe(1);
     finance.advance(company.origin,trialEnd+60001-realNow());
    },
   });
   productionScreensComplete=true;
   return;
  }
  // A cold WebKit document before clock advancement separates browser delivery
  // from financial expiry. Only safe request paths and presentation are retained.
  const probeBrowser=await runtime.webkit.launch({headless:true}),probeContext=await probeBrowser.newContext({serviceWorkers:'block',proxy:{server:proxy.server}});await watchContext(probeContext,'webkit-admission');const probePage=await probeContext.newPage();probePage.setDefaultTimeout(15000);
  const probeBefore=new Set((await company.resource.db.pool.query("SELECT token_hash FROM employee_sessions WHERE employee_id='OWNER-1'")).rows.map(row=>row.token_hash)),probePending=new Map<object,{path:string;kind:string}>(),probeConsole:string[]=[];
  const probeDiagnostic:{pending:unknown[];console:string[];snapshot?:unknown;read?:unknown;capture?:string}={pending:[],console:probeConsole};browserDiagnostics.webkitAdmission=probeDiagnostic;
  probePage.on('request',(request:{url():string;resourceType():string})=>{if(probePending.size<128)probePending.set(request,{path:new URL(request.url()).pathname,kind:request.resourceType()});});for(const event of ['requestfinished','requestfailed'])probePage.on(event,(request:object)=>probePending.delete(request));
  probePage.on('console',(message:{type():string;text():string})=>{if(message.type()==='error'&&probeConsole.length<16)probeConsole.push(message.text().slice(0,180));});
  try{await withManagementBrowserEvidence(async()=>{
   await probeContext.route('**/*',async(route:{request():{url():string};abort():Promise<void>;continue():Promise<void>})=>{if(new URL(route.request().url()).origin!==front){await route.abort();return;}await route.continue();});
   await probePage.bringToFront();await probePage.goto(front+'/login?returnTo=%2Fapp%2Fbilling');await probePage.getByLabel('Employee ID',{exact:true}).fill('OWNER-1');await probePage.getByLabel('Password',{exact:true}).fill(password);await probePage.getByRole('button',{name:'Sign in',exact:true}).click();await probePage.waitForURL(front+'/app/billing');await probePage.getByText('Trial',{exact:true}).waitFor();
  },{releaseBarriers:()=>{},captureFailure:async active=>{
   const snapshot=await probePage.evaluate(()=>({path:location.pathname,focus:document.hasFocus(),online:navigator.onLine,hydrated:Object.keys(document.querySelector('h1')??{}).some(key=>key.startsWith('__reactFiber')),scripts:Array.from(document.scripts).filter(script=>script.src).map(script=>new URL(script.src).pathname).slice(0,16),live:Array.from(document.querySelectorAll('[aria-live]')).map(node=>node.textContent?.slice(0,240)).slice(0,4)}));if(active()){probeDiagnostic.snapshot=snapshot;probeDiagnostic.pending=[...probePending.values()];}
   const read=await probePage.evaluate(async()=>{const response=await fetch('/api/commerce/status',{credentials:'same-origin',cache:'no-store'});const value=await response.json();return {status:response.status,state:value.state,reason:value.reason,validForMs:value.validForMs};});if(active())probeDiagnostic.read=read;
   await probePage.screenshot({path:join(root,'webkit-admission-failure.png'),timeout:2000,fullPage:true});
  },recordCapture:state=>{probeDiagnostic.capture=state;},closeBrowser:()=>probeContext.close(),closeApp:async()=>{},writeReport:async()=>{}});}finally{await probeBrowser.close();const probeSessions=(await company.resource.db.pool.query("SELECT token_hash FROM employee_sessions WHERE employee_id='OWNER-1'")).rows.filter(row=>!probeBefore.has(row.token_hash));expect(probeSessions).toHaveLength(1);await company.resource.db.pool.query('DELETE FROM employee_sessions WHERE token_hash=$1',[probeSessions[0].token_hash]);}
  stages.push({stage:'cold-webkit-normal-owner-signin-and-live-company-billing-before-clock-advancement',state:'passed'});
  const secondMarker='nevora-step4-owned:'+randomUUID();await second.resource.db.pool.query(`COMMENT ON DATABASE "${second.resource.db.name}" IS '${secondMarker}'`);
  const secondOid=Number((await second.resource.db.pool.query('SELECT oid FROM pg_database WHERE datname=current_database()')).rows[0].oid),secondSecrets=(await f.db.pool.query("SELECT * FROM nevora_onboarding.workspace_secrets WHERE workspace_id=$1 AND role_kind='APP' AND active",[second.row.workspace_id])).rows;
  const secondTargets=secondSecrets.map(secret=>{const uri=openOnboardingValue(secret.ciphertext,'workspace-secret:test:'+second.row.workspace_id+':1:APP:'+secret.id,f.config.encryptionKey);if(!uri)throw Error('Second owned APP URI absent');const target=new URL(second.resource.db.connectionUrl),source=new URL(uri);target.username=source.username;target.password=source.password;return {uri,connectionUrl:target.href,name:second.resource.db.name,oid:secondOid,marker:secondMarker};});
  // Each simultaneous Next runtime owns a different NEW, unused fallback.
  // Keep the original helper's existing-database refusal and teardown guards.
  const fallback=process.env.FUEL_TEST_DATABASE_URL;if(!fallback)throw Error('Owned unused fallback selector absent');const secondFallback=new URL(fallback);secondFallback.pathname+='_'+randomUUID().replaceAll('-','').slice(0,8);
  let secondApp:Awaited<ReturnType<typeof createOwnedNextApp>>;
  try{rs.stubEnv('FUEL_TEST_DATABASE_URL',secondFallback.href);secondApp=await createOwnedNextApp(join(root,'second-app'),{...options,isolatedWorkspaces:{...options.isolatedWorkspaces,origins:[second.origin],targets:secondTargets},payrollEnabled:true});}finally{rs.stubEnv('FUEL_TEST_DATABASE_URL',fallback);}
  defer(()=>secondApp.close());apps.set(second.origin,secondApp);
  ownedAppRoots.push(secondApp.root);
  const secondFront='http://beta.step4.localhost',secondProxy=await startOwnedDomainProxy(secondApp.url,{[secondFront]:second.origin});defer(()=>secondProxy.close());
  const secondContext=await browser.newContext({serviceWorkers:'block',proxy:{server:secondProxy.server}});await watchContext(secondContext,'second-company');const secondPage=await secondContext.newPage();secondPage.setDefaultTimeout(15000);observe(secondPage,secondFront);await secondContext.tracing.start({screenshots:true,snapshots:true});defer(()=>secondContext.tracing.stop({path:join(root,'second-company-trace.zip')}));
  await secondPage.goto(secondFront+'/login');await secondPage.getByLabel('Employee ID',{exact:true}).fill('OWNER-1');await secondPage.getByLabel('Password',{exact:true}).fill(password);await secondPage.getByRole('button',{name:'Sign in',exact:true}).click();await secondPage.waitForURL(secondFront+'/app');
  const secondCall=async(path:string,body?:unknown)=>secondPage.evaluate(async({path,body}:{path:string;body?:unknown})=>{const response=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(body)})});return {status:response.status,body:await response.json()};},{path,body});
  const secondSetup=await secondCall('/api/onboarding/state');expect(secondSetup.status).toBe(200);expect((await secondCall('/api/onboarding/people',{schemaVersion:1,operationId:randomUUID(),expectedVersion:secondSetup.body.snapshot.version,payload:{employee:{id:'EMP-1',firstName:'Fictional Second',lastName:'Company Employee',phone:'787-555-0124',email:null,role:'EMPLOYEE',primaryLocationId:secondSetup.body.configuration.locations[0].id,eligibleLocationIds:[secondSetup.body.configuration.locations[0].id],positionIds:[]}}})).status).toBe(200);
  expect((await secondCall('/api/commerce/status')).body).toMatchObject({state:'trial',operational:true,activeEmployees:2});expect((await second.resource.db.pool.query("SELECT count(*)::int n FROM employee_sessions WHERE employee_id='OWNER-1'")).rows).toEqual([{n:1}]);stages.push({stage:'second-provisioned-company-normal-owner-browser-distinct-app-principal-duplicate-local-person-id',state:'passed'});
  const call=async(path:string,body?:unknown,headers:Record<string,string>={})=>page.evaluate(async({path,body,headers}:{path:string;body?:unknown;headers:Record<string,string>})=>{const response=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{...(body===undefined?{}:{'content-type':'application/json'}),...(path.includes('/time-corrections')?{'x-nevora-time-correction':'1'}:{}),...(path.startsWith('/api/payroll/')?{'x-nevora-payroll':'1'}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:response.status,body:await response.json()};},{path,body,headers});
  // Both freshly provisioned companies must opt in so later pay document isolation
  // checks reach the normal object-access boundary for each company.
  for (const ownerPage of [page, secondPage]) {
   const status = await ownerPage.evaluate(async (operationId:string) => {
    const response = await fetch('/api/workspace-presentation', {
     method:'POST', headers:{'content-type':'application/json','x-nevora-presentation':'1'},
     body:JSON.stringify({section:'modules',expectedRevision:0,operationId,disabled:[],payToolsEnabled:true}),
    });
    return response.status;
   },randomUUID());
   expect(status).toBe(200);
  }
  let current=setup.body;
  const refresh=async()=>{const response=await call('/api/onboarding/state');expect(response.status).toBe(200);current=response.body;};
  const save=async(step:string,payload:unknown)=>{const command={schemaVersion:1,operationId:randomUUID(),expectedVersion:current.snapshot.version,payload};const result=await call('/api/onboarding/steps/'+step,command);expect(result.status).toBe(200);expect(result.body.state).toBe('saved');expect((await call('/api/onboarding/steps/'+step,command)).body.receipt).toEqual(result.body.receipt);await refresh();};
  await save('BUSINESS',{name:'Fictional Step4 Company',timeZone:'America/Puerto_Rico'});
  for(const step of ['TIME_TRACKING','PAYROLL','OPTIONAL_FEATURES'])await save(step,{action:'SKIP'});
  expect((await company.resource.db.pool.query('SELECT (SELECT count(*)::int FROM clocker_devices) devices,(SELECT count(*)::int FROM native_payroll_profile_revisions) profiles')).rows).toEqual([{devices:0,profiles:0}]);
  const home=current.configuration.locations[0].id;
  await save('SCHEDULING',{action:'STAFFING',staffingSettings:[{locationId:home,minimumStaffPerShift:1,requiresDesignatedLead:false}],hourTargets:[]});
  await save('SCHEDULING',{action:'COVERAGE_CREATE',locationId:home,dayOfWeek:1,startTime:'09:00',endTime:'17:00',positionRequirements:[]});
  for(const [id,email] of [['EMP-1','employee-1@example.invalid'],['EMP-2',null],['EMP-3','employee-3@example.invalid']]){
   const command={schemaVersion:1,operationId:randomUUID(),expectedVersion:current.snapshot.version,payload:{employee:{id,firstName:'Fictional',lastName:'Step4 '+id,phone:'787-555-0123',email,role:'EMPLOYEE',primaryLocationId:home,eligibleLocationIds:[home],positionIds:[]}}};
   const response=await call('/api/onboarding/people',command);expect(response.status).toBe(200);expect(response.body.state).toBe('saved');await refresh();
  }
  expect(smtp.messages).toHaveLength(0);expect((await company.resource.db.pool.query("SELECT count(*)::int n FROM employee_credentials WHERE employee_id LIKE 'EMP-%'")).rows).toEqual([{n:0}]);stages.push({stage:'canonical-setup-readiness-optional-skips-and-people-without-implicit-invitations',state:'passed'});
  const prepareBatch=(ids:string[])=>({schemaVersion:1,operationId:randomUUID(),expectedVersion:current.snapshot.version,payload:{targets:ids.map(id=>{const person=current.configuration.people.find((person:{id:string})=>person.id===id);return {employeeId:id,expectedEmployeeVersion:person.updatedAt,expectedInvitationRevision:person.invitationRevision};})}});
  const acceptedBatch=prepareBatch(['EMP-1']);expect((await call('/api/onboarding/invitation-batches',acceptedBatch)).status).toBe(202);expect(smtp.messages).toHaveLength(1);
  const accepted=await call('/api/onboarding/invitation-batches/'+acceptedBatch.operationId);expect(accepted.status).toBe(200);expect(accepted.body.items[0].commandState).toBe('SAVED');expect(accepted.body.items[0].result.receipt.delivery).toBe('PROVIDER_ACCEPTED');
  expect((await call('/api/onboarding/invitation-batches',acceptedBatch)).status).toBe(202);expect(smtp.messages).toHaveLength(1);await refresh();
  smtp.loseNextAcknowledgement();const partialBatch=prepareBatch(['EMP-2','EMP-3']);expect((await call('/api/onboarding/invitation-batches',partialBatch)).status).toBe(202);
  const partial=await call('/api/onboarding/invitation-batches/'+partialBatch.operationId);expect(partial.status).toBe(200);expect(partial.body.stage).toBe('UNKNOWN');expect(partial.body.items.map((item:{employeeId:string;commandState:string})=>[item.employeeId,item.commandState])).toEqual([['EMP-2','BLOCKED'],['EMP-3','SAVED']]);expect(partial.body.items[1].result.receipt.delivery).toBe('UNKNOWN');
  expect(smtp.messages).toHaveLength(2);expect((await call('/api/onboarding/invitation-batches',partialBatch)).status).toBe(202);expect(smtp.messages).toHaveLength(2);expect((await company.resource.db.pool.query('SELECT count(*)::int n FROM company_invitations')).rows).toEqual([{n:2}]);
  await refresh();const missingBatch=prepareBatch(['EMP-2']);expect((await call('/api/onboarding/invitation-batches',missingBatch)).status).toBe(202);expect((await call('/api/onboarding/invitation-batches/'+missingBatch.operationId)).body.stage).toBe('PARTIAL');expect(smtp.messages).toHaveLength(2);stages.push({stage:'real-local-smtp-acceptance-missing-email-partial-unknown-ack-and-no-resend-on-replay',state:'passed'});
  const message=smtp.messages[0].body.replace(/=\r\n/g,'').replace(/=3D/gi,'='),proof=message.match(/https:\/\/[^\s<>\"]+\/activate#proof=([^\s<>\"]+)/)?.[1];if(!proof)throw Error('Actual local invitation link absent');
  const employeeContext=await browser.newContext({serviceWorkers:'block',proxy:{server:proxy.server}});await watchContext(employeeContext,'employee');const employeePage=await employeeContext.newPage();employeePage.setDefaultTimeout(15000);
  observe(employeePage);
  expect(proof.startsWith('nw1_')).toBe(true);
  let employeePassword='Fictional Step4 Employee password 123!';
  await employeePage.goto(front+'/activate#proof='+proof);
  await employeePage.getByLabel('Create password',{exact:true}).fill(employeePassword);await employeePage.getByLabel('Confirm password',{exact:true}).fill(employeePassword);
  await employeePage.getByRole('button',{name:'Set up account',exact:true}).click();await employeePage.getByRole('link',{name:'Continue to sign in',exact:true}).waitFor();
  expect(new URL(employeePage.url()).hash).toBe('');
  await employeePage.getByRole('link',{name:'Continue to sign in',exact:true}).click();
  await employeePage.getByLabel('Employee ID',{exact:true}).fill('EMP-1');await employeePage.getByLabel('Password',{exact:true}).fill(employeePassword);await employeePage.getByRole('button',{name:'Sign in',exact:true}).click();await employeePage.waitForURL(front+'/app');
  expect((await company.resource.db.pool.query("SELECT count(*)::int n FROM employee_sessions WHERE employee_id='EMP-1'")).rows).toEqual([{n:1}]);expect((await employeePage.evaluate(async()=>(await fetch('/api/onboarding/state',{credentials:'same-origin'})).status))).toBe(403);stages.push({stage:'actual-invitation-activation-http-and-normal-employee-browser-sign-in-owner-boundary',state:'passed'});admissionComplete=true;
  browserDiagnostics.isolatedInvitationUi={engine:'chromium',wrapped:true,fragmentScrubbed:true};
  const isolatedAccountAccess:{resetEngine:string;issuanceEngine:'chromium';wrappedAssistedUi:boolean;fullResetProof:boolean;normalNewPasswordLogin:boolean;replayDenied:boolean}[]=[];
  for(const engine of ['chromium','webkit']){
   await page.bringToFront();await page.goto(front+'/app/account-recovery?employee=EMP-1');
   await page.getByLabel('How you checked',{exact:true}).selectOption('Verified in person; I know this employee.');
   await page.getByRole('switch',{name:'I confirmed who they are',exact:true}).check();await page.getByRole('button',{name:'Make reset link',exact:true}).click();
   await page.getByRole('button',{name:'Show code',exact:true}).click();const input=page.getByLabel('Reset code',{exact:true});await input.waitFor();const recoveryProof=await input.inputValue();expect(recoveryProof.startsWith('nw1_')).toBe(true);expect(recoveryProof.length).toBeGreaterThan(43);
   const resetBrowser=await runtime[engine].launch({headless:true});defer(()=>resetBrowser.close());
   const resetContext=await resetBrowser.newContext({serviceWorkers:'block',proxy:{server:proxy.server}});await watchContext(resetContext,'isolated-reset-'+engine);const resetPage=await resetContext.newPage();resetPage.setDefaultTimeout(15000);
   await resetPage.goto(front+'/reset-access'+(engine==='webkit'?'#proof='+recoveryProof:''));
   if(engine==='chromium')await resetPage.locator('#reset-proof').fill(recoveryProof);
   await expect.poll(async()=>await resetPage.locator('#reset-proof').inputValue()===recoveryProof).toBe(true);expect(new URL(resetPage.url()).hash).toBe('');
   employeePassword='Fictional Step4 recovered '+engine+' password 123!';
   await resetPage.locator('#reset-password').fill(employeePassword);await resetPage.locator('#reset-confirm-password').fill(employeePassword);await resetPage.getByRole('button',{name:'Save new password',exact:true}).click();
   await resetPage.locator('a.q-btn[href="/login"]').waitFor();
   expect((await company.resource.db.pool.query("SELECT count(*)::int n FROM employee_sessions WHERE employee_id='EMP-1'")).rows).toEqual([{n:0}]);
   const replay=await resetPage.evaluate(async(proof:string)=>(await fetch('/api/auth/reset-access',{method:'POST',headers:{'content-type':'application/json','x-nevora-recovery':'1'},body:JSON.stringify({proof,password:'Fictional forbidden replay password 123!'})})).status,recoveryProof);expect(replay).toBe(400);
   await resetPage.locator('a.q-btn[href="/login"]').click();await resetPage.getByLabel('Employee ID',{exact:true}).fill('EMP-1');await resetPage.getByLabel('Password',{exact:true}).fill(employeePassword);await resetPage.getByRole('button',{name:'Sign in',exact:true}).click();await resetPage.waitForURL(front+'/app');
   await resetPage.getByRole('button',{name:/, account menu$/}).click();
   await resetPage.getByRole('button',{name:'Sign out',exact:true}).click();await resetPage.waitForURL((url:URL)=>url.pathname==='/login');
   expect((await company.resource.db.pool.query("SELECT count(*)::int n FROM employee_sessions WHERE employee_id='EMP-1'")).rows).toEqual([{n:0}]);
   isolatedAccountAccess.push({resetEngine:engine,issuanceEngine:'chromium',wrappedAssistedUi:true,fullResetProof:true,normalNewPasswordLogin:true,replayDenied:true});
   await resetContext.close();await resetBrowser.close();
  }
  browserDiagnostics.isolatedAccountAccess=isolatedAccountAccess;
  await employeeContext.clearCookies();await employeePage.goto(front+'/login');await employeePage.getByLabel('Employee ID',{exact:true}).fill('EMP-1');await employeePage.getByLabel('Password',{exact:true}).fill(employeePassword);await employeePage.getByRole('button',{name:'Sign in',exact:true}).click();await employeePage.waitForURL(front+'/app');
  const privateLabel='4 / '+billingStatus.body.employeeLimit;
  const ownerSessionsBefore=new Set((await company.resource.db.pool.query("SELECT token_hash FROM employee_sessions WHERE employee_id='OWNER-1'")).rows.map(row=>row.token_hash));
  const privacyContext=await browser.newContext({serviceWorkers:'block',proxy:{server:proxy.server}});await watchContext(privacyContext,'private-retirement');const privacyPage=await privacyContext.newPage();privacyPage.setDefaultTimeout(20000);observe(privacyPage);await privacyContext.tracing.start({screenshots:true,snapshots:true});defer(()=>privacyContext.tracing.stop({path:join(root,'billing-retirement-trace.zip')}));const privacyStatuses:number[]=[];
  privacyPage.on('response',(response:{url():string;status():number})=>{if(new URL(response.url()).pathname==='/api/commerce/status'&&privacyStatuses.length<16)privacyStatuses.push(response.status());});
  await privacyPage.goto(front+'/login?returnTo=%2Fapp%2Fbilling');await privacyPage.getByLabel('Employee ID',{exact:true}).fill('OWNER-1');await privacyPage.getByLabel('Password',{exact:true}).fill(password);await privacyPage.getByRole('button',{name:'Sign in',exact:true}).click();await privacyPage.waitForURL(front+'/app/billing');await privacyPage.getByText(privateLabel,{exact:true}).waitFor();expect(await privacyPage.evaluate(()=>document.hasFocus())).toBe(true);
  const privacySessions=(await company.resource.db.pool.query("SELECT token_hash FROM employee_sessions WHERE employee_id='OWNER-1'")).rows.filter(row=>!ownerSessionsBefore.has(row.token_hash));expect(privacySessions).toHaveLength(1);await company.resource.db.pool.query('DELETE FROM employee_sessions WHERE token_hash=$1',[privacySessions[0].token_hash]);
  await expect.poll(()=>privacyStatuses.some(status=>status===401||status===403),{timeout:20000,interval:100}).toBe(true);await privacyPage.getByText(privateLabel,{exact:true}).waitFor({state:'hidden'});expect(await privacyPage.locator('dl').count()).toBe(0);expect(await privacyPage.getByRole('button',{name:'Open billing in Velani',exact:true}).count()).toBe(0);browserDiagnostics.billingSessionRetirement={statuses:privacyStatuses,privateDetails:0};stages.push({stage:'live-revocation-of-actual-owner-browser-session-retires-private-billing-without-user-refresh',state:'passed'});
  // These proofs reference the sessions just created by native password forms.
  // They are never inserted, returned to a browser, or written into evidence.
  const proofFor=async(employeeId:string):Promise<SessionMutationProof>=>{
   const rows=(await company.resource.db.pool.query('SELECT s.token_hash AS "sessionTokenHash",e.id,e.first_name AS "firstName",e.last_name AS "lastName",e.role,e.primary_location_id AS "primaryLocationId" FROM employee_sessions s JOIN employees e ON e.id=s.employee_id WHERE e.id=$1 AND s.expires_at>clock_timestamp()',[employeeId])).rows;
   expect(rows).toHaveLength(1);const {sessionTokenHash,...employee}=rows[0];return {sessionTokenHash,employee};
  };
  const ownerProof=await proofFor('OWNER-1'),employeeProof=await proofFor('EMP-1'),binding=await resolveWorkspaceBinding({origin:company.origin},f.store,f.routing),ex=getWorkspaceDb(binding);
  const bound=<T>(work:()=>Promise<T>)=>withWorkspaceBinding(binding,work);
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Puerto_Rico',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  await bound(async()=>{
   await replaceAvailability('EMP-1',Array.from({length:7},(_,dayOfWeek)=>({dayOfWeek,startTime:'08:00',endTime:'16:00'})),employeeProof,ex);
   const weekStart=weekStartFor(today),scheduleId=await ensureSchedule({locationId:home,weekStart,createdBy:'OWNER-1',proof:ownerProof},ex);
   await insertShift({scheduleId,employeeId:'EMP-1',date:today,startTime:'08:00',endTime:'16:00',actorEmployeeId:'OWNER-1',proof:ownerProof},ex);
   expect((await publishScheduleWithRevision({locationId:home,weekStart,managerId:'OWNER-1',proof:ownerProof},ex)).published).toBe(true);
   await saveBreakType({employeeId:'OWNER-1',sessionTokenHash:ownerProof.sessionTokenHash},{name:'Step4 rest',category:'REST',targetMinutes:15,active:true,expectedVersion:0},ex);
  });
  const locationKey=(await company.resource.db.pool.query('SELECT clocker_key FROM locations WHERE id=$1',[home])).rows[0].clocker_key;
  await page.bringToFront();await page.goto(front+'/app/employees/EMP-1/clocker-pin');browserDiagnostics.ownerBeforePin=await page.evaluate(()=>({focus:document.hasFocus(),visibility:document.visibilityState,online:navigator.onLine}));await page.getByLabel('New PIN',{exact:true}).fill('2468');/* Phase 6 (approved Owner Clocker settings): the second field is Type it again, the action Save PIN, and the saved card says whose PIN was set. */await page.getByLabel('Type it again',{exact:true}).fill('2468');await page.getByRole('button',{name:'Save PIN',exact:true}).click();await page.getByRole('status').filter({hasText:/^PIN set for .+\. Tell them in person\./}).waitFor();
  /* Phase 6 (approved Clocker tablets page): with no tablet yet the page is an empty state whose action is Add a tablet; the sheet (Step 1 of 2) is titled Add a tablet. */
  await page.goto(front+'/app/settings/clocker');await page.getByRole('button',{name:'Add a tablet',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByRole('heading',{name:'Add a tablet',exact:true}).waitFor();await dialog.getByLabel('Tablet name',{exact:true}).fill('Fictional Step4 tablet');await dialog.getByRole('combobox',{name:'Location',exact:true}).selectOption(home);await dialog.getByRole('button',{name:'Get setup code',exact:true}).click();await dialog.waitFor({state:'hidden'});
  /* Phase 6: the issued code is a setup card (Step 2 of 2: Connect <tablet>, how long it is good, a QR of the kiosk link); the expiry moved from the code field's name to the card, and the code itself is behind Show code in a field named Setup code. */
  const ticket=page.locator('section.ck-ticketcard');await ticket.getByRole('heading',{name:'Connect Fictional Step4 tablet',exact:true}).waitFor();await ticket.getByText(/ · Good until .+\. It works one time\.$/).waitFor();
  await ticket.getByRole('button',{name:'Show code',exact:true}).click();const code=await ticket.getByRole('textbox',{name:'Setup code',exact:true}).inputValue();expect(code).toBeTruthy();
  const tabletContext=await browser.newContext({serviceWorkers:'block',proxy:{server:proxy.server}});await watchContext(tabletContext,'tablet');const tablet=await tabletContext.newPage();tablet.setDefaultTimeout(15000);
  observe(tablet);
  await tablet.goto(front+'/clocker/'+locationKey);const setupInput=tablet.getByRole('textbox',{name:'Setup code',exact:true});expect(code).toMatch(/^nw1_v1\./);expect(Number(await setupInput.getAttribute('maxlength'))).toBeGreaterThanOrEqual(code.length);await setupInput.fill(code);await tablet.getByRole('button',{name:'Connect tablet',exact:true}).click();
  /* Phase 6: a tablet that this visit connected shows its confirmation first (This tablet is connected to <location>); Open the time clock is the step to the Employee ID screen. */
  await tablet.getByRole('heading',{name:/^This tablet is connected to .+/}).waitFor();await tablet.getByRole('button',{name:'Open the time clock',exact:true}).click();
  const idle=async()=>{await tablet.getByRole('heading',{name:'Enter your Employee ID',exact:true}).waitFor();await tablet.waitForFunction(()=>{const input=document.querySelector('input[name=employeeId]');return input&&!input.matches(':disabled');});expect(await tablet.getByLabel('Employee ID',{exact:true}).inputValue()).toBe('');};
  const verify=async()=>{await tablet.bringToFront();await idle();await tablet.getByLabel('Employee ID',{exact:true}).fill('EMP-1');await tablet.getByRole('button',{name:'Continue',exact:true}).click();await tablet.getByRole('heading',{name:'Enter your PIN',exact:true}).waitFor();await tablet.waitForFunction(()=>{const input=document.querySelector('input[name=pin]');return input&&!input.matches(':disabled');});expect(await tablet.locator('input[name=pin]').inputValue()).toBe('');for(const digit of '2468')await tablet.getByRole('button',{name:'Number '+digit,exact:true}).click();await tablet.getByRole('button',{name:'Continue',exact:true}).click();};
  const done=async(action:string)=>{await tablet.getByRole('heading',{name:action+' recorded',exact:true}).waitFor();await tablet.getByRole('button',{name:'Done',exact:true}).click();await idle();};
  await verify();await tablet.getByRole('button',{name:'Clock in',exact:true}).click();await done('Clock in');
  await verify();await tablet.getByRole('button',{name:'Start break',exact:true}).click();await tablet.getByRole('button',{name:'Start Step4 rest, Suggested: 15 min',exact:true}).click();await done('Break start');
  await verify();await tablet.getByRole('button',{name:'End break',exact:true}).click();await done('Break end');
  await verify();await tablet.getByRole('button',{name:'Clock out',exact:true}).click();await tablet.getByRole('button',{name:'Confirm clock out',exact:true}).click();await done('Clock out');
  expect((await company.resource.db.pool.query('SELECT status FROM time_entries WHERE employee_id=\'EMP-1\'')).rows).toEqual([{status:'CLOCKED_OUT'}]);expect((await company.resource.db.pool.query('SELECT count(*)::int n FROM clocker_command_ledger')).rows).toEqual([{n:4}]);expect((await company.resource.db.pool.query('SELECT count(*)::int n FROM break_entries WHERE break_end_at IS NOT NULL')).rows).toEqual([{n:1}]);stages.push({stage:'published-schedule-domain-service-and-normal-owner-pin-tablet-enrollment-punch-break-browser-flow',state:'passed'});
  const employeeCall=async(path:string,body?:unknown,headers:Record<string,string>={})=>employeePage.evaluate(async({path,body,headers}:{path:string;body?:unknown;headers:Record<string,string>})=>{const response=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{...(body===undefined?{}:{'content-type':'application/json'}),...(path.includes('/time-corrections')?{'x-nevora-time-correction':'1'}:{}),...(path.startsWith('/api/payroll/')?{'x-nevora-payroll':'1'}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:response.status,body:await response.json()};},{path,body,headers});
  // A separate fictional missing historical shift is intentionally requested
  // and independently reviewed. Current tablet punches are never backdated.
  const missing={operationId:randomUUID(),kind:'MISSING_ENTRY',locationId:home,proposedStartAt:'2026-11-02T09:00:00-04:00',proposedEndAt:'2026-11-02T17:00:00-04:00',reason:'Fictional employee reports a missed prior-period shift for independent review.'};
  const submitted=await employeeCall('/api/employee/time-corrections',missing,{'x-nevora-correction-authority':correctionAuthority(employeeProof)});expect(submitted.status).toBe(202);expect((await employeeCall('/api/employee/time-corrections',missing,{'x-nevora-correction-authority':correctionAuthority(employeeProof)})).body).toEqual(submitted.body);
  const review={operationId:randomUUID(),requestId:submitted.body.requestId,expectedRevision:submitted.body.revision,decision:'APPROVE',note:'Fictional Owner independently reviewed the employee report.'};
  expect((await employeeCall('/api/manager/time-corrections',review,{'x-nevora-correction-authority':correctionAuthority(employeeProof)})).status).toBe(403);
  const approved=await call('/api/manager/time-corrections',review,{'x-nevora-correction-authority':correctionAuthority(ownerProof)});expect(approved.status).toBe(200);expect(approved.body.state).toBe('approved');expect((await call('/api/manager/time-corrections',review,{'x-nevora-correction-authority':correctionAuthority(ownerProof)})).body).toEqual(approved.body);stages.push({stage:'actual-employee-missing-historical-entry-http-owner-independent-approval-idempotent-no-self-approval',state:'passed'});
  await bound(async()=>{
   const period={startDate:'2026-11-02',endDate:'2026-11-08'},contextPeriod={startDate:'2026-10-26',endDate:'2026-11-08'};
   for(const action of ['APPROVE','FINALIZE'] as const){const cards=await readTimecards(ownerProof,contextPeriod,ex);expect(cards.state).toBe('ready');if(cards.state!=='ready')throw Error('Actual timecards unavailable');const item=cards.cards.find(item=>item.card.employeeId==='EMP-1');if(!item)throw Error('Actual employee timecard absent');const input={operationId:randomUUID(),employeeId:'EMP-1',...contextPeriod,action,expectedRevision:item.revision,expectedSourceHash:item.sourceHash};const receipt=await mutateTimecard(ownerProof,input,ex);expect(receipt.status).toBe(action==='APPROVE'?'approved':'finalized');expect(await mutateTimecard(ownerProof,input,ex)).toEqual(receipt);}
   await saveSettings(ownerProof,{action:'SAVE_SETTINGS',operationId:randomUUID(),expectedRevision:0,effectiveFrom:'2026-01-01',reason:'Fictional explicitly configured native payroll',preferences:{companyName:'Fictional Step4 Company',language:'en',currency:'USD',schedule:{frequency:'WEEKLY',anchorDate:period.startDate,paydayOffsetDays:2},rules:[],automation:{prepare:true,publish:false,reminders:false,reminderLeadDays:[]},bankProfile:null}},ex);
   const facts=nativeInput();facts.wages[0].locationIds=[home];facts.wages[0].workweekPolicy=fictionalWorkweekPolicy('EMP-1');facts.wages[0].wageCentRounding='UNVERIFIED';if(!facts.tax)throw Error('Fictional tax facts absent');facts.tax.prCentRounding='UNVERIFIED';facts.tax.ruleEvidenceReference=null;
   await saveNativeProfile(ownerProof,{action:'SAVE_NATIVE_PROFILE',operationId:randomUUID(),expectedRevision:0,reason:'Fictional 2026 facts; no real company or statutory acceptance',configuration:{schema:'NEVORA_NATIVE_CONFIGURATION_V1',employeeId:'EMP-1',wages:facts.wages,tax:facts.tax,deductions:facts.deductions}},ex);
   await saveNativeProfile(ownerProof,{action:'ATTEST_OPENING_YTD',operationId:randomUUID(),expectedRevision:0,reason:'Fictional attested opening zero',employeeId:'EMP-1',ytd:facts.ytd},ex);
   const close=await readPeriodClose(ownerProof,period,ex);await savePeriodPopulation(ownerProof,{operationId:randomUUID(),expectedRevision:0,sourceHash:close.sourceHash,...period,members:close.members.map(member=>({employeeId:member.employeeId,disposition:member.employeeId==='EMP-1'?'INCLUDE' as const:'EXCLUDE' as const,reason:'Fictional reviewed historical payroll population',employmentFacts:'Fictional prior-period worked shift report',employmentBasis:'MANAGER_ATTESTED' as const}))},ex);
   const prepare={action:'PREPARE',operationId:randomUUID(),period,payday:'2026-11-10'},prepared=await payrollCommand(ownerProof,prepare,ex);expect(await payrollCommand(ownerProof,prepare,ex)).toEqual(prepared);if(!prepared.runId)throw Error('Actual native run missing');const read=await readRun(ownerProof,prepared.runId,ex);expect(read.payload.exceptions).toEqual([]);expect(read.payload.status).toBe('REVIEW_REQUIRED');expect(read.payload.totals?.grossMinor).toBe('16000');
   const approve={action:'APPROVE',operationId:randomUUID(),runId:prepared.runId,expectedRevision:read.payload.revision,reviewToken:read.payload.reviewToken};const receipt=await payrollCommand(ownerProof,approve,ex);expect(await payrollCommand(ownerProof,approve,ex)).toEqual(receipt);
  });
  const workerBinding=await resolveWorkspaceBinding({origin:company.origin},f.store,f.routing,'WORKER');await withWorkspaceBinding(workerBinding,async()=>{const worker=getWorkspaceDb(workerBinding);await workerOnce(worker);await workerOnce(worker);await workerOnce(worker);});
  expect((await company.resource.db.pool.query('SELECT count(*)::int n FROM payroll_publications')).rows).toEqual([{n:1}]);expect((await company.resource.db.pool.query("SELECT kind,count(*)::int n FROM payroll_documents GROUP BY kind ORDER BY kind")).rows).toEqual([{kind:'COMPANY_SUMMARY',n:1},{kind:'EMPLOYEE_STATEMENT',n:1}]);
  const own=await employeeCall('/api/payroll/statements');expect(own.status).toBe(200);expect(own.body.statements).toHaveLength(1);const ownDocument=own.body.statements[0].id;
  expect(await employeePage.evaluate(async(id:string)=>{const response=await fetch('/api/payroll/documents/'+id,{credentials:'same-origin'});return {status:response.status,pdf:(await response.text()).startsWith('%PDF-')};},ownDocument)).toEqual({status:200,pdf:true});stages.push({stage:'actual-finalized-approved-historical-correction-native-2026-payroll-worker-private-publication-own-pay-http',state:'passed'});
  const trialEnd=(await store.business(company.row.workspace_id)).trialEnd;if(trialEnd===null)throw Error('Original provisioned trial absent');
  await tablet.bringToFront();await verify();await tablet.getByRole('button',{name:'Clock in',exact:true}).click();await done('Clock in');
  finance.advance(company.origin,trialEnd+1000-realNow());
  await tablet.reload();await verify();expect(await tablet.getByRole('button',{name:'Clock in',exact:true}).count()).toBe(0);
  await tablet.getByRole('button',{name:'Start break',exact:true}).click();await tablet.getByRole('button',{name:'Start Step4 rest, Suggested: 15 min',exact:true}).click();await done('Break start');await verify();await tablet.getByRole('button',{name:'End break',exact:true}).click();await done('Break end');await verify();await tablet.getByRole('button',{name:'Clock out',exact:true}).click();await tablet.getByRole('button',{name:'Confirm clock out',exact:true}).click();await done('Clock out');await verify();
  browserDiagnostics.pausedPinBeforeReady=await tablet.locator('[data-clocker-pin]').evaluate((node:HTMLElement)=>({phase:node.dataset.clockerPin,busy:node.getAttribute('aria-busy')}));
  /* Phase 6: the paused-workplace line on the clock screen was reworded. */await tablet.getByText('New clock-ins are paused for this workplace. Your Owner can restore access. Ask a manager to record your time.',{exact:true}).waitFor();expect(await tablet.getByRole('button',{name:'Clock in',exact:true}).count()).toBe(0);
  const clockCall=async(body:unknown)=>tablet.evaluate(async({locationKey,body}:{locationKey:string;body:unknown})=>{const response=await fetch('/api/clocker/'+locationKey+'/punch',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','x-nevora-clocker':'1'},body:JSON.stringify(body)});return {status:response.status,body:await response.json()};},{locationKey,body});
  const paused=await clockCall({operation:'state'});expect(paused.status).toBe(200);expect(paused.body.commerceRestriction).toBe('paused');expect(paused.body.snapshot.entry).toBeNull();
  const deniedClockIn=await clockCall({operation:'execute',command:{commandId:randomUUID(),action:'CLOCK_IN',verificationId:paused.body.verificationId,expected:{revision:paused.body.snapshot.revision,timeEntryId:null,timeEntryVersion:null,breakEntryId:null,breakEntryVersion:null}}});expect(deniedClockIn.status).toBe(402);expect(deniedClockIn.body.code).toBe('SUBSCRIPTION_REQUIRED');expect((await company.resource.db.pool.query('SELECT count(*)::int n FROM clocker_command_ledger')).rows).toEqual([{n:8}]);
  const signIn=async(target:typeof page,id:string,secret:string,destination:string)=>{await target.bringToFront();await target.goto(front+'/login?returnTo='+encodeURIComponent(destination));await target.getByLabel('Employee ID',{exact:true}).fill(id);await target.getByLabel('Password',{exact:true}).fill(secret);await target.getByRole('button',{name:'Sign in',exact:true}).click();await target.waitForURL(front+destination);};
  await signIn(page,'OWNER-1',password,'/app/billing');await page.getByText('Access paused',{exact:true}).waitFor();expect((await call('/api/commerce/status')).body).toMatchObject({state:'restricted',reason:'trial_ended',operational:false});expect((await secondCall('/api/commerce/status')).body).toMatchObject({state:'trial',operational:true,activeEmployees:2});
  expect((await call('/api/payroll-export/profiles',undefined,{'x-nevora-payroll-export':'1'})).status).toBe(200);
  await signIn(employeePage,'EMP-1',employeePassword,'/app/my-pay');expect((await employeeCall('/api/payroll/statements')).body.statements.map((row:{id:string})=>row.id)).toEqual([ownDocument]);expect((await employeeCall('/api/payroll-export/profiles',undefined,{'x-nevora-payroll-export':'1'})).status).toBe(403);
  expect(await secondPage.evaluate(async(id:string)=>(await fetch('/api/payroll/documents/'+id,{credentials:'same-origin'})).status,ownDocument)).toBe(404);
  stages.push({stage:'controlled-application-commerce-clock-original-trial-expiry-existing-shift-finishes-new-clock-in-402-own-pay-export-profile-read-isolation',state:'passed'});
  // Real restricted-company status, fresh normal Owner logins and native
  // connectivity events. Held replies preserve actual server response bytes.
  const recoveryErrors:string[]=[],foreignRequests:string[]=[],operationalReads:string[]=[],recoveryReads:{path:string;status:number}[]=[];let recoveryDropped=0;
  const recoveryDiagnostic:{errors:string[];foreignRequests:string[];operationalReads:string[];reads:{path:string;status:number}[];dropped:number;stage:string;focus:unknown[];layout:unknown[];latestStatus:Record<string,unknown>;failure?:unknown;capture?:string}={errors:recoveryErrors,foreignRequests,operationalReads,reads:recoveryReads,dropped:0,stage:'starting',focus:[],layout:[],latestStatus:{}};browserDiagnostics.recoveryResilience=recoveryDiagnostic;
  for(const engine of ['chromium','webkit'] as const){
   const recoveryBrowser=await runtime[engine].launch({headless:true});let recoveryClosed=false;defer(async()=>{if(!recoveryClosed)await recoveryBrowser.close();});
   try{for(const lang of ['en','es'] as AuthLang[]){
    const before=new Set((await company.resource.db.pool.query("SELECT token_hash FROM employee_sessions WHERE employee_id='OWNER-1'")).rows.map(row=>row.token_hash));
    const recoveryContext=await recoveryBrowser.newContext({serviceWorkers:'block',proxy:{server:proxy.server}});await watchContext(recoveryContext,engine+':'+lang);await recoveryContext.tracing.start({screenshots:true,snapshots:true});const recoveryPage=await recoveryContext.newPage();recoveryPage.setDefaultTimeout(15000);let failedStatusReads=0;
    let releaseHeld:(()=>void)|undefined;
    await withManagementBrowserEvidence(async()=>{
    recoveryDiagnostic.stage=engine+':'+lang+':login';
    recoveryPage.on('requestfailed',(request:{url():string})=>{if(new URL(request.url()).pathname==='/api/commerce/status')failedStatusReads++;});
    recoveryPage.on('pageerror',(error:Error)=>recoveryErrors.push(engine+':'+lang+':'+error.message));
    await recoveryContext.route('**/*',async(route:{request():{url():string};abort():Promise<void>;continue():Promise<void>})=>{const url=new URL(route.request().url());if(url.origin!==front){foreignRequests.push(url.origin+url.pathname);await route.abort();return;}await route.continue();});
    recoveryPage.on('response',(response:{url():string;status():number;json():Promise<Record<string,unknown>>})=>{const path=new URL(response.url()).pathname;if(!path.startsWith('/api/'))return;if(recoveryReads.length<128)recoveryReads.push({path,status:response.status()});else recoveryDiagnostic.dropped=++recoveryDropped;if(path==='/api/commerce/status')void response.json().then(value=>{recoveryDiagnostic.latestStatus[engine+':'+lang]={status:response.status(),state:value.state,reason:value.reason,observedAt:value.observedAt,validForMs:value.validForMs};}).catch(()=>{recoveryDiagnostic.latestStatus[engine+':'+lang]={status:response.status(),body:'unavailable'};});if(['/api/notifications','/api/employee/home','/api/company-access/operational-authority'].includes(path)||path.startsWith('/api/manager/'))operationalReads.push(path);});
    const words=lang==='en'?{billing:'Workplace billing',paused:'Access paused',tablet:'This time clock is paused',unavailable:'Access could not be checked',refresh:'Refresh status',open:'Open billing in Velani',pay:'My pay statements',ownDevice:'Open billing on your own device.',settled:'This tablet starts working again when billing is settled.',retry:'Try again',denied:'Sign in with the current workplace Owner account to manage billing.'}:{billing:'Facturación del negocio',paused:'Acceso pausado',tablet:'Este reloj de asistencia está en pausa',unavailable:'No se pudo verificar el acceso',refresh:'Actualizar estado',open:'Abrir facturación en Velani',pay:'Mis comprobantes de pago',ownDevice:'Abre la facturación en tu propio dispositivo.',settled:'Esta tableta vuelve a funcionar cuando la facturación esté al día.',retry:'Intentar de nuevo',denied:'Inicia sesión con la cuenta del dueño actual para administrar la facturación.'};
    await recoveryPage.goto(front+'/login?returnTo=%2Fapp%2Fbilling');if(lang==='es'){await recoveryPage.getByRole('button',{name:/Español$/}).click();await recoveryPage.getByRole('button',{name:AUTH_COPY.es.signIn,exact:true}).waitFor();}
    await recoveryPage.getByLabel(AUTH_COPY[lang].employeeId,{exact:true}).fill('OWNER-1');await recoveryPage.getByLabel(AUTH_COPY[lang].password,{exact:true}).fill(password);await recoveryPage.getByRole('button',{name:AUTH_COPY[lang].signIn,exact:true}).click();await recoveryPage.waitForURL(front+'/app/billing');
    recoveryDiagnostic.focus.push({engine,lang,...await recoveryPage.evaluate(()=>({focus:document.hasFocus(),visibility:document.visibilityState,online:navigator.onLine}))});await recoveryPage.bringToFront();
    const ready=async()=>{await recoveryPage.getByRole('heading',{name:words.billing,exact:true}).waitFor();await recoveryPage.getByText(words.paused,{exact:true}).waitFor();await recoveryPage.getByText(privateLabel,{exact:true}).waitFor();};await ready();
    const currentSession=(await company.resource.db.pool.query("SELECT token_hash FROM employee_sessions WHERE employee_id='OWNER-1'")).rows.filter(row=>!before.has(row.token_hash));expect(currentSession).toHaveLength(1);
    const tabletPath='/clocker/access/paused?from='+encodeURIComponent('/clocker/'+locationKey);
    for(const [kind,path,title] of [['billing','/app/billing',words.billing],['paused',tabletPath,words.tablet],['unavailable',tabletPath+'&reason=billing_status_unavailable',words.unavailable]]){
     recoveryDiagnostic.stage=engine+':'+lang+':'+kind;
     await recoveryPage.goto(front+path);await recoveryPage.getByRole('heading',{name:title,exact:true}).waitFor();if(kind==='billing')await ready();await recoveryPage.evaluate(()=>document.fonts.ready.then(()=>undefined));
     for(const width of [320,390,768,1440]){
      await recoveryPage.setViewportSize({width,height:1000});
      for(const scale of [100,200]){
       await recoveryPage.evaluate((value:number)=>{document.documentElement.style.fontSize=value+'%';},scale);
       const layout=await recoveryPage.evaluate(()=>({viewportWidth:innerWidth,clientWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,fonts:document.fonts.status,overflow:Array.from(document.querySelectorAll('h1,button,a,dt,dd')).map(node=>{const box=node.getBoundingClientRect();return {tag:node.tagName,left:box.left,right:box.right,width:box.width};}).filter(box=>box.left<0||box.right>innerWidth+1).slice(0,8)}));
       recoveryDiagnostic.layout.push({engine,lang,kind,width,scale,...layout});
       expect(layout.scrollWidth<=layout.viewportWidth+1,`${engine}/${lang}/${kind}/${width}/${scale}: ${layout.scrollWidth}/${layout.viewportWidth}, client ${layout.clientWidth}`).toBe(true);
      }
      await recoveryPage.evaluate(()=>{document.documentElement.style.fontSize='100%';});
      await recoveryPage.screenshot({path:join(root,`recovery-${engine}-${lang}-${kind}-${width}.png`),fullPage:true});matrix.push({engine,lang,kind,width,textPercent:[100,200]});
     }
     if(kind!=='billing'){const first=recoveryPage.getByRole('link',{name:words.retry,exact:true}),/* Phase 6: the paused tablet page carries the tablet's own language switch (named for what it does), not the sign-in switch. */languageLabel=lang==='en'?'Español, switch language to Spanish':'English, cambiar idioma a inglés',languageSwitch=recoveryPage.getByRole('button',{name:languageLabel,exact:true});await recoveryPage.waitForFunction((label:string)=>Array.from(document.querySelectorAll('button')).some(button=>button.getAttribute('aria-label')===label&&!button.disabled),languageLabel);await languageSwitch.focus();await recoveryPage.keyboard.press(engine==='webkit'&&process.platform==='darwin'?'Alt+Tab':'Tab');expect(await first.evaluate((node:HTMLElement)=>node===document.activeElement&&node.matches(':focus-visible'))).toBe(true);expect(await first.count()).toBe(1);expect(await recoveryPage.getByRole('link').count()).toBe(1);expect(await first.getAttribute('href')).toBe('/clocker/'+locationKey);expect(await recoveryPage.locator('a[href*="/login"]').count()).toBe(0);await recoveryPage.getByText(words.ownDevice+(kind==='paused'?' '+words.settled:''),{exact:true}).waitFor();expect(await recoveryPage.locator('dl').count()).toBe(0);}
    }
    recoveryDiagnostic.stage=engine+':'+lang+':reload-back';await recoveryPage.goto(front+'/app/billing');await ready();await recoveryPage.reload();await ready();await recoveryPage.getByRole('link',{name:words.pay,exact:true}).click();await recoveryPage.waitForURL(front+'/app/my-pay');await recoveryPage.goBack();await recoveryPage.waitForURL(front+'/app/billing');await ready();
    await recoveryContext.setOffline(true);expect(await recoveryPage.evaluate(()=>navigator.onLine)).toBe(false);await expect.poll(()=>recoveryPage.locator('dl').count()).toBe(0);await recoveryContext.setOffline(false);await ready();
    recoveryDiagnostic.stage=engine+':'+lang+':held-offline';let held=false;const release=new Promise<void>(done=>{releaseHeld=done;});
    await recoveryPage.route('**/api/commerce/status',async(route:{fetch():Promise<unknown>;fulfill(options:{response:unknown}):Promise<void>})=>{const response=await route.fetch();held=true;await release;await route.fulfill({response}).catch(()=>undefined);});
    try{
     await recoveryPage.getByRole('button',{name:words.open,exact:true}).focus();await recoveryPage.keyboard.press(engine==='webkit'&&process.platform==='darwin'?'Alt+Tab':'Tab');expect(await recoveryPage.getByRole('button',{name:words.refresh,exact:true}).evaluate((node:HTMLElement)=>node===document.activeElement)).toBe(true);await recoveryPage.keyboard.press('Enter');await expect.poll(()=>held,{timeout:15000}).toBe(true);expect(await recoveryPage.getByRole('button',{name:words.open,exact:true}).isDisabled()).toBe(true);
     const beforeAbort=failedStatusReads;await recoveryContext.setOffline(true);await expect.poll(()=>failedStatusReads).toBeGreaterThan(beforeAbort);await expect.poll(()=>recoveryPage.locator('dl').count()).toBe(0);releaseHeld?.();await recoveryPage.unroute('**/api/commerce/status');expect(await recoveryPage.getByText(privateLabel,{exact:true}).count()).toBe(0);await recoveryContext.setOffline(false);await ready();
    }finally{releaseHeld?.();await recoveryContext.setOffline(false);}
    recoveryDiagnostic.stage=engine+':'+lang+':session-revocation';await company.resource.db.pool.query('DELETE FROM employee_sessions WHERE token_hash=$1',[currentSession[0].token_hash]);await recoveryPage.getByRole('button',{name:words.refresh,exact:true}).click();await recoveryPage.getByText(words.denied,{exact:true}).waitFor();expect(await recoveryPage.locator('dl').count()).toBe(0);expect(await recoveryPage.getByRole('button',{name:words.open,exact:true}).count()).toBe(0);
    },{releaseBarriers:()=>releaseHeld?.(),captureFailure:async active=>{const snapshot=await recoveryPage.evaluate(()=>({path:location.pathname,focus:document.hasFocus(),visibility:document.visibilityState,online:navigator.onLine,headings:Array.from(document.querySelectorAll('h1')).map(node=>node.textContent?.slice(0,120)).slice(0,4),live:Array.from(document.querySelectorAll('[aria-live]')).map(node=>node.textContent?.slice(0,240)).slice(0,4),privateRegions:document.querySelectorAll('dl').length}));if(active())recoveryDiagnostic.failure=snapshot;await recoveryPage.screenshot({path:join(root,`recovery-${engine}-${lang}-failure.png`),timeout:2000,fullPage:true});},recordCapture:state=>{recoveryDiagnostic.capture=state;},closeBrowser:()=>withOwnedTestResources(async defer=>{defer(()=>recoveryContext.close());await recoveryContext.tracing.stop({path:join(root,`recovery-${engine}-${lang}-trace.zip`)});}),closeApp:async()=>{},writeReport:async()=>{}});
   }}finally{await recoveryBrowser.close();recoveryClosed=true;matrixClosed.push(engine);}
  }
  expect(matrix).toHaveLength(48);expect(recoveryErrors).toEqual([]);expect(foreignRequests).toEqual([]);expect(operationalReads).toEqual([]);expect(recoveryDropped).toBe(0);recoveryDiagnostic.stage='complete';resilienceComplete=true;stages.push({stage:'actual-restricted-company-en-es-two-engine-four-width-reload-back-keyboard-offline-late-read-fencing-and-current-session-denial',state:'passed'});
  // Public billing API/SDK stages are local handler calls with actual Owner
  // handoff authority; the separate Velani UI is never impersonated.
  const billingApi=async(path:string,body:unknown,bearer?:string,operation?:string)=>{const response=await commerceFor(company)(new Request(finance.bridge.origin+path,{method:'POST',headers:{origin:'https://www.thevelani.com','content-type':'application/json',...(bearer?{authorization:'Bearer '+bearer}:{}),...(operation?{'idempotency-key':operation}:{})},body:JSON.stringify(body)}),'127.0.0.1');return {status:response.status,body:await response.json()};};
  const handoff=await call('/api/commerce/handoff',{});expect(handoff.status).toBe(200);const handoffProof=new URL(handoff.body.url).hash.slice('#handoff='.length),exchange=await billingApi('/v1/handoff/exchange',{token:handoffProof});expect(exchange.status).toBe(200);const bearer=exchange.body.accessToken,operation=randomUUID();
  provider.loseCheckoutResponse=true;const unknown=await billingApi('/v1/checkout',{lang:'es'},bearer,operation);expect(unknown.status).toBe(503);expect(provider.sessions.size).toBe(1);expect((await billingApi('/v1/checkout',{lang:'es'},bearer,randomUUID())).status).toBe(409);
  let recovered:Awaited<ReturnType<typeof billingApi>>|undefined;await expect.poll(async()=>{recovered=await billingApi('/v1/checkout',{lang:'es'},bearer,operation);return recovered.status;},{timeout:5000,interval:300}).toBe(200);expect((await billingApi('/v1/checkout',{lang:'en'},bearer,operation)).body.error.code).toBe('idempotency_conflict');expect(provider.sessions.size).toBe(1);
  const checkout=[...provider.sessions.values()][0];expect(recovered?.body.url).toContain(checkout.id);provider.complete(checkout.id);expect((await store.business(company.row.workspace_id)).paidThrough).toBeNull();
  const event={id:'evt_step4_checkout',object:'event',account:'acct_fictional',type:'checkout.session.completed',livemode:false,data:{object:{id:checkout.id,object:'checkout.session'}}};
  const sendEvent=async(value:typeof event,signature?:string)=>{const raw=JSON.stringify(value),response=await commerceFor(company)(new Request(finance.bridge.origin+'/webhooks/stripe',{method:'POST',headers:{'stripe-signature':signature??Stripe.webhooks.generateTestHeaderString({payload:raw,secret:'whsec_fictional_step4_only'})},body:raw}),'127.0.0.1');return response.status;};
  expect(await sendEvent(event,'invalid')).toBe(400);expect(await sendEvent({...event,id:'evt_step4_foreign',account:'acct_foreign'})).toBe(503);expect((await catalog.pool.query('SELECT count(*)::int n FROM commerce.webhooks')).rows).toEqual([{n:0}]);expect(await sendEvent(event)).toBe(200);expect(await sendEvent(event)).toBe(200);expect((await catalog.pool.query('SELECT count(*)::int n FROM commerce.jobs')).rows).toEqual([{n:1}]);
  const billing=billingFor(company);expect(await commerceWorkerOnce(store,billing,async()=>{throw Error('No external mail permitted');})).toMatchObject({state:'processed',kind:'stripe'});
  const subscribed=await store.business(company.row.workspace_id);if(!subscribed.subscriptionId)throw Error('Actual SDK subscription reconciliation absent');const subscription=provider.subscriptions.get(subscribed.subscriptionId);if(!subscription)throw Error('Owned SDK subscription absent');expect(provider.subscriptions.size).toBe(1);expect(subscribed.paidThrough).toBeNull();expect(subscribed.trialEnd).toBe(trialEnd);
  const firstPaidEnd=Math.ceil(trialEnd/1000)+86400;subscription.items.data[0].current_period_end=firstPaidEnd;provider.markPaid(subscription.id,firstPaidEnd);expect(await billing.reconcile()).toEqual({checked:1,failed:0});await page.bringToFront();await page.getByRole('button',{name:'Refresh status',exact:true}).click();await page.getByText('Active',{exact:true}).waitFor();
  finance.advance(company.origin,firstPaidEnd*1000+1000-realNow());subscription.status='past_due';subscription.latest_invoice={id:'in_step4_failed_renewal',created:firstPaidEnd+1};await billing.syncJob({subscriptionId:subscription.id});const originalFailure=(await store.business(company.row.workspace_id)).pastDueSince;expect(originalFailure).toBe((firstPaidEnd+1)*1000);await billing.syncJob({subscriptionId:subscription.id});expect((await store.business(company.row.workspace_id)).pastDueSince).toBe(originalFailure);await page.getByRole('button',{name:'Refresh status',exact:true}).click();await page.getByText('Payment needs attention',{exact:true}).waitFor();
  finance.advance(company.origin,originalFailure!+7*86400000+1000-realNow());await page.getByRole('button',{name:'Refresh status',exact:true}).click();await page.getByText('Access paused',{exact:true}).waitFor();expect((await secondCall('/api/commerce/status')).body).toMatchObject({state:'trial',operational:true});
  const restoredEnd=Math.ceil((realNow()+finance.offset(company.origin))/1000)+15*86400;subscription.items.data[0].current_period_end=restoredEnd;provider.markPaid(subscription.id,restoredEnd);expect(await billing.reconcile()).toEqual({checked:1,failed:0});await page.getByRole('button',{name:'Refresh status',exact:true}).click();await page.getByText('Active',{exact:true}).waitFor();
  expect((await catalog.pool.query('SELECT id,trial_started_at,trial_ends_at FROM commerce.businesses ORDER BY id')).rows).toEqual(originalTrials);expect((await catalog.pool.query('SELECT count(*)::int n FROM commerce.external_installations')).rows).toEqual([{n:2}]);expect(provider.customers.size).toBe(1);expect(provider.sessions.size).toBe(1);expect(provider.subscriptions.size).toBe(1);expect((await company.resource.db.pool.query('SELECT count(*)::int n FROM payroll_publications')).rows).toEqual([{n:1}]);
  stages.push({stage:'actual-owner-handoff-local-public-billing-api-sdk-lost-checkout-recovery-signed-event-dedup-worker-reconcile-failure-grace-restriction-recovery-no-trial-reset-or-duplicates',state:'passed'});
  await page.getByRole('link',{name:'Return to workspace',exact:true}).click();await page.waitForURL(front+'/app');await page.getByRole('button',{name:'Fictional Owner, account menu',exact:true}).click();await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.waitForURL((url:URL)=>url.pathname==='/login');expect((await call('/api/commerce/status')).status).toBe(401);await page.goBack();await page.waitForURL((url:URL)=>url.pathname==='/login');expect(await page.locator('dl').count()).toBe(0);await signIn(page,'OWNER-1',password,'/app/billing');await page.getByText('Active',{exact:true}).waitFor();stages.push({stage:'native-owner-signout-back-does-not-restore-authority-and-normal-reauthentication-recovers',state:'passed'});
  expect(networkDropped).toBe(0);expect(network.every(row=>row.ownedDomain)).toBe(true);expect(runtimeErrors).toEqual([]);expect(windowExceptions).toEqual([]);expect(runtimeErrorsDropped).toBe(0);lifecycleComplete=true;
 });
});
