import {spawnSync,execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,existsSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,isAbsolute} from 'node:path';
import {createServer} from 'node:net';
import {randomBytes} from 'node:crypto';

// This runner owns a NEW loopback server; it cannot accept application targets.
if(process.env.DATABASE_URL||process.env.NEVORA_CONTROL_DATABASE_URL||process.env.FUEL_TEST_DATABASE_URL)throw Error('Unset existing application/test database targets before owned onboarding tests.');
const args=process.argv.slice(2),suites=['registration','isolation-routing','isolation-auth','isolation-native','native-signup','provisioning','owner-activation','setup','people','invitations','journey','operations','commerce','workforce-operations','worker-enrollment','worker-enrollment-runtime','step4-local','central-billing','all'];
const production=args.at(-1)==='--production';
if(production)args.pop();
const suite=args.length===0?'all':args.length===2&&args[0]==='--suite'?args[1]:null;
if(!suite||!suites.includes(suite))throw Error('Use --suite with a documented onboarding suite.');
if(production&&!['step4-local','central-billing'].includes(suite))throw Error('Production builds are available for the owned browser suites.');
if(suite==='step4-local'&&(!process.env.NEVORA_STEP4_EVIDENCE||!isAbsolute(process.env.NEVORA_STEP4_EVIDENCE)))throw Error('Step4 requires an explicit absolute external evidence directory.');
if(suite==='central-billing'&&(!process.env.NEVORA_CENTRAL_BILLING_EVIDENCE||!isAbsolute(process.env.NEVORA_CENTRAL_BILLING_EVIDENCE)))throw Error('Central billing requires an explicit absolute external evidence directory.');
const localBinary=resolve('.superpowers/sdd/2026-11-07-self-service-owner-onboarding/tools/postgres17/package/native/bin');
const bin=process.env.NEVORA_TEST_PG_BIN??localBinary;
if(!existsSync(join(bin,'initdb'))||!existsSync(join(bin,'pg_ctl')))throw Error('NEVORA_TEST_PG_BIN must identify an existing PostgreSQL binary directory.');
const port=await new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const a=s.address();s.close(()=>ok(a.port));});});
const owned=mkdtempSync(join(tmpdir(),'nv-onboarding-')),data=join(owned,'data'),marker=randomBytes(16).toString('hex'),password=randomBytes(24).toString('base64url'),user='nv_onboard_'+marker.slice(0,8);
writeFileSync(join(owned,'owner'),marker,{mode:0o600});writeFileSync(join(owned,'password'),password,{mode:0o600});
function run(name,a){const r=spawnSync(join(bin,name),a,{encoding:'utf8',timeout:60000});if(r.error||r.status!==0)throw Error('Owned PostgreSQL '+name+' failed: '+(r.error?.message??r.stderr??r.stdout));}
let exit=1,started=false,stopped=false;
try{
 run('initdb',['-D',data,'-U',user,'--auth-local=scram-sha-256','--auth-host=scram-sha-256','--pwfile',join(owned,'password'),'--encoding=UTF8','--no-locale']);
 run('pg_ctl',['-D',data,'-l',join(owned,'postgres.log'),'-w','start','-o',`-h 127.0.0.1 -p ${port} -k ${owned}`]);
 started=true;
 console.log('Owned onboarding PostgreSQL started on loopback; existing databases are not used.');
 const env={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,NODE_ENV:'test',NEVORA_ONBOARDING_TEST_ADMIN_URL:`postgresql://${user}:${password}@127.0.0.1:${port}/postgres`,NEVORA_ONBOARDING_TEST_CUSTODY_DIR:owned,NEVORA_ONBOARDING_TEST_CUSTODY:marker,NEVORA_ONBOARDING_TEST_SUITE:suite,NEVORA_TEST_PG_BIN:bin,NEVORA_TEST_PG_CLIENT_BIN:process.env.NEVORA_TEST_PG_CLIENT_BIN??(existsSync(resolve('.superpowers/sdd/2026-11-07-self-service-owner-onboarding/tools/pgclients17/bin/pg_dump'))?resolve('.superpowers/sdd/2026-11-07-self-service-owner-onboarding/tools/pgclients17/bin'):bin)};
 if(suite==='step4-local'||suite==='central-billing'){
  if(production)env.NEVORA_OWNED_ONBOARDING_PRODUCTION_BUILD='1';
  if(suite==='step4-local')env.NEVORA_STEP4_EVIDENCE=process.env.NEVORA_STEP4_EVIDENCE;else env.NEVORA_CENTRAL_BILLING_EVIDENCE=process.env.NEVORA_CENTRAL_BILLING_EVIDENCE;
  const browserDb=new URL(env.NEVORA_ONBOARDING_TEST_ADMIN_URL);browserDb.pathname='/nevora_exchange_test_s4_'+marker.slice(0,12);
  env.FUEL_TEST_DATABASE_URL=browserDb.href;env.FUEL_TEST_ALLOW_DESTRUCTIVE_TEARDOWN='yes';
 }
 const testArgs=['scripts/run-rstest.mjs','run','--config',suite==='step4-local'?'vitest.step4-local.config.mts':suite==='central-billing'?'vitest.central-billing-browser.config.mts':'vitest.onboarding-integration.config.mts'];
 if(suite==='step4-local'||suite==='central-billing')testArgs.push('--reporter=default','--reporter=json','--outputFile='+join(suite==='step4-local'?env.NEVORA_STEP4_EVIDENCE:env.NEVORA_CENTRAL_BILLING_EVIDENCE,'vitest.json'));
 const r=spawnSync(process.execPath,testArgs,{env,stdio:'inherit'});exit=r.status??1;
}finally{
 if(existsSync(join(data,'postmaster.pid')))run('pg_ctl',['-D',data,'-w','stop','-m','fast']);
 stopped=started&&!existsSync(join(data,'postmaster.pid'));
 if(readFileSync(join(owned,'owner'),'utf8')!==marker)throw Error('Owned onboarding cleanup custody mismatch');
 rmSync(owned,{recursive:true,force:true});
 if(suite==='step4-local'||suite==='central-billing')writeFileSync(join(suite==='step4-local'?process.env.NEVORA_STEP4_EVIDENCE:process.env.NEVORA_CENTRAL_BILLING_EVIDENCE,'owned-cluster.json'),JSON.stringify({suite,production,sourceSha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),started,stopped,removed:!existsSync(owned),exitCode:exit},null,2)+'\n',{flag:'wx'});
 console.log('Owned onboarding PostgreSQL stopped and temporary cluster removed.');
}
process.exitCode=exit;
