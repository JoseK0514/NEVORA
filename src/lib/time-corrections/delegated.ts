import {parseEmployeeTimeCorrections,type EmployeeTimeCorrections} from './read-model';
/** Workspace absence applies to any new proposal. Site IDs advise new missing time only;
 * a positive value never proves a multi-site request reviewable. Absent/unavailable is unknown. */
export type DelegatedReviewPreflight={status:'unavailable'}|{status:'ready';scope:'new_missing_entry';hasOtherReviewerInWorkspace:boolean;independentlyReviewableLocationIds:string[];targetCanSelfRequest:boolean};
export type DelegatedShiftContext={assignmentId:string;date:string;locationId:string;blocked:'finalized'|'pending'|null;requestId:string|null};
export type DelegatedTimeCorrections=Extract<EmployeeTimeCorrections,{state:'unavailable'}>|(Extract<EmployeeTimeCorrections,{state:'ready'}>&{employeeId:string;employeeName:string;validForMs:number;recoveryScope:string;shiftContext?:DelegatedShiftContext;reviewPreflight?:DelegatedReviewPreflight});
export function parseDelegatedTimeCorrections(value:unknown,employeeId:string,recoveryScope?:string):DelegatedTimeCorrections{
 const snapshot=parseEmployeeTimeCorrections(value);if(snapshot.state==='unavailable')return snapshot;
 const v=value as Record<string,unknown>;
 if(v.employeeId!==employeeId||typeof v.employeeName!=='string'||!v.employeeName.trim()||v.employeeName.length>300||typeof v.validForMs!=='number'||!Number.isSafeInteger(v.validForMs)||v.validForMs<1||v.validForMs>15000||!snapshot.authority||typeof v.recoveryScope!=='string'||!/^[a-f0-9]{64}$/.test(v.recoveryScope)||(recoveryScope!==undefined&&v.recoveryScope!==recoveryScope))throw Error('Current delegated correction context unavailable');
 const c=v.shiftContext as DelegatedShiftContext|undefined;
 if(c!==undefined&&(!c||typeof c.assignmentId!=='string'||!c.assignmentId||c.assignmentId.length>300||!/^\d{4}-\d{2}-\d{2}$/.test(c.date)||!snapshot.locations.some(l=>l.id===c.locationId)||![null,'finalized','pending'].includes(c.blocked)||(c.requestId!==null&&!snapshot.requests.some(r=>r.id===c.requestId&&r.status==='PENDING'))))throw Error('Invalid published shift context');
 const preflight=parseDelegatedReviewPreflight(v.reviewPreflight,snapshot.locations.map(l=>l.id));
 return {...snapshot,...(preflight?{reviewPreflight:preflight}:{}),...(c?{shiftContext:c}:{}),employeeId,employeeName:v.employeeName,validForMs:v.validForMs,recoveryScope:v.recoveryScope};
}

export function parseDelegatedReviewPreflight(value:unknown,locationIds:readonly string[]):DelegatedReviewPreflight|undefined {
 if(value===undefined)return undefined;
 if(!value||typeof value!=='object')throw Error('Invalid review preflight');
 const v=value as Record<string,unknown>;
 if(v.status==='unavailable')return {status:'unavailable'};
 if(v.status!=='ready'||v.scope!=='new_missing_entry'||!Array.isArray(v.independentlyReviewableLocationIds)||v.independentlyReviewableLocationIds.length>100||new Set(v.independentlyReviewableLocationIds).size!==v.independentlyReviewableLocationIds.length||v.independentlyReviewableLocationIds.some(id=>typeof id!=='string'||!locationIds.includes(id))||typeof v.hasOtherReviewerInWorkspace!=='boolean'||(!v.hasOtherReviewerInWorkspace&&v.independentlyReviewableLocationIds.length>0)||typeof v.targetCanSelfRequest!=='boolean')throw Error('Invalid review preflight');
 return {status:'ready',scope:'new_missing_entry',hasOtherReviewerInWorkspace:v.hasOtherReviewerInWorkspace,independentlyReviewableLocationIds:[...v.independentlyReviewableLocationIds],targetCanSelfRequest:v.targetCanSelfRequest};
}
