import {parseEmployeeTimeCorrections,type EmployeeTimeCorrections} from './read-model';
export type DelegatedShiftContext={assignmentId:string;date:string;locationId:string;blocked:'finalized'|'pending'|null;requestId:string|null};
export type DelegatedTimeCorrections=Extract<EmployeeTimeCorrections,{state:'unavailable'}>|(Extract<EmployeeTimeCorrections,{state:'ready'}>&{employeeId:string;employeeName:string;validForMs:number;recoveryScope:string;shiftContext?:DelegatedShiftContext});
export function parseDelegatedTimeCorrections(value:unknown,employeeId:string,recoveryScope?:string):DelegatedTimeCorrections{
 const snapshot=parseEmployeeTimeCorrections(value);if(snapshot.state==='unavailable')return snapshot;
 const v=value as Record<string,unknown>;
 if(v.employeeId!==employeeId||typeof v.employeeName!=='string'||!v.employeeName.trim()||v.employeeName.length>300||typeof v.validForMs!=='number'||!Number.isSafeInteger(v.validForMs)||v.validForMs<1||v.validForMs>15000||!snapshot.authority||typeof v.recoveryScope!=='string'||!/^[a-f0-9]{64}$/.test(v.recoveryScope)||(recoveryScope!==undefined&&v.recoveryScope!==recoveryScope))throw Error('Current delegated correction context unavailable');
 const c=v.shiftContext as DelegatedShiftContext|undefined;
 if(c!==undefined&&(!c||typeof c.assignmentId!=='string'||!c.assignmentId||c.assignmentId.length>300||!/^\d{4}-\d{2}-\d{2}$/.test(c.date)||!snapshot.locations.some(l=>l.id===c.locationId)||![null,'finalized','pending'].includes(c.blocked)||(c.requestId!==null&&!snapshot.requests.some(r=>r.id===c.requestId&&r.status==='PENDING'))))throw Error('Invalid published shift context');
 return {...snapshot,...(c?{shiftContext:c}:{}),employeeId,employeeName:v.employeeName,validForMs:v.validForMs,recoveryScope:v.recoveryScope};
}
