import {expect,it} from '@rstest/core';
import {openShiftClaimIntents} from './open-shift-claim';
import {notificationPolicyFor} from './policy';
import {evaluateNotificationSource} from '../data/notification-state';
import {buildPushEnvelope} from './payloads';
import {nativeDestination,inboxKind} from '../native-api/notifications';
import type {SourceSnapshot} from './types';
const policy=notificationPolicyFor('America/Puerto_Rico');
const now=new Date('2030-10-16T14:00:00Z');
const owner={employeeId:'owner',role:'OWNER' as const,active:true,allowedLocationIds:[],operationalCompany:true};
const input={id:'posting',assignmentId:'assignment',startsAt:'2030-10-17T14:00:00Z',observedAt:now.toISOString(),recipients:[owner,{...owner,role:'MANAGER' as const},{...owner,role:'EMPLOYEE' as const}],config:{environment:'test' as const,policy}};
it('creates one deduplicated Owner intent, respecting quiet hours and expiry',()=>{
 const [intent]=openShiftClaimIntents(input);expect(openShiftClaimIntents(input)).toHaveLength(1);
 expect(openShiftClaimIntents(input)[0].eventKey).toBe(intent.eventKey);
 expect(intent).toMatchObject({employeeId:'owner',type:'OPEN_SHIFT_CLAIM',source:{kind:'OPEN_SHIFT_CLAIM',id:'posting',version:'assignment'}});
 expect(openShiftClaimIntents({...input,observedAt:'2030-10-17T02:00:00Z',startsAt:'2030-10-17T10:00:00Z'})).toEqual([]);
 expect(buildPushEnvelope({...intent,id:'11111111-1111-4111-8111-111111111111'},'generation')).toMatchObject({title:'Open shift claimed',body:'Open NEVORA to review it.'});
 expect(nativeDestination(intent.actionHref!,'OWNER')).toEqual({screen:'home'});
 expect(inboxKind({label:'Open shift claimed',eventType:intent.type})).toBe('OPEN_SHIFT_CLAIM');
});
it('rejects missing, replaced, expired and no-longer-Owner sources',()=>{
 const [intent]=openShiftClaimIntents(input);
 const source:SourceSnapshot={kind:'OPEN_SHIFT_CLAIM',source:{kind:'OPEN_SHIFT_CLAIM',id:input.id,version:input.assignmentId},updatedAt:input.observedAt,locationId:'loc',date:'2030-10-17',startsAt:input.startsAt,employeeName:'Fictional Person'};
 expect(evaluateNotificationSource(intent,owner,source,now,policy).deliverable).toBe(true);
 expect(evaluateNotificationSource(intent,owner,null,now,policy).deliverable).toBe(false);
 expect(evaluateNotificationSource(intent,owner,{...source,source:{...source.source,version:'replacement'}},now,policy).deliverable).toBe(false);
 expect(evaluateNotificationSource(intent,{...owner,role:'MANAGER'},source,now,policy).deliverable).toBe(false);
 expect(evaluateNotificationSource(intent,owner,source,new Date(input.startsAt),policy).deliverable).toBe(false);
});
