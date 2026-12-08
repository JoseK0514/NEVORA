import {it, expect} from '@rstest/core';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createOwnedNextApp} from './owned-next-app';

// Ordinary empty requests exercise the actual Next proxy boundary before any
// authentication or command processing. No customer credentials/data are used.
const deferredApis = [
 '/api/billing', '/api/commerce', '/api/conversations', '/api/owner/advisor', '/api/manager/advisor',
 '/api/reports', '/api/payroll', '/api/period-close',
 '/api/employee/scheduling-restrictions', '/api/manager/scheduling-restrictions',
 '/api/employee/communications', '/api/manager/communications', '/api/manager/reminders',
 '/app/api/push', '/api/compensation', '/api/employee-memos',
 '/api/workforce/pto-accrual-receipts', '/api/workforce/pto-accrual',
 '/api/workspace-presentation', '/api/workspace-presentation/logo', '/api/owner/activity',
 '/api/clocker/photos/review', '/api/clocker/north/photos/fixture', '/api/clocker/north/face-verification',
 '/api/onboarding/registrations', '/api/onboarding/verification',
];

it('serves first-profile deferred API refusals and retained workforce admission through owned Next', async () => {
 const evidence=process.env.NEVORA_FIRST_RELEASE_EVIDENCE;
 if(!evidence)throw Error('Select explicit external first-release evidence');
 await mkdir(evidence,{recursive:true});
 const app=await createOwnedNextApp(evidence,{releaseProfile:'first'});
 const observations:unknown[]=[];
 try {
  for(const path of deferredApis){
   const response=await fetch(app.url+path,{method:'POST',redirect:'manual',
    headers:{origin:app.url,'content-type':'application/json'},body:'{}'});
   const body=await response.json();
   observations.push({path,status:response.status,body});
   expect(response.status,path).toBe(404);
   expect(body,path).toEqual({error:'not_found'});
   expect(response.headers.get('cache-control'),path).toContain('no-store');
  }
  for(const [path,header,expected] of [
   ['/api/workforce/settings','x-nevora-workforce',{state:'unavailable'}],
   ['/api/workforce/leave','x-nevora-workforce',{state:'unavailable'}],
   ['/api/open-shifts','x-nevora-open-shifts',{state:'unavailable'}],
   ['/api/staff-tasks/commands','x-nevora-staff-task',{state:'blocked',reason:'access_denied'}],
  ] as const){
   const response=await fetch(app.url+path,{method:'POST',redirect:'manual',
    headers:{origin:app.url,'content-type':'application/json',[header]:'1'},body:'{}'});
   const body=await response.json();
   observations.push({path,status:response.status,body});
   expect(response.status,path).toBe(401);
   expect(body,path).toEqual(expected);
  }
  for(const [method,path] of [
   ['GET','/api/mobile/v1/employee/open-shifts'],
   ['GET','/api/mobile/v1/employee/staff-tasks/today'],
   ['GET','/api/mobile/v1/owner/updates/context'],
   ['GET','/api/mobile/v1/owner/clocker-devices'],
   ['POST','/api/mobile/v1/owner/clocker-devices'],
   ['POST','/api/mobile/v1/owner/clocker-devices/fictional-tablet/rotate'],
   ['POST','/api/mobile/v1/owner/schedule/weeks/2026-12-07/generate'],
   ['POST','/api/mobile/v1/employee/calendar/authenticated'],
  ] as const){
   const response=await fetch(app.url+path,method==='GET'?{method}:{method,headers:{'content-type':'application/json'},body:'{}'});
   const body=await response.json();
   observations.push({path,status:response.status,body});
   expect(response.status,path).toBe(401);
   expect(body,path).toEqual({apiVersion:1,state:'signed_out'});
  }
  const calendarPath='/api/calendar/schedule.ics';
  const calendar=await fetch(app.url+calendarPath);
  expect(calendar.status).toBe(401);
  expect(calendar.headers.get('www-authenticate')).toContain('Basic realm=');
  observations.push({path:calendarPath,status:calendar.status});
  const dispatchPath='/api/internal/notifications/native-dispatch';
  const dispatch=await fetch(app.url+dispatchPath);
  expect(dispatch.status).toBe(401);
  observations.push({path:dispatchPath,status:dispatch.status});
 } finally {
  await writeFile(join(evidence,'route-observations.json'),JSON.stringify({profile:'first',sourceHashes:app.sourceHashes,observations},null,2));
  await app.close();
 }
});

it('keeps PTO and staff-task routes behind their normal full-profile session admission', async () => {
 const evidence=process.env.NEVORA_FIRST_RELEASE_EVIDENCE;
 if(!evidence)throw Error('Select explicit external first-release evidence');
 const directory=join(evidence,'full-profile-control');
 const app=await createOwnedNextApp(directory,{releaseProfile:'full'});
 const observations:unknown[]=[];
 try {
  for(const [path,header,body] of [
   ['/api/workforce/pto-accrual','x-nevora-workforce',{state:'unavailable'}],
   ['/api/staff-tasks/commands','x-nevora-staff-task',{state:'blocked',reason:'access_denied'}],
   ['/api/staff-tasks/context','x-nevora-staff-task',{state:'blocked',reason:'access_denied'}],
  ] as const){
   const response=await fetch(app.url+path,{method:'POST',redirect:'manual',
    headers:{origin:app.url,'content-type':'application/json',[header]:'1'},body:'{}'});
   const actual=await response.json();
   observations.push({path,status:response.status,body:actual});
   expect(response.status,path).toBe(401);
   expect(actual,path).toEqual(body);
  }
 } finally {
  await writeFile(join(directory,'route-observations.json'),JSON.stringify({profile:'full',sourceHashes:app.sourceHashes,observations},null,2));
  await app.close();
 }
});
