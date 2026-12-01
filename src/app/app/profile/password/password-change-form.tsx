'use client';

import {useEffect,useRef,useState,useSyncExternalStore,type FormEvent,type ReactNode} from 'react';
import Link from 'next/link';
import {WarningCircleIcon} from '@phosphor-icons/react/dist/ssr/WarningCircle';
import {CorpBody,CorpButtonLink,CorpCard,CorpField,CorpNav,CorpPage,CorpTitle} from '@/components/corp/corp';
import {BButton,BButtonLink,BHero,BScreen} from '@/components/owner-b/b-kit';
import {PasswordInput} from '@/components/auth-premium/password-input';
import {PASSWORD_CHANGE_API,PASSWORD_CHANGE_INTENT,PASSWORD_UPDATED_SIGN_IN,type PasswordChangeResult} from '@/lib/auth/password-change';
import {isPasswordRejection,normalizePassword,passwordRejectionMessage} from '@/lib/auth/password-requirements';
import {passwordChangeCopy} from './copy';

const currentId='current-password';
const nextId='new-password';
const confirmId='confirm-password';
const resultId='password-change-result';
/** Profile's Security row for this page; Back and Cancel return to it, so focus lands where the person left. */
export const PASSWORD_PROFILE_RETURN='/app/profile#profile-password';
const subscribe=()=>()=>{};
const hydrated=()=>true;
const server=()=>false;

/** The server's answers, plus two the page works out itself when no answer arrived (a network error, a 5xx or a reply
 * that isn't JSON): the session still works, so the password didn't change ('unreachable'), or that couldn't be checked
 * either ('unreachable_unknown'). Either way the form keeps what was typed. */
type FormResult=PasswordChangeResult|{state:'unreachable'|'unreachable_unknown'};
type FieldState='wrong_password'|'same_password'|'mismatch'|'invalid'|'limited';
const fieldStates:ReadonlySet<string>=new Set<FieldState>(['wrong_password','same_password','mismatch','invalid','limited']);

/** After a reply that says nothing, ask whether this session still exists. A changed password ends every session, this
 * one included, so a session that still works means nothing changed. The probe is the change endpoint with an empty
 * body: it checks the session first and refuses the body (400) before any password work, so nothing is changed or
 * counted. true: still signed in. false: signed out. null: couldn't tell. */
export async function sessionStillValid(actorId:string):Promise<boolean|null>{
 try{
  const response=await fetch(PASSWORD_CHANGE_API,{
   method:'POST',cache:'no-store',credentials:'same-origin',
   headers:{'content-type':'application/json',[PASSWORD_CHANGE_INTENT]:'1','x-nevora-actor':actorId},
   body:'{}',
  });
  return response.status===401?false:response.status===400?true:null;
 }catch{
  return null;
 }
}

/** An error under its field (or over the buttons), in the error colour with the stop glyph. */
function FieldError({children}:{children:ReactNode}){
 return <span id={resultId} className="c-error password-change__error"><WarningCircleIcon size={16} weight="bold" aria-hidden="true"/><span>{children}</span></span>;
}

