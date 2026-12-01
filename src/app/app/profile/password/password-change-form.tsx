'use client';

import {useEffect,useRef,useState,useSyncExternalStore,type FormEvent} from 'react';
import Link from 'next/link';
import {CorpBody,CorpButton,CorpButtonLink,CorpCard,CorpField,CorpPage,CorpTitle} from '@/components/corp/corp';
import {PasswordInput} from '@/components/auth-premium/password-input';
import {PASSWORD_CHANGE_API,PASSWORD_CHANGE_INTENT,PASSWORD_UPDATED_SIGN_IN,type PasswordChangeResult} from '@/lib/auth/password-change';
import {isPasswordRejection,normalizePassword,passwordRejectionMessage} from '@/lib/auth/password-requirements';
import {passwordChangeCopy} from './copy';

const currentId='current-password';
const nextId='new-password';
const confirmId='confirm-password';
const subscribe=()=>()=>{};
const hydrated=()=>true;
const server=()=>false;

export function PasswordChangeForm({actorId,lang}:{actorId:string;lang:'en'|'es'}){
 const t=passwordChangeCopy[lang];
 const [result,setResult]=useState<PasswordChangeResult|null>(null);
 const [busy,setBusy]=useState(false);
 const ready=useSyncExternalStore(subscribe,hydrated,server);
 const submitting=useRef(false);
 const form=useRef<HTMLFormElement>(null);
 const feedback=useRef<HTMLParagraphElement>(null);
 const announcement=useRef<HTMLParagraphElement>(null);
 const state=result?.state;
 const done=state==='changed';
 const needsSignIn=state==='session_ended'||state==='unavailable';
 const focusField=state==='wrong_password'?currentId:state==='mismatch'?confirmId:state==='policy'||state==='same_password'?nextId:null;
 const error=result?.state==='policy'?passwordRejectionMessage(lang,result.reason):
   result&&result.state!=='changed'?t[result.state]:null;

 useEffect(()=>{
  function clear(){form.current?.reset();}
  window.addEventListener('pagehide',clear);
  return ()=>window.removeEventListener('pagehide',clear);
 },[]);
 useEffect(()=>{
  const live=announcement.current;
  const target=result?(focusField?document.getElementById(focusField):feedback.current):null;
  if(target&&document.activeElement!==target){
   target.focus();
   if(document.activeElement===target){
    if(live)live.textContent='';
    return;
   }
  }
  // Moving focus reads the field's description. Use the live region when focus
  // stays put, such as submitting mismatched passwords from the confirmation field.
  if(live)live.textContent=error??'';
 },[error,focusField,result]);

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(submitting.current)return;
  const actual=event.currentTarget;
  const fields=new FormData(actual);
  const currentPassword=String(fields.get('currentPassword')??'');
  const newPassword=String(fields.get('newPassword')??'');
  const confirmation=String(fields.get('confirmation')??'');
  if(normalizePassword(newPassword)!==normalizePassword(confirmation)){setResult({state:'mismatch'});return;}
  submitting.current=true;
  setBusy(true);
  setResult(null);
  try{
   const response=await fetch(PASSWORD_CHANGE_API,{
    method:'POST',cache:'no-store',credentials:'same-origin',
    headers:{'content-type':'application/json',[PASSWORD_CHANGE_INTENT]:'1','x-nevora-actor':actorId},
    body:JSON.stringify({currentPassword,newPassword,confirmation}),
   });
   const value=await response.json();
   if(response.ok&&value?.state==='changed'){
    actual.reset();
    setResult({state:'changed'});
   }else if(response.status===401){
    actual.reset();
    setResult({state:'session_ended'});
   }else if(value?.state==='policy'&&isPasswordRejection(value.reason)){
    setResult({state:'policy',reason:value.reason});
   }else if(value?.state==='wrong_password'||value?.state==='same_password'||value?.state==='mismatch'||
      value?.state==='invalid'||value?.state==='limited'){
    if(value.state==='wrong_password'){
     const field=actual.elements.namedItem('currentPassword');
     if(field instanceof HTMLInputElement)field.value='';
    }
    setResult({state:value.state});
   }else{
    actual.reset();
    setResult({state:'unavailable'});
   }
  }catch{
   actual.reset();
   setResult({state:'unavailable'});
  }finally{
   submitting.current=false;
   setBusy(false);
  }
 }

 const described=(id:string,help?:string)=>[help,focusField===id?'password-change-result':null].filter(Boolean).join(' ')||undefined;
 return <CorpPage className="c-page--narrow password-change" labelledBy="password-change-title" lang={lang}>
  <CorpTitle id="password-change-title" title={done?t.changed:t.title} focusTarget/>
  <CorpCard>
   <CorpBody>
    <p id="password-change-announcement" ref={announcement} className="q-sr" role="alert" aria-atomic="true"/>
    {done||needsSignIn?<div className="password-change__form">
     <p ref={feedback} tabIndex={-1}>{done?t.signInAgain:error}</p>
     <CorpButtonLink href={done?PASSWORD_UPDATED_SIGN_IN:'/login'} kind="primary" native>{t.signIn}</CorpButtonLink>
    </div>:<form ref={form} method="post" className="password-change__form" onSubmit={submit} aria-busy={busy}
     onInput={event=>{
      if(state==='mismatch'&&(event.target instanceof HTMLInputElement)&&
         (event.target.name==='newPassword'||event.target.name==='confirmation'))setResult(null);
     }}>
     <input type="hidden" name="username" autoComplete="username" value={actorId}/>
     <fieldset className="q-fieldset password-change__form" disabled={!ready||busy}>
      <CorpField label={t.current} htmlFor={currentId}>
       <PasswordInput id={currentId} name="currentPassword" autoComplete="current-password" showLabel={t.showCurrent}
        required quiet aria-invalid={focusField===currentId} aria-describedby={described(currentId)}/>
       <Link className="q-link password-change__help" href="/forgot-access">{t.forgot}</Link>
      </CorpField>
      <CorpField label={t.next} htmlFor={nextId} help={<span id="password-change-length">{t.length}</span>}>
       <PasswordInput id={nextId} name="newPassword" autoComplete="new-password" showLabel={t.showNew}
        required quiet aria-invalid={focusField===nextId} aria-describedby={described(nextId,'password-change-length')}/>
      </CorpField>
      <CorpField label={t.confirm} htmlFor={confirmId}>
       <PasswordInput id={confirmId} name="confirmation" autoComplete="new-password" showLabel={t.showConfirmation}
        required quiet aria-invalid={focusField===confirmId} aria-describedby={described(confirmId)}/>
       {state==='mismatch'&&<span id="password-change-result" className="c-error">{t.mismatch}</span>}
      </CorpField>
      <p className="c-field__help">{t.effect}</p>
      {error&&state!=='mismatch'&&<p id="password-change-result" className="c-error" ref={feedback} tabIndex={-1}>{error}</p>}
      <div className="password-change__actions">
       <CorpButton type="submit" kind="primary" aria-busy={busy||undefined}>{busy?t.saving:t.save}</CorpButton>
       <CorpButtonLink href="/app/profile" kind="neutral">{t.cancel}</CorpButtonLink>
      </div>
     </fieldset>
    </form>}
   </CorpBody>
  </CorpCard>
 </CorpPage>;
}
