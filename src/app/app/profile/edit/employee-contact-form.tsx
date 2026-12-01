'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {CorpBody,CorpButton,CorpButtonLink,CorpCard,CorpField,CorpPage,CorpTitle} from '@/components/corp/corp';
import {profileContactCopy} from '@/components/employee-mobile/profile-contact-copy';
import {DiscardGuard} from '@/components/kit/discard-dialog';
import {EMPLOYEE_CONTACT_API,EMPLOYEE_CONTACT_INTENT,parseEmployeeContact,type EmployeeContact,type EmployeeContactResult} from '@/lib/employee-contact';

export function EmployeeContactForm({initial,actorId,lang}:{
  initial:EmployeeContact; actorId:string; lang:'en'|'es';
}) {
  const t=profileContactCopy[lang],router=useRouter();
  const [contact,setContact]=useState(initial);
  const [saved,setSaved]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<Exclude<EmployeeContactResult['state'],'saved'>|null>(null);
  const submitting=useRef(false);
  const dirty=contact.phone!==initial.phone||contact.email!==initial.email;

  useEffect(()=>{
    if (saved) document.getElementById('employee-contact-done')?.focus();
  },[saved]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current||!dirty||saved||error==='conflict') return;
    const form=event.currentTarget;
    submitting.current=true;
    setBusy(true);
    setError(null);
    try {
      const response=await fetch(EMPLOYEE_CONTACT_API,{
        method:'POST',cache:'no-store',credentials:'same-origin',
        headers:{'content-type':'application/json',[EMPLOYEE_CONTACT_INTENT]:'1','x-nevora-actor':actorId},
        body:JSON.stringify(contact),
      });
      if (response.status===401) {
        router.replace('/login');
        return;
      }
      const result=await response.json() as EmployeeContactResult;
      if (response.ok&&result.state==='saved') {
        const current=parseEmployeeContact(result.contact);
        if (!current) {setError('unavailable');return;}
        setContact(current);
        setSaved(true);
        return;
      }
      const state=result.state;
      setError(state==='invalid_phone'||state==='invalid_email'||state==='conflict'?state:'unavailable');
      const invalidField=state==='invalid_phone'?'phone':state==='invalid_email'?'email':null;
      if (invalidField) requestAnimationFrame(()=>{
        const input=form.elements.namedItem(invalidField);
        if (input instanceof HTMLInputElement) input.focus();
      });
    } catch {
      setError('unavailable');
    } finally {
      submitting.current=false;
      setBusy(false);
    }
  }

  return <CorpPage className="c-page--narrow" labelledBy="employee-contact-title" lang={lang}>
    <CorpTitle id="employee-contact-title" title={t.edit} focusTarget/>
    <CorpCard>
      <CorpBody>
        <form id="employee-contact-form" method="post" action={EMPLOYEE_CONTACT_API} noValidate onSubmit={submit} aria-busy={busy||undefined}>
          {!saved&&<>
            <p className="c-note">{t.saveHint}</p>
            <CorpField htmlFor="employee-contact-phone" label={t.phone}>
              <input id="employee-contact-phone" className="c-in" name="phone" type="tel" inputMode="tel" autoComplete="tel"
                value={contact.phone} onChange={event=>{setContact({...contact,phone:event.target.value});if(error!=='conflict')setError(null);}}
                readOnly={busy} aria-invalid={error==='invalid_phone'||undefined}
                aria-describedby={error==='invalid_phone'?'employee-contact-problem':undefined}/>
            </CorpField>
            <CorpField htmlFor="employee-contact-email" label={t.email} help={<span id="employee-contact-email-help">{t.recovery}</span>}>
              <input id="employee-contact-email" className="c-in" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
                value={contact.email} onChange={event=>{setContact({...contact,email:event.target.value});if(error!=='conflict')setError(null);}}
                readOnly={busy} maxLength={254} aria-invalid={error==='invalid_email'||undefined}
                aria-describedby={error==='invalid_email'?'employee-contact-email-help employee-contact-problem':'employee-contact-email-help'}/>
            </CorpField>
          </>}
          <p id="employee-contact-problem" className={error?'c-error':'c-sr'} role="alert">{error?t[error]:''}</p>
          <p className={saved?'c-note':'c-sr'} role="status">{saved?t.saved:''}</p>
          <div className="c-btns">
            {busy
              ? <CorpButton type="button" kind="secondary" disabled>{t.cancel}</CorpButton>
              : <CorpButtonLink id={saved?'employee-contact-done':undefined} href="/app/profile" kind="secondary">{saved?t.done:t.cancel}</CorpButtonLink>}
            {!saved&&<CorpButton type="submit" disabled={!dirty||busy||error==='conflict'}>{busy?t.saving:t.save}</CorpButton>}
          </div>
        </form>
      </CorpBody>
    </CorpCard>
    <DiscardGuard dirty={dirty&&!saved&&!busy} lang={lang}/>
  </CorpPage>;
}