export function PasswordChangeForm({actorId,lang,passkeys=true}:{actorId:string;lang:'en'|'es';
 /** Whether passkeys are switched on here; the line about adding them again shows only then. */ passkeys?:boolean}){
 const t=passwordChangeCopy[lang];
 const [result,setResult]=useState<FormResult|null>(null);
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
 const title=done?t.changed:t.title;
 const back=done||needsSignIn?undefined:{href:PASSWORD_PROFILE_RETURN,label:t.profile};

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
   let response:Response|null=null;
   let value:{state?:unknown;reason?:unknown}|null=null;
   try{
    response=await fetch(PASSWORD_CHANGE_API,{
     method:'POST',cache:'no-store',credentials:'same-origin',
     headers:{'content-type':'application/json',[PASSWORD_CHANGE_INTENT]:'1','x-nevora-actor':actorId},
     body:JSON.stringify({currentPassword,newPassword,confirmation}),
    });
    value=await response.json().catch(()=>null);
   }catch{
    response=null;
   }
   if(response?.ok&&value?.state==='changed'){
    actual.reset();
    setResult({state:'changed'});
   }else if(response?.status===401){
    actual.reset();
    setResult({state:'session_ended'});
   }else if(response&&response.status<500&&value?.state==='policy'&&isPasswordRejection(value.reason)){
    setResult({state:'policy',reason:value.reason});
   }else if(response&&response.status<500&&typeof value?.state==='string'&&fieldStates.has(value.state)){
    if(value.state==='wrong_password'){
     const field=actual.elements.namedItem('currentPassword');
     if(field instanceof HTMLInputElement)field.value='';
    }
    setResult({state:value.state as FieldState});
   }else{
    // No usable answer. Keep what was typed, unless the session is gone: that is the one sign the change may have saved.
    const alive=await sessionStillValid(actorId);
    if(alive===false){
     actual.reset();
     setResult({state:'unavailable'});
    }else setResult({state:alive?'unreachable':'unreachable_unknown'});
   }
  }finally{
   submitting.current=false;
   setBusy(false);
  }
 }

 const described=(id:string,help?:string)=>[help,focusField===id?resultId:null].filter(Boolean).join(' ')||undefined;
 const fieldError=(id:string)=>focusField===id&&error?<FieldError>{error}</FieldError>:null;
 return <CorpPage className="em-account c-page--narrow password-change" labelledBy="password-change-title" lang={lang}>
  <CorpNav phoneOnly back={back} title={title} titleId="password-change-title"/>
  <CorpTitle wide title={title}/>
  {/* Direction B (Dec 1, 2026): the sub-page frame Calendar has: the band with the way back to Profile and the title, the
    * shell's search, bell and avatar over it, and the form's card lifted under it (b-keep). */}
  <BScreen back><BHero back={back} title={title} titleId="b-password-title"/></BScreen>
  <div className="b-keep eb-keep password-change__keep">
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
      {/* Disabled only until the page is interactive (a press before then would post the page). While a change is
        * sending, the fields are read-only and the button aria-disabled, so focus stays where it was. */}
      <fieldset className="q-fieldset password-change__form" disabled={!ready}>
       <CorpField label={t.current} htmlFor={currentId}>
        <PasswordInput id={currentId} name="currentPassword" autoComplete="current-password" showLabel={t.showCurrent}
         required quiet readOnly={busy} aria-invalid={focusField===currentId} aria-describedby={described(currentId)}/>
        {fieldError(currentId)}
        <Link className="password-change__forgot" href="/forgot-access">{t.forgot}</Link>
       </CorpField>
       <CorpField label={t.next} htmlFor={nextId} help={<span id="password-change-length">{t.length}</span>}>
        <PasswordInput id={nextId} name="newPassword" autoComplete="new-password" showLabel={t.showNew}
         required quiet readOnly={busy} aria-invalid={focusField===nextId} aria-describedby={described(nextId,'password-change-length')}/>
        {fieldError(nextId)}
       </CorpField>
       <CorpField label={t.confirm} htmlFor={confirmId}>
        <PasswordInput id={confirmId} name="confirmation" autoComplete="new-password" showLabel={t.showConfirmation}
         required quiet readOnly={busy} aria-invalid={focusField===confirmId} aria-describedby={described(confirmId)}/>
        {fieldError(confirmId)}
       </CorpField>
       <p className="c-field__help">{passkeys?t.effect:t.effectNoPasskeys}</p>
       {error&&!focusField?<p className="password-change__general" ref={feedback} tabIndex={-1}><FieldError>{error}</FieldError></p>:null}
       <div className="password-change__actions">
        <BButton type="submit" kind="teal" full keepFocus busy={busy} busyLabel={t.saving}>{t.save}</BButton>
        <BButtonLink href={PASSWORD_PROFILE_RETURN} kind="quiet" full>{t.cancel}</BButtonLink>
       </div>
      </fieldset>
     </form>}
    </CorpBody>
   </CorpCard>
  </div>
 </CorpPage>;
}
