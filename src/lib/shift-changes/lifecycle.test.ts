import { expect,it } from '@rstest/core';
import { decideShiftChangeTransition } from './lifecycle';
import type { TransitionInput, ConsentSnapshot } from './types';
const consent: ConsentSnapshot = {employeeId:'source',consentedAt:'2026-10-01T00:00:00Z',source:{shiftId:'shift',scheduleId:'schedule',workspaceId:'workspace',timeZone:'America/Puerto_Rico',weekStart:'2026-10-05',date:'2026-10-06',startTime:'10:00',endTime:'18:00',locationId:'location',employeeId:'source',assignmentEpisodeId:'episode',termsRevision:1,positionId:null,isDesignatedLead:false,scheduledBreaks:{status:'UNKNOWN'}},target:null};
const input: TransitionInput = {request:{id:'request',kind:'COVERAGE',status:'OPEN',revision:1,legacyManual:false,requestedByEmployeeId:'source',targetEmployeeId:null,requesterConsent:consent,targetConsent:null,recordedApprovalMode:'AUTOMATIC_WHEN_VALID',effectiveApprovalMode:'AUTOMATIC_WHEN_VALID'},command:{kind:'ACCEPT',operationId:'operation',requestId:'request',expectedRevision:1},actor:{id:'target',firstName:'Test',lastName:'Target',role:'EMPLOYEE',primaryLocationId:'location'},evaluation:{decision:'ELIGIBLE',issues:[],affectedWeeks:['2026-10-05'],proposedAssignments:[{shiftId:'shift',employeeId:'target'}],scheduledProjections:[]},deadline:{status:'READY',allowed:true,submissionDeadline:'2026-10-04T00:00:00Z',completionDeadline:'2026-10-06T00:00:00Z'}};
it('records explicit acceptance and completes valid automatic coverage',()=>expect(decideShiftChangeTransition(input)).toMatchObject({status:'NEXT',nextStatus:'APPROVED',revision:2,effects:expect.arrayContaining(['RECORD_TARGET_CONSENT','APPLY_ASSIGNMENTS','RELEASE_PARTICIPATION'])}));
it('keeps manual requests pending when current policy is loosened',()=>expect(decideShiftChangeTransition({...input,request:{...input.request,recordedApprovalMode:'MANAGER_REVIEW'}})).toMatchObject({status:'NEXT',nextStatus:'MANAGER_PENDING'}));
it('never promotes legacy requests automatically',()=>expect(decideShiftChangeTransition({...input,request:{...input.request,legacyManual:true}})).toEqual({status:'REFUSED',code:'LEGACY_MANUAL'}));
it('cannot reopen terminal requests',()=>expect(decideShiftChangeTransition({...input,request:{...input.request,status:'APPROVED'}})).toEqual({status:'REFUSED',code:'TERMINAL'}));
it.each(['BLOCKED','UNVERIFIED'] as const)('manager cannot bypass %s',decision=>expect(decideShiftChangeTransition({...input,request:{...input.request,status:'MANAGER_PENDING'},actor:{...input.actor,role:'OWNER'},command:{...input.command,kind:'MANAGER_APPROVE'},evaluation:{...input.evaluation,decision}})).toEqual({status:'REFUSED',code:decision}));
it('rejects self-claim and stale revisions',()=>{
 expect(decideShiftChangeTransition({...input,actor:{...input.actor,id:'source'}})).toEqual({status:'REFUSED',code:'FORBIDDEN'});
 expect(decideShiftChangeTransition({...input,command:{...input.command,expectedRevision:2}})).toEqual({status:'REFUSED',code:'CONFLICT'});
});
it('refuses expired completion even after consent',()=>expect(decideShiftChangeTransition({...input,deadline:{...input.deadline,allowed:false}})).toEqual({status:'REFUSED',code:'DEADLINE'}));
it('does not allow a manager to fabricate missing target consent',()=>expect(decideShiftChangeTransition({...input,request:{...input.request,status:'MANAGER_PENDING'},actor:{...input.actor,role:'MANAGER'},command:{...input.command,kind:'MANAGER_APPROVE'}})).toEqual({status:'REFUSED',code:'CONSENT_REQUIRED'}));


it('manager closure ends coverage without changing assignments or reopening expired requests',()=>{
 const closed={...input,actor:{...input.actor,role:'MANAGER' as const},command:{...input.command,kind:'MANAGER_CLOSE' as const}};
 expect(decideShiftChangeTransition(closed)).toEqual({status:'NEXT',nextStatus:'CANCELLED',revision:input.request.revision+1,effects:['RELEASE_PARTICIPATION','APPEND_EVENT']});
 expect(decideShiftChangeTransition({...closed,request:{...input.request,status:'EXPIRED'}})).toEqual({status:'REFUSED',code:'TERMINAL'});
 expect(decideShiftChangeTransition({...closed,actor:input.actor})).toEqual({status:'REFUSED',code:'FORBIDDEN'});
});
