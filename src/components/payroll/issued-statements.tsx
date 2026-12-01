'use client';
import './payroll-corp.css';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {usePortalLang} from '@/lib/i18n/portal-lang';
import type {IssuedStatement} from '@/lib/payroll/issued-statements';
import {usePayrollResource} from './use-payroll';
import {trackIssuedStatementFocus} from './issued-statement-focus';
import {CorpBody,CorpButton,CorpCard,CorpRows,CorpRow,CorpPage,CorpTitle,CorpButtonLink} from '@/components/corp/corp';
const copy = {
  en: {
    directoryFailure: 'The employee list could not be loaded.',
    confirmHelp: 'Confirm the recipient and original document before sharing.',
    noPeople: 'Add an employee in Team before sharing a statement.',
    openTeam: 'Open Team',
    details: 'Issuer and reference (optional)',
    period: 'Choose an end date on or after the start, no more than 366 days later.',
    unsupportedPdf: 'This PDF format is not supported. Ask the person who issued it for a static PDF saved as PDF 1.4, without passwords, links, forms or attachments (up to 2 MB and 20 pages). Your entries are still here.',
    invalidDetails: 'Check the employee and dates, and any optional document details. The period cannot exceed 366 days.',
    accessChanged: 'Your access changed. Reload the page before sharing.',
    title: 'Issued pay statements',
    employeeLine: 'Download the original PDF for each pay period.',
    line: 'Employees can download their original PDF as soon as you share it.',
    upload: 'Share issued statement',
    pending: 'Sharing…',
    conflict: 'This PDF was already shared with different details. Check the existing statement before trying again.',
    person: 'Employee',
    issuer: 'Issued by (optional)',
    reference: 'Reference (optional)',
    start: 'Period starts',
    end: 'Period ends',
    payday: 'Pay date',
    file: 'Original PDF',
    help: 'Up to 2 MB and 20 pages. Use a PDF without passwords, links, forms or attachments.',
    confirm: 'I checked that this PDF and these dates belong to the selected employee.',
    saved: 'Statement shared.',
    failed: 'The statement was not confirmed. Check the file and details, then try again.',
    loading: 'Loading issued statements…',
    empty: 'No issued statements yet.',
    retry: 'Try again',
    download: 'Download original PDF',
    invalid: 'Choose a PDF up to 2 MB.',
    older: 'Older statements',
    latest: 'Latest statements',
  },
  es: {
    directoryFailure: 'No se pudo cargar la lista de empleados.',
    confirmHelp: 'Confirma el destinatario y el documento original antes de compartirlo.',
    noPeople: 'Añade un empleado en Equipo antes de compartir un comprobante.',
    openTeam: 'Abrir Equipo',
    details: 'Emisor y referencia (opcionales)',
    period: 'Elige una fecha de fin igual o posterior al inicio, con un máximo de 366 días.',
    unsupportedPdf: 'Este formato de PDF no es compatible. Pídele a quien lo emitió un PDF estático guardado como PDF 1.4, sin contraseña, enlaces, formularios ni archivos adjuntos (hasta 2 MB y 20 páginas). Tus datos siguen aquí.',
    invalidDetails: 'Revisa el empleado, las fechas y los datos opcionales del documento. El período no puede exceder 366 días.',
    accessChanged: 'Tu acceso cambió. Recarga la página antes de compartir.',
    title: 'Comprobantes emitidos',
    employeeLine: 'Descarga el PDF original de cada período de pago.',
    line: 'Cada empleado podrá descargar su PDF original en cuanto lo compartas.',
    upload: 'Compartir comprobante emitido',
    pending: 'Compartiendo…',
    conflict: 'Este PDF ya se compartió con datos diferentes. Revisa el comprobante existente antes de volver a intentar.',
    person: 'Empleado',
    issuer: 'Emitido por (opcional)',
    reference: 'Referencia (opcional)',
    start: 'Inicio del período',
    end: 'Fin del período',
    payday: 'Fecha de pago',
    file: 'PDF original',
    help: 'Hasta 2 MB y 20 páginas. Usa un PDF sin contraseña, enlaces, formularios ni archivos adjuntos.',
    confirm: 'Verifiqué que el PDF y las fechas correspondan al empleado seleccionado.',
    saved: 'Comprobante compartido.',
    failed: 'No pudimos confirmar el comprobante. Revisa el archivo y los datos e inténtalo de nuevo.',
    loading: 'Cargando comprobantes emitidos…',
    empty: 'Todavía no hay comprobantes emitidos.',
    retry: 'Intentar de nuevo',
    download: 'Descargar PDF original',
    invalid: 'Elige un PDF de hasta 2 MB.',
    older: 'Comprobantes anteriores',
    latest: 'Comprobantes más recientes',
  },
};
function decode(value:unknown):{statements:IssuedStatement[];nextCursor:string|null}{
 const rows=(value as {statements?:unknown})?.statements;
 if(!Array.isArray(rows)||rows.some(v=>!v||typeof v!=='object'||typeof v.id!=='string'||! /^[a-f0-9-]{36}$/.test(v.id)||['employeeId','issuer','reference','startDate','endDate','payday','createdAt','sha256'].some(key=>typeof v[key]!=='string')))throw Error('Invalid statements');
 const next=(value as {nextCursor?:unknown}).nextCursor;
 if(next!==null&&next!==undefined&&(typeof next!=='string'||next.length>512))throw Error('Invalid cursor');
 return {statements:rows,nextCursor:typeof next==='string'?next:null};
}
type StatementRecipient = {id:string;name:string;locationName:string|null};
const recipientLabel = (employee:StatementRecipient) => [employee.name,employee.locationName,`ID ${employee.id}`].filter(Boolean).join(' · ');

