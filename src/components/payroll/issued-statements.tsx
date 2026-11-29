'use client';
import {useRef,useState,type FormEvent} from 'react';
import {usePortalLang} from '@/lib/i18n/portal-lang';
import type {IssuedStatement} from '@/lib/payroll/issued-statements';
import {usePayrollResource} from './use-payroll';
import {CorpBody,CorpButton,CorpCard,CorpRows,CorpRow,CorpPage,CorpTitle} from '@/components/corp/corp';
const copy={en:{title:'Issued pay statements',line:'Original provider PDFs uploaded by your Owner. NEVORA stores the file unchanged; it does not calculate or confirm payment.',upload:'Share issued statement',person:'Employee',issuer:'Issued by',reference:'Provider reference',start:'Period starts',end:'Period ends',payday:'Pay date',file:'Original PDF',help:'Up to 2 MB and 20 pages. Password-protected PDFs, links, forms and attachments are not accepted.',confirm:'I checked the employee, dates and original document. Sharing makes this file available to this employee.',saved:'Statement shared.',failed:'The statement was not confirmed. Check the file and details, then try again.',loading:'Loading issued statements…',empty:'No issued statements yet.',retry:'Try again',download:'Download original PDF',invalid:'Choose a PDF up to 2 MB.',recent:'Most recent 100 issued statements.'},es:{title:'Comprobantes emitidos',line:'PDF originales del proveedor, subidos por tu dueño. NEVORA guarda el archivo sin cambios; no calcula ni confirma el pago.',upload:'Compartir comprobante emitido',person:'Empleado',issuer:'Emitido por',reference:'Referencia del proveedor',start:'Inicio del período',end:'Fin del período',payday:'Fecha de pago',file:'PDF original',help:'Hasta 2 MB y 20 páginas. No se aceptan PDF con contraseña, enlaces, formularios ni archivos adjuntos.',confirm:'Verifiqué el empleado, las fechas y el documento original. Al compartirlo, este empleado podrá descargarlo.',saved:'Comprobante compartido.',failed:'No pudimos confirmar el comprobante. Revisa el archivo y los datos e inténtalo de nuevo.',loading:'Cargando comprobantes emitidos…',empty:'Todavía no hay comprobantes emitidos.',retry:'Intentar de nuevo',download:'Descargar PDF original',invalid:'Elige un PDF de hasta 2 MB.',recent:'Los 100 comprobantes emitidos más recientes.'}};
function decode(value:unknown):{statements:IssuedStatement[]}{
 const rows=(value as {statements?:unknown})?.statements;
 if(!Array.isArray(rows)||rows.some(v=>!v||typeof v!=='object'||typeof v.id!=='string'||! /^[a-f0-9-]{36}$/.test(v.id)||['employeeId','issuer','reference','startDate','endDate','payday','createdAt','sha256'].some(key=>typeof v[key]!=='string')))throw Error('Invalid statements');
 return {statements:rows};
}
export function IssuedStatements({actorId,employees}:{actorId:string;employees?:{id:string;name:string}[]}){
 const lang=usePortalLang(),t=copy[lang];
 const resource=usePayrollResource(employees?'/api/payroll/issued-statements/company':'/api/payroll/issued-statements',decode);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const pending=useRef<{fingerprint:string;operationId:string}|null>(null);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;
  const form=event.currentTarget,values=new FormData(form),file=values.get('pdf');
  if(!(file instanceof File)||file.size<1||file.size>2*1024*1024){setMessage(t.invalid);return;}
  setBusy(true);setMessage('');
  try{
   const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
   const fields=Object.fromEntries(['employeeId','issuer','reference','startDate','endDate','payday'].map(key=>[key,String(values.get(key)??'').trim()]));
   const body={...fields,pdf:btoa(binary)},fingerprint=JSON.stringify(body);
   if(pending.current?.fingerprint!==fingerprint)pending.current={fingerprint,operationId:crypto.randomUUID()};
   const response=await fetch('/api/payroll/issued-statements',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'content-type':'application/json','x-nevora-payroll':'1','x-nevora-actor':actorId},body:JSON.stringify({...body,operationId:pending.current.operationId})});
   if(!response.ok)throw Error();
   const result=await response.json();if(!result.statement?.id)throw Error();
   pending.current=null;form.reset();setMessage(t.saved);await resource.reload();
  }catch{setMessage(t.failed);}finally{setBusy(false);}
 }
 return <CorpPage className="c-payroll c-pay c-page--narrow">
  {employees?<CorpTitle id="issued-statements-title" title={t.title}/>:null}
  <CorpCard label={employees?undefined:t.title} ariaLabel={t.title}><CorpBody><p>{t.line}</p></CorpBody>
   {employees?<CorpBody><form onSubmit={submit} className="c-form"><fieldset disabled={busy} className="c-pay__fieldset">
    <label className="c-field"><span className="c-field__label">{t.person}</span><select name="employeeId" className="c-in" required defaultValue=""><option value="" disabled>{t.person}</option>{employees.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
    {(['issuer','reference','startDate','endDate','payday'] as const).map(key=><label className="c-field" key={key}><span className="c-field__label">{key==='startDate'?t.start:key==='endDate'?t.end:t[key]}</span><input name={key} className="c-in" type={['startDate','endDate','payday'].includes(key)?'date':'text'} required maxLength={160}/></label>)}
    <label className="c-field"><span className="c-field__label">{t.file}</span><input name="pdf" className="c-in" type="file" accept="application/pdf,.pdf" required aria-describedby="issued-pdf-help"/></label>
    <p id="issued-pdf-help" className="c-note">{t.help}</p>
    <label className="c-pay__check"><input type="checkbox" required/><span>{t.confirm}</span></label>
    <CorpButton type="submit" full disabled={busy}>{t.upload}</CorpButton>
   </fieldset></form>{message?<p role="status">{message}</p>:null}</CorpBody>:null}
   {resource.loading?<CorpBody><p role="status">{t.loading}</p></CorpBody>:resource.error?<CorpBody><p role="alert">{resource.error}</p><CorpButton kind="secondary" onClick={()=>void resource.reload({retry:true})}>{t.retry}</CorpButton></CorpBody>:resource.data?.statements.length?<>
    <CorpRows label={t.title}>{resource.data.statements.map(row=><li key={row.id}><CorpRow title={`${row.issuer} · ${row.payday}`} detail={`${employees?.find(e=>e.id===row.employeeId)?.name??''} ${row.startDate} – ${row.endDate} · ${row.reference}`} trail={<a className="c-link c-pay__tap" href={`/api/payroll/issued-statements/${row.id}`} download>{t.download}</a>}/></li>)}</CorpRows><CorpBody><p className="c-note">{t.recent}</p></CorpBody></>:<CorpBody><p>{t.empty}</p></CorpBody>}
  </CorpCard>
 </CorpPage>;
}
