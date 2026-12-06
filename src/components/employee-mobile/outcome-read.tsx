'use client';
import {useState,useRef} from 'react';
import {BButton} from '../owner-b/b-kit';
import {markEmployeeOutcomeRead} from '@/app/app/employee-attention/actions';
import type {OutcomeKind,OutcomeReadReceipt} from '@/lib/employee-attention/outcome';
import {useMobileLang} from './mobile-lang';
import {timeoffCopy} from './copy/timeoff';

export function OutcomeRead({kind,requestId,receipt,allowed,refresh}:{kind:OutcomeKind;requestId:string;receipt:OutcomeReadReceipt;allowed:()=>boolean;refresh:()=>void}){
 const t=timeoffCopy[useMobileLang()];
 const [status,setStatus]=useState<'idle'|'saving'|'saved'|'failed'>('idle'),pending=useRef(false);
 if(receipt.state==='unavailable')return <div className="b-keep"><p className="c-note" role="status">{t.readStatusUnavailable}</p>
  <BButton kind="quiet" onClick={refresh}>{t.retryRead}</BButton></div>;
 if(receipt.state==='read'||status==='saved')return <p className="c-note b-keep" role="status">{t.markedRead}</p>;
 async function record(){
  if(pending.current||!allowed()||receipt.state!=='unread')return;
  pending.current=true;setStatus('saving');
  try{
   if(!await markEmployeeOutcomeRead(kind,requestId,receipt))throw Error('Receipt unavailable');
   if(allowed()){setStatus('saved');window.dispatchEvent(new Event('nevora:notifications-changed'));refresh();}
  }catch{if(allowed())setStatus('failed');}finally{pending.current=false;}
 }
 return <div className="b-keep"><BButton kind="quiet" busy={status==='saving'} busyIndicator="dots" onClick={()=>void record()}>{t.markRead}</BButton>
  {status==='failed'?<p className="c-note" role="alert">{t.couldntMarkRead}</p>:null}</div>;
}
