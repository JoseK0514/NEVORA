import {mappedPayrollCsv,neutralPaidProfile,neutralProfile,recordedHoursProfile,parseExportProfile} from './model';
import {stableExportJson} from './json';
import {projectPaidPayrollExport} from './paid-time';
import type {ExportCommand,PayrollExportPayload} from './service';
/** Reconstruct CSV and both SHA-256 fingerprints in the browser before download,
 * binding the reply to the requested card/profile revisions. This validates a reply;
 * server-side authorization and durable receipt checks remain service responsibilities. */
export async function verifyExportReply(value:unknown,command:ExportCommand):Promise<PayrollExportPayload>{
 const v=value as {state?:unknown;export?:PayrollExportPayload};const e=v?.export;
 if(v?.state!=='generated'||!e||e.operationId!==command.operationId||e.profileId!==command.profileId||e.profileRevision!==command.profileRevision||e.model?.version!==1||e.model.timeBasis!=='RECORDED_ELAPSED_INCLUDING_BREAKS'||e.model.period.startDate!==command.startDate||e.model.period.endDate!==command.endDate||!Array.isArray(e.model.rows)||e.model.rows.length!==command.cards.length||new Set(e.model.rows.map(r=>r.employeeId)).size!==e.model.rows.length||e.model.rows.some(r=>{const c=command.cards.find(c=>c.employeeId===r.employeeId);return !c||r.revision!==c.revision||r.sourceHash!==c.sourceHash||r.finalizationOperationId!==c.finalizationOperationId||!/^\d+$/.test(r.recordedNanoseconds)||!/^\d+$/.test(r.breakNanoseconds);}))throw new Error('Unverified export receipt');
 if(command.paidTime===undefined?e.model.paidTime!==undefined:stableExportJson(projectPaidPayrollExport(e.model,command.paidTime))!==stableExportJson(e.model))throw new Error('Unverified paid-time receipt');
 const profile=parseExportProfile(e.profile);
 if(command.profileId===null){
  const allowed=command.paidTime?[neutralPaidProfile()]:[recordedHoursProfile(),neutralProfile()];
  const received=stableExportJson(profile);
  if(!allowed.some(expected=>stableExportJson(expected)===received))throw new Error('Unverified neutral export profile');
 }
 const historical=command.paidTime===undefined&&command.profileId!==null;
 if(mappedPayrollCsv(e.model,profile,historical?'HISTORICAL_RECEIPT':undefined)!==e.csv)throw new Error('Unverified export file');
 const sha=async(text:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,'0')).join('');
 if(await sha(e.csv)!==e.csvSha256||await sha(stableExportJson(e.model))!==e.canonicalSha256)throw new Error('Unverified export fingerprint');return e;
}
