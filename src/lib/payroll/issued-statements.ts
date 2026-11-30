import {createHash,randomUUID} from 'node:crypto';
import {PDFDocument,PDFDict,PDFArray,PDFStream,PDFName} from 'pdf-lib';
import {Temporal} from '@js-temporal/polyfill';
import type {SessionMutationProof} from '../shift-changes/types';
import type {SqlExecutor} from '../notifications/types';
import {neonNotificationExecutor} from '../data/notification-transactions';
import {authority,enabled,locks,snapshotRead,statement as q,workspaceSql as ws} from './store';
import {PayrollError,uuid} from './model';
import {stableExportJson} from '../payroll-export/json';
const MAX_PDF=2*1024*1024;
const digest=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex');
const invalid=()=>new PayrollError('INVALID_ISSUED_PDF',400);
/** Retain exact original bytes. Reject encryption, actions, embedded files and
 * interactive content; original documents are always downloaded as attachments. */
export async function validateIssuedPdf(base64:unknown):Promise<Buffer>{
 if(typeof base64!=='string'||base64.length>Math.ceil(MAX_PDF/3)*4||!base64.length)throw invalid();
 const bytes=Buffer.from(base64,'base64');
 if(bytes.length>MAX_PDF||bytes.toString('base64')!==base64||bytes.subarray(0,5).toString()!=='%PDF-')throw invalid();
 // Only classic, uncompressed object structures are supported. This rejects
 // object/xref streams before pdf-lib can inflate their parser input. Page
 // content/image streams remain opaque: we never decompress or render them.
 const structural=bytes.toString('latin1').replace(/#([a-f0-9]{2})/gi,(_,hex:string)=>String.fromCharCode(parseInt(hex,16)));
 if(/\/(?:ObjStm|XRef)\b/.test(structural)||(structural.match(/\bendobj\b/g)?.length??0)>2000)throw invalid();
 try{
  const pdf=await PDFDocument.load(bytes,{updateMetadata:false});
  if(pdf.getPageCount()<1||pdf.getPageCount()>20)throw invalid();
  const forbidden=new Set(['JS','JavaScript','OpenAction','AA','Launch','EmbeddedFile','EmbeddedFiles','Filespec','XFA','RichMedia','AcroForm','URI','SubmitForm','ResetForm','ImportData','GoToR','GoToE','Rendition','Movie','Sound','SetOCGState','Trans','Thread','Hide']);
  const seen=new Set<unknown>();
  const inspect=(object:unknown)=>{
   if(seen.has(object))return;seen.add(object);
   if(object instanceof PDFName&&forbidden.has(object.decodeText()))throw invalid();
   if(object instanceof PDFStream)inspect(object.dict);
   if(object instanceof PDFDict)for(const [key,value] of object.entries()){
    if(forbidden.has(key.decodeText()))throw invalid();inspect(value);
   }
   if(object instanceof PDFArray)for(const value of object.asArray())inspect(value);
  };
  for(const [,object] of pdf.context.enumerateIndirectObjects())inspect(object);
  return bytes;
 }catch{throw invalid();}
}
export type IssuedStatement={id:string;employeeId:string;issuer:string;reference:string;startDate:string;endDate:string;payday:string;createdAt:string;sha256:string;downloadUrl:string};
type Row={id:string;employee_id:string;issuer:string;reference:string;start_date:string;end_date:string;payday:string;created_at:string;sha256:string;command_hash?:string;content?:Buffer};
const columns='id::text,employee_id,issuer,reference,start_date::text,end_date::text,payday::text,created_at::text,sha256';
const project=(row:Row):IssuedStatement=>({id:row.id,employeeId:row.employee_id,issuer:row.issuer,reference:row.reference,startDate:row.start_date,endDate:row.end_date,payday:row.payday,createdAt:row.created_at,sha256:row.sha256,downloadUrl:`/api/payroll/issued-statements/${row.id}`});
const text=(v:unknown,max=160):v is string=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
export async function uploadIssuedStatement(proof:SessionMutationProof,input:unknown,ex:SqlExecutor=neonNotificationExecutor()):Promise<{statement:IssuedStatement}>{
 enabled();
 if(proof.employee.role!=='OWNER')throw new PayrollError('ACCESS_DENIED',403);
 if(!input||typeof input!=='object'||Array.isArray(input))throw new PayrollError('INVALID_INPUT',400);
 const raw=input as Record<string,unknown>;
 const c={...raw,issuer:raw.issuer??'',reference:raw.reference??''} as Record<string,unknown>;
 if(Object.keys(c).some(k=>!['operationId','employeeId','issuer','reference','startDate','endDate','payday','pdf'].includes(k))||!uuid(c.operationId)||!text(c.employeeId)||(c.issuer!==''&&!text(c.issuer))||(c.reference!==''&&!text(c.reference)))throw new PayrollError('INVALID_INPUT',400);
 try{
  for(const key of ['startDate','endDate','payday'])if(typeof c[key]!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(c[key] as string)||Temporal.PlainDate.from(c[key] as string).toString()!==c[key])throw Error();
  const days=Temporal.PlainDate.from(c.startDate as string).until(Temporal.PlainDate.from(c.endDate as string)).days;
  if(days<0||days>366)throw Error();
 }catch{throw new PayrollError('INVALID_INPUT',400);}
 const bytes=await validateIssuedPdf(c.pdf),sha=digest(bytes),hash=digest(stableExportJson({...c,pdf:sha})),id=randomUUID();
 const prefix=[...locks(),...authority(proof,'OWNER'),q(`SELECT (CASE WHEN EXISTS(SELECT 1 FROM employees e JOIN locations l ON l.id=e.primary_location_id WHERE e.id=$1 AND l.workspace_id=${ws}) THEN '1' ELSE 'payroll_authorization' END)::integer`,c.employeeId)];
 const result=await ex.transaction([...prefix,
  // Also adopt commands written by the previous application during rollout.
  q(`INSERT INTO issued_statement_upload_receipts(workspace_id,actor_employee_id,operation_id,command_hash,statement_id) SELECT workspace_id,actor_employee_id,operation_id,command_hash,id FROM issued_pay_statements WHERE workspace_id=${ws} AND actor_employee_id=$1 AND operation_id=$2::uuid ON CONFLICT(workspace_id,actor_employee_id,operation_id) DO NOTHING`,proof.employee.id,c.operationId),
  q(`INSERT INTO issued_pay_statements(workspace_id,id,employee_id,actor_employee_id,operation_id,command_hash,issuer,reference,start_date,end_date,payday,sha256,content)
   SELECT ${ws},$1::uuid,$2,$3,$4::uuid,$5,$6,$7,$8::date,$9::date,$10::date,$11,$12
   WHERE NOT EXISTS(SELECT 1 FROM issued_statement_upload_receipts WHERE workspace_id=${ws} AND actor_employee_id=$3 AND operation_id=$4::uuid)
    AND NOT EXISTS(SELECT 1 FROM issued_pay_statements WHERE workspace_id=${ws} AND employee_id=$2 AND sha256=$11)`,id,c.employeeId,proof.employee.id,c.operationId,hash,c.issuer,c.reference,c.startDate,c.endDate,c.payday,sha,bytes),
  q(`INSERT INTO issued_statement_upload_receipts(workspace_id,actor_employee_id,operation_id,command_hash,statement_id)
   SELECT ${ws},$1,$2::uuid,$3,s.id FROM issued_pay_statements s
   WHERE workspace_id=${ws} AND employee_id=$4 AND sha256=$5 AND issuer=$6 AND reference=$7 AND start_date=$8::date AND end_date=$9::date AND payday=$10::date
   ORDER BY s.created_at,s.id LIMIT 1 ON CONFLICT(workspace_id,actor_employee_id,operation_id) DO NOTHING`,proof.employee.id,c.operationId,hash,c.employeeId,sha,c.issuer,c.reference,c.startDate,c.endDate,c.payday),
  q(`SELECT ${columns},r.command_hash FROM issued_pay_statements s JOIN issued_statement_upload_receipts r ON r.workspace_id=s.workspace_id AND r.statement_id=s.id WHERE r.workspace_id=${ws} AND r.actor_employee_id=$1 AND r.operation_id=$2::uuid`,proof.employee.id,c.operationId),...authority(proof,'OWNER')]);
 const row=(result[prefix.length+3] as Row[])[0];
 if(!row||row.command_hash!==hash)throw new PayrollError('PAYROLL_CONFLICT',409);
 return {statement:project(row)};
}
export function issuedCursor(value:string|null):{createdAt:string;id:string}|null{
 if(value===null)return null;
 try{
  if(value.length>512)throw Error();
  const parsed=JSON.parse(Buffer.from(value,'base64url').toString());
  if(!parsed||!uuid(parsed.id)||typeof parsed.createdAt!=='string'||parsed.createdAt.length>64||!Number.isFinite(Date.parse(parsed.createdAt)))throw Error();
  return {createdAt:parsed.createdAt,id:parsed.id};
 }catch{throw new PayrollError('INVALID_INPUT',400);}
}
export async function listIssuedStatements(proof:SessionMutationProof,ex:SqlExecutor=neonNotificationExecutor(),company=false,before:{createdAt:string;id:string}|null=null):Promise<{statements:IssuedStatement[];nextCursor:string|null}>{
 const rows=await snapshotRead<Row>(proof,company?'OWNER':'SELF',q(`SELECT ${columns} FROM issued_pay_statements WHERE workspace_id=${ws} AND (employee_id=$1 OR $2::boolean) AND ($3::timestamptz IS NULL OR (created_at,id)<($3::timestamptz,$4::uuid)) ORDER BY created_at DESC,id DESC LIMIT 101`,proof.employee.id,company,before?.createdAt??null,before?.id??null),ex);
 const page=rows.slice(0,100),last=page.at(-1);
 return {statements:page.map(project),nextCursor:rows.length>100&&last?Buffer.from(JSON.stringify({createdAt:last.created_at,id:last.id})).toString('base64url'):null};
}
export async function issuedStatementDocument(proof:SessionMutationProof,id:string,ex:SqlExecutor=neonNotificationExecutor()){
 if(!uuid(id))throw new PayrollError('DOCUMENT_UNAVAILABLE',404);
 const rows=await snapshotRead<Row>(proof,proof.employee.role==='OWNER'?'OWNER':'SELF',q(`SELECT ${columns},content FROM issued_pay_statements WHERE workspace_id=${ws} AND id=$1::uuid AND (employee_id=$2 OR EXISTS(SELECT 1 FROM employees e WHERE e.id=$2 AND e.active AND e.role='OWNER'))`,id,proof.employee.id),ex);
 const row=rows[0];if(!row)throw new PayrollError('DOCUMENT_UNAVAILABLE',404);
 const bytes=Buffer.from(row.content!);if(digest(bytes)!==row.sha256)throw new PayrollError('DOCUMENT_UNAVAILABLE',503);
 return {...project(row),bytes,filename:`issued-statement-${row.payday}-${row.id}.pdf`};
}