export function IssuedStatements({actorId,employees,pageTitle,directoryUnavailable=false}:{actorId:string;directoryUnavailable?:boolean;pageTitle?:string;employees?:StatementRecipient[]}){
 const lang=usePortalLang(),t=copy[lang];
 const [cursor,setCursor]=useState<string|null>(null);
 const endpoint=employees?'/api/payroll/issued-statements/company':'/api/payroll/issued-statements';
 const resource=usePayrollResource(endpoint+(cursor?`?before=${encodeURIComponent(cursor)}`:''),decode);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [employeeId,setEmployeeId]=useState('');
 const recipient=employees?.find(employee=>employee.id===employeeId);
 const pending=useRef<{fingerprint:string;operationId:string}|null>(null);
 const submissionFocus=useRef<ReturnType<typeof trackIssuedStatementFocus>|null>(null);
 useEffect(()=>{if(!busy){submissionFocus.current?.restore();submissionFocus.current=null;}},[busy]);
 useEffect(()=>()=>{submissionFocus.current?.cancel();submissionFocus.current=null;},[actorId]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;
  const form=event.currentTarget,values=new FormData(form),file=values.get('pdf');
  if(!recipient||values.get('employeeId')!==recipient.id||values.get('confirmed')!=='on'){setMessage(t.confirmHelp);return;}
  if(!(file instanceof File)||file.size<1||file.size>2*1024*1024){setMessage(t.invalid);return;}
  submissionFocus.current=trackIssuedStatementFocus(form);
  setBusy(true);setMessage('');
  try{
   const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
   const fields=Object.fromEntries(['employeeId','issuer','reference','startDate','endDate','payday'].map(key=>[key,String(values.get(key)??'').trim()]));
   const days=(Date.parse(fields.endDate)-Date.parse(fields.startDate))/86400000;
   if(!Number.isFinite(days)||days<0||days>366){setMessage(t.period);return;}
   const body={...fields,pdf:btoa(binary)},fingerprint=JSON.stringify(body);
   if(pending.current?.fingerprint!==fingerprint)pending.current={fingerprint,operationId:crypto.randomUUID()};
   const response=await fetch('/api/payroll/issued-statements',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'content-type':'application/json','x-nevora-payroll':'1','x-nevora-actor':actorId},body:JSON.stringify({...body,operationId:pending.current.operationId})});
   if(!response.ok){const refusal=await response.json().catch(()=>({}));setMessage(refusal.error==='INVALID_ISSUED_PDF'?t.unsupportedPdf:refusal.error==='INVALID_INPUT'?t.invalidDetails:refusal.error==='ACCESS_DENIED'?t.accessChanged:refusal.error==='PAYROLL_CONFLICT'?t.conflict:t.failed);return;}
   const result=await response.json();if(!result.statement?.id)throw Error();
   pending.current=null;form.reset();setEmployeeId('');setCursor(null);setMessage(t.saved);void resource.reload();
  }catch{setMessage(t.failed);}finally{setBusy(false);}
 }
 return <CorpPage className="c-payroll c-pay c-page--narrow">
  {employees||pageTitle?<CorpTitle id="issued-statements-title" title={pageTitle??t.title}/>:null}
  <CorpCard label={employees?undefined:t.title} ariaLabel={t.title}><CorpBody><p>{employees?t.line:t.employeeLine}</p></CorpBody>
   {employees?.length?<CorpBody><form onSubmit={submit} className="c-form"><fieldset disabled={busy} className="c-pay__fieldset">
    <label className="c-field"><span className="c-field__label">{t.person}</span><select name="employeeId" className="c-in" required value={employeeId} onChange={event=>{setEmployeeId(event.target.value);setMessage('');}}><option value="" disabled>{t.person}</option>{employees.map(employee=><option key={employee.id} value={employee.id}>{recipientLabel(employee)}</option>)}</select></label>
    {(['startDate','endDate','payday'] as const).map(key=><label className="c-field" key={key}><span className="c-field__label">{key==='startDate'?t.start:key==='endDate'?t.end:t.payday}</span><input name={key} className="c-in" type="date" required/></label>)}
    <label className="c-field"><span className="c-field__label">{t.file}</span><input name="pdf" className="c-in" type="file" accept="application/pdf,.pdf" required aria-describedby="issued-pdf-help"/></label>
    <p id="issued-pdf-help" className="c-note">{t.help}</p>
    <details className="c-pay__more">
     <summary>{t.details}</summary>
     {(['issuer','reference'] as const).map(key=><label className="c-field" key={key}><span className="c-field__label">{t[key]}</span><input name={key} className="c-in" type="text" maxLength={160}/></label>)}
    </details>
    {recipient?<p id="issued-confirm-recipient" className="c-note c-pay__confirm-recipient">{recipientLabel(recipient)}</p>:null}
    <label className="c-pay__check"><input key={recipient?.id} type="checkbox" required name="confirmed" disabled={!recipient} aria-describedby={recipient?'issued-confirm-recipient':undefined} onInvalid={()=>setMessage(t.confirmHelp)} onChange={()=>setMessage('')}/><span>{t.confirm}</span></label>
    <CorpButton type="submit" className="c-pay__share-issued" full disabled={busy} aria-busy={busy}>{busy?t.pending:t.upload}</CorpButton>
   </fieldset></form><p className={busy||!message?'c-sr':undefined} role="status" aria-live="polite" aria-atomic="true">{busy?t.pending:message}</p></CorpBody>:directoryUnavailable?<CorpBody><p role="alert">{t.directoryFailure}</p><CorpButtonLink href="/app/payroll/issued" native kind="secondary">{t.retry}</CorpButtonLink></CorpBody>:employees?<CorpBody><p>{t.noPeople}</p><CorpButtonLink href="/app/employees" kind="secondary">{t.openTeam}</CorpButtonLink></CorpBody>:null}
   {resource.loading?<CorpBody><p role="status">{t.loading}</p></CorpBody>:resource.error?<CorpBody><p role="alert">{resource.error}</p><CorpButton kind="secondary" onClick={()=>void resource.reload({retry:true})}>{t.retry}</CorpButton></CorpBody>:resource.data?.statements.length?<>
    <CorpRows label={t.title}>{resource.data.statements.map(row=><li key={row.id}><CorpRow title={[row.issuer,row.payday].filter(Boolean).join(' · ')} detail={[employees?.find(e=>e.id===row.employeeId)?.name,`${row.startDate} – ${row.endDate}`,row.reference].filter(Boolean).join(' · ')} trail={<a className="c-link c-pay__tap" href={`/api/payroll/issued-statements/${row.id}`} download>{t.download}</a>}/></li>)}</CorpRows></>:<CorpBody><p>{t.empty}</p></CorpBody>}
   {!resource.loading&&!resource.error?<CorpBody>{resource.data?.nextCursor?<CorpButton kind="secondary" onClick={()=>setCursor(resource.data!.nextCursor)}>{t.older}</CorpButton>:null}{cursor?<CorpButton kind="secondary" onClick={()=>setCursor(null)}>{t.latest}</CorpButton>:null}</CorpBody>:null}
  </CorpCard>
 </CorpPage>;
}
