import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {prioritizeUbuntuArchive} from './ci-ubuntu-mirrors.mjs';

const available=async()=>({status:200});
const runnerMirrors='http://azure.archive.ubuntu.com/ubuntu/\tpriority:1\nhttps://archive.ubuntu.com/ubuntu/\tpriority:2\nhttps://security.ubuntu.com/ubuntu/\tpriority:3\n';
test('prefers the existing official HTTPS archive while retaining the Azure fallback',async()=>{
 const result=await prioritizeUbuntuArchive(runnerMirrors,available);
 assert.equal(result,'https://archive.ubuntu.com/ubuntu/\tpriority:1\nhttps://security.ubuntu.com/ubuntu/\tpriority:2\nhttp://azure.archive.ubuntu.com/ubuntu/\tpriority:3\n');
 assert.equal(await prioritizeUbuntuArchive(result,available),result);
});
test('retains only the observed AWS Ubuntu fallbacks while preferring the same signed official archives',async()=>{
 for(const region of ['us-east-1','us-east-2','us-west-2']){
  const host=`http://${region}.ec2.archive.ubuntu.com`;
  const source=runnerMirrors.replace('http://azure.archive.ubuntu.com',host);
  const result=await prioritizeUbuntuArchive(source,available);
  assert.equal(result,`https://archive.ubuntu.com/ubuntu/\tpriority:1\nhttps://security.ubuntu.com/ubuntu/\tpriority:2\n${host}/ubuntu/\tpriority:3\n`);
  assert.equal(await prioritizeUbuntuArchive(result,available),result);
  for(const value of [host+'.evil.invalid','http://unobserved.ec2.archive.ubuntu.com'])await assert.rejects(()=>prioritizeUbuntuArchive(source.replace(host,value),available),/Unexpected Ubuntu mirror inventory/);
 }
});
test('refuses an unexpected mirror inventory instead of changing package trust',async()=>{
 let probes=0;
 const record=async()=>{probes++;return {status:200};};
 for(const source of ['',runnerMirrors.replace('https://archive.ubuntu.com','https://unexpected.invalid'),runnerMirrors+runnerMirrors.split('\n')[0]+'\n'])await assert.rejects(()=>prioritizeUbuntuArchive(source,record),/Unexpected Ubuntu mirror inventory/);
 assert.equal(probes,0);
});
test('names the inventory it found, so a changed runner image can be reviewed',async()=>{
 const changed=runnerMirrors.replace('http://azure.archive.ubuntu.com','http://eastus.azure.archive.ubuntu.com');
 await assert.rejects(()=>prioritizeUbuntuArchive(changed,available),error=>error.message.includes('http://eastus.azure.archive.ubuntu.com/ubuntu/ priority:1')&&error.message.includes('https://security.ubuntu.com/ubuntu/ priority:3'));
});
test('the command refuses execution outside GitHub Actions before touching system files',()=>{
 const result=spawnSync(process.execPath,[fileURLToPath(new URL('./ci-ubuntu-mirrors.mjs',import.meta.url))],{encoding:'utf8',env:{GITHUB_ACTIONS:'false',RUNNER_OS:'Linux'}});
 assert.equal(result.status,1);
 assert.match(result.stderr,/Ubuntu mirror preparation requires a GitHub Linux runner and root/);
});

test('promotes the existing regional mirror when both preferred archives are unavailable',async()=>{
 const probes=[];
 const result=await prioritizeUbuntuArchive(runnerMirrors,async(url,options)=>{
  probes.push({url,options});
  if(url.startsWith('https://archive.ubuntu.com/'))throw Error('connection timeout');
  return {status:url.startsWith('http://azure.archive.ubuntu.com/')?200:503};
 });
 assert.equal(result,runnerMirrors);
 assert.equal(probes.length,12);
 assert(probes.every(({options})=>options.method==='HEAD'&&options.redirect==='error'&&options.signal instanceof AbortSignal));
 assert.deepEqual([...new Set(probes.map(({url})=>new URL(url).pathname))].sort(),[
  '/ubuntu/dists/noble-backports/InRelease','/ubuntu/dists/noble-security/InRelease',
  '/ubuntu/dists/noble-updates/InRelease','/ubuntu/dists/noble/InRelease',
 ]);
});

test('a mirror missing an index or returning a redirect yields to an approved archive serving every required index',async()=>{
 const archive='https://archive.ubuntu.com/ubuntu/',security='https://security.ubuntu.com/ubuntu/',regional='http://azure.archive.ubuntu.com/ubuntu/';
 const result=await prioritizeUbuntuArchive(runnerMirrors,async(url)=>{
  if(url===archive+'dists/noble-security/InRelease')return {status:404};
  if(url.startsWith(regional))return {status:302};
  return {status:200};
 });
 assert.equal(result,security+'\tpriority:1\n'+archive+'\tpriority:2\n'+regional+'\tpriority:3\n');
});

test('all probes share one short deadline and apt retains every approved mirror if none answers',async t=>{
 const controller=new AbortController();
 const deadline=t.mock.method(AbortSignal,'timeout',milliseconds=>{
  assert(milliseconds>0&&milliseconds<=5000);
  queueMicrotask(()=>controller.abort());
  return controller.signal;
 });
 const signals=[];
 const request=(_url,{signal})=>new Promise((_resolve,reject)=>{
  signals.push(signal);
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
 });
 const result=await prioritizeUbuntuArchive(runnerMirrors,request);
 assert.equal(result,'https://archive.ubuntu.com/ubuntu/\tpriority:1\nhttps://security.ubuntu.com/ubuntu/\tpriority:2\nhttp://azure.archive.ubuntu.com/ubuntu/\tpriority:3\n');
 assert.equal(signals.length,12);
 assert(signals.every(signal=>signal===controller.signal));
 assert.equal(deadline.mock.callCount(),1);
 assert(controller.signal.aborted);
});
