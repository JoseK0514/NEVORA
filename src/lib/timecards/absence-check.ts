import {parsePeriod, type Period} from './project';
export type AbsenceSelection = Period & {employeeId:string;assignmentId:string;locationId:string};
export type AbsenceCheck = {state:'ready';requestId:string|null;validForMs:number} | {state:'stale'} | {state:'unavailable'} | {state:'older'};
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=200&&v===v.trim()&&!/[\p{Cc}\p{Cf}]/u.test(v);
export function parseAbsenceSelection(v:Record<string,unknown>):AbsenceSelection {
 if(Object.keys(v).sort().join(',')!=='assignmentId,employeeId,endDate,locationId,startDate'||!id(v.employeeId)||!id(v.assignmentId)||!id(v.locationId)||typeof v.startDate!=='string'||typeof v.endDate!=='string')throw Error('Invalid absence selection');
 return {...parsePeriod(v.startDate,v.endDate),employeeId:v.employeeId,assignmentId:v.assignmentId,locationId:v.locationId};
}
export function parseAbsenceCheck(v:unknown):AbsenceCheck {
 if(!v||typeof v!=='object')throw Error('Invalid absence check');
 const x=v as Record<string,unknown>;
 if((x.state==='stale'||x.state==='unavailable'||x.state==='older')&&Object.keys(x).length===1)return {state:x.state};
 if(x.state==='ready'&&Object.keys(x).length===3&&(x.requestId===null||typeof x.requestId==='string'&&/^[a-f0-9-]{36}$/i.test(x.requestId))&&typeof x.validForMs==='number'&&x.validForMs>0&&x.validForMs<=45000)return {state:'ready',requestId:x.requestId,validForMs:x.validForMs};
 throw Error('Invalid absence check');
}
export const absenceRequestHref=(id:string)=>`/app/exchange?tab=pending&requestId=${encodeURIComponent(id)}#request-${encodeURIComponent(id)}`;
