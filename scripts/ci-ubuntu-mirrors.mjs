import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export async function prioritizeUbuntuArchive(source,request=fetch){
 // Preserve only a runner fallback observed in actual hosted evidence. Canonical
 // cloud-init documents the <region>.ec2.archive.ubuntu.com Ubuntu mirror family.
 const fallbacks=[
  'http://azure.archive.ubuntu.com/ubuntu/',
  'http://us-east-1.ec2.archive.ubuntu.com/ubuntu/',
  'http://us-east-2.ec2.archive.ubuntu.com/ubuntu/',
  'http://us-west-2.ec2.archive.ubuntu.com/ubuntu/',
 ];
 const lines=source.trim().split(/\r?\n/).map(line=>line.trim().split(/\s+/));
 const fallback=lines.find(([url])=>fallbacks.includes(url))?.[0];
 const approved=['https://archive.ubuntu.com/ubuntu/','https://security.ubuntu.com/ubuntu/',fallback];
 if(lines.length!==approved.length||new Set(lines.map(([url])=>url)).size!==approved.length||lines.some(([url,priority,...extra])=>!approved.includes(url)||!/^priority:[1-3]$/.test(priority??'')||extra.length))throw Error('Unexpected Ubuntu mirror inventory: '+JSON.stringify(lines.slice(0,10).map(parts=>parts.join(' ').slice(0,160))));
 // Check the same signed archive indexes apt will request. Probes only determine
 // order; apt remains responsible for verifying release signatures and packages.
 const suites=['noble','noble-updates','noble-backports','noble-security'];
 const signal=AbortSignal.timeout(3000);
 const reachable=await Promise.all(approved.map(async archive=>{
  const results=await Promise.all(suites.map(async suite=>{
   try{
    const response=await request(archive+'dists/'+suite+'/InRelease',{method:'HEAD',redirect:'error',signal});
    return response.status===200;
   }catch{return false;}
  }));
  return results.every(Boolean);
 }));
 const first=approved.find((_url,index)=>reachable[index]);
 const ordered=first?[first,...approved.filter(url=>url!==first)]:approved;
 return ordered.map((url,index)=>`${url}\tpriority:${index+1}\n`).join('');
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(process.platform!=='linux'||process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_OS!=='Linux'||process.getuid?.()!==0)throw Error('Ubuntu mirror preparation requires a GitHub Linux runner and root');
 const path='/etc/apt/apt-mirrors.txt';
 const ordered=await prioritizeUbuntuArchive(readFileSync(path,'utf8'));
 writeFileSync(path,ordered);
 console.log('First Ubuntu archive for this runner: '+ordered.split('\t')[0]);
}
