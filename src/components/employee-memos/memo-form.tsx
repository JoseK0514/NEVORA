'use client';

import { createContext, useActionState, useContext, useEffect, useId, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { WarningCircleIcon } from '@phosphor-icons/react/dist/ssr/WarningCircle';
import { BBusyLabel } from '@/components/owner-b/b-kit';
import type { AuthLang } from '@/lib/auth-copy';
import { recordMemoView, submitMemo } from '@/lib/employee-memos/actions';
import { initialMemoState, memoText, type MemoAction, type MemoFields, type MemoFormState, type MemoTemplate } from '@/lib/employee-memos/model';

export type MemoIntent = { action: MemoAction; id: string; revision: number; operation: string; signature: string };
const entries = (intent: MemoIntent) => Object.entries(intent).map(([key, value]) => [key, String(value)] as const);

const FormError = createContext<MemoFormState>(initialMemoState);
const FormPending = createContext<{ pending: boolean; submitterKey?: string }>({ pending: false });

export function MemoForm({ intent, children, lang, autoComplete }: {
  intent: MemoIntent; children: ReactNode; lang: AuthLang; autoComplete?: 'off';
}) {
  const [state, action, pending] = useActionState(submitMemo, initialMemoState);
  const feedback = pending ? initialMemoState : state;
  const submitted = useRef(false);
  const [submitter, setSubmitter] = useState<{ key: string; label: string }>();
  const pendingLabel = pending ? submitter?.label : undefined;
  useEffect(() => {
    if (!pending) submitted.current = false;
  }, [pending, state]);
  return <form action={action} className="memo-form" noValidate autoComplete={autoComplete} onSubmit={event => {
    if (submitted.current || pending) {
      event.preventDefault();
      return;
    }
    submitted.current = true;
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const key = button?.getAttribute('data-memo-submit-key');
    const label = button?.getAttribute('data-memo-pending-label');
    setSubmitter(key && label ? { key, label } : undefined);
  }}>
    {entries(intent).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
    <FormError.Provider value={feedback}>
      <FormPending.Provider value={{ pending, submitterKey: submitter?.key }}>
        <fieldset className="memo-fieldset">{children}</fieldset>
      </FormPending.Provider>
    </FormError.Provider>
    <p className={pendingLabel ? 'memo-progress c-sr' : 'memo-progress'} role="status">
      {pending ? pendingLabel ?? memoText(lang, 'Saving…', 'Guardando…') : ''}
    </p>
    <p className={feedback.field ? 'memo-error c-sr' : 'memo-error'} role="alert">{feedback.error && <><WarningCircleIcon size={16} weight="bold" aria-hidden="true" /> {feedback.error}</>}</p>
  </form>;
}

export function MemoSubmit({ children, pendingLabel, ...props }: Omit<ComponentPropsWithoutRef<'button'>,
  'type' | 'disabled' | 'aria-disabled' | 'aria-busy'> & { pendingLabel?: string }) {
  const key = useId();
  const { pending, submitterKey } = useContext(FormPending);
  const busy = pending && submitterKey === key;
  return <button {...props} type="submit" aria-disabled={pending || undefined} aria-busy={busy || undefined}
    data-memo-submit-key={pendingLabel ? key : undefined} data-memo-pending-label={pendingLabel}>
    {pendingLabel ? <BBusyLabel busy={busy} busyLabel={pendingLabel}>{children}</BBusyLabel> : children}
  </button>;
}

export function MemoConfirmation({ children, name = 'confirmed' }: { children: ReactNode; name?: 'confirmed' | 'confirmRecipient' | 'verified' }) {
  const { pending } = useContext(FormPending);
  const [checked,setChecked] = useState(false);
  return <label className="memo-check"><input type="checkbox" name={name} value="yes" required checked={checked}
    aria-disabled={pending || undefined} onChange={event => { if (!pending) setChecked(event.currentTarget.checked); }}
  />{children}</label>;
}

export function MarkMemoViewed({ intent }: { intent: MemoIntent }) {
  const attempted = useRef('');
  useEffect(() => {
    if (attempted.current === intent.id) return;
    attempted.current = intent.id;
    const form = new FormData();
    for (const [key,value] of entries(intent)) form.append(key,value);
    void recordMemoView(form).catch(() => {});
  }, [intent]);
  return null;
}

export function MemoInput({ name, label, max, initial = '', area, required, type = 'text', help }: {
  name: string; label: string; max?: number; initial?: string; area?: boolean; required?: boolean; type?: 'text' | 'date'; help?: string;
}) {
  const [value,setValue] = useState(initial);
  const feedback = useContext(FormError);
  const error = feedback.field === name ? feedback.error : undefined;
  const id = useId(), errorId = id+'-error', helpId = id+'-help';
  const describedBy = [error ? errorId : '',help ? helpId : ''].filter(Boolean).join(' ');
  const fieldProps = { id,name,value,maxLength:max,required,
    'aria-invalid':error ? true : undefined, 'aria-describedby':describedBy || undefined };
  return <div className="memo-field">
    <label htmlFor={id}>{label}</label>
    {help && <small className="memo-field-help" id={helpId}>{help}</small>}
    {area ? <textarea {...fieldProps} rows={3} onChange={event=>setValue(event.target.value)} /> :
      <input {...fieldProps} type={type} autoComplete="off" onChange={event=>setValue(event.target.value)} />}
    {error && <small className="memo-field-error" id={errorId}><WarningCircleIcon size={16} weight="bold" aria-hidden="true" /> {error}</small>}
  </div>;
}

function MemoCategorySelect({ lang, initial }: { lang: AuthLang; initial: MemoFields['category'] }) {
  const [category,setCategory] = useState(initial);
  return <label className="memo-field"><span>{memoText(lang,'Category','Categoría')}</span>
    <select name="category" value={category} onChange={event=>setCategory(event.target.value as MemoFields['category'])}>
      <option value="general">{memoText(lang,'General','General')}</option>
      <option value="attendance">{memoText(lang,'Attendance','Asistencia')}</option>
    </select>
  </label>;
}

export function MemoEditFields({ lang, initial, templates, selected, draft }: {
  lang: AuthLang; initial: MemoFields; templates: MemoTemplate[]; selected?: string; draft: boolean;
}) {
  const [choice, setChoice] = useState(selected ?? '');
  const [applied, setApplied] = useState(selected ?? '');
  const [queued, setQueued] = useState(false);
  const [edited, setEdited] = useState(false);
  const [generation, setGeneration] = useState(0);
  const t = (en: string, es: string) => memoText(lang,en,es);
  const template = templates.find(item => item.id === applied);
  const apply = (id: string) => {
    setApplied(id);
    setGeneration(previous=>previous + 1);
    setEdited(false);
    setQueued(false);
  };
  return <div className="memo-edit-fields" onChange={event=>{
    const field = event.target;
    if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) &&
      ['subject','category','facts','nextStep'].includes(field.name)) setEdited(true);
  }}>
    {!draft && templates.length ? <div className="memo-template-picker">
      <label className="memo-field"><span>{t('Template (optional)','Plantilla (opcional)')}</span>
        <select value={choice} onChange={event=>{
          const id = event.target.value;
          setChoice(id);
          if (id===applied) setQueued(false);
          else if (edited) setQueued(true);
          else apply(id);
        }}>
          <option value="">{t('Blank memo','Memorando en blanco')}</option>
          {templates.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      {queued && <div className="memo-actions">
        <button type="button" className="memo-button memo-button--secondary" onClick={()=>apply(choice)}>{t('Replace text with template','Reemplazar texto con la plantilla')}</button>
        <button type="button" className="memo-button memo-button--quiet" onClick={() => { setChoice(applied); setQueued(false); }}>{t('Keep my text','Conservar mi texto')}</button>
      </div>}
    </div> : null}
    <MemoInput name="incidentDate" label={t('Incident date','Fecha del incidente')} initial={initial.incidentDate} type="date" />
    <MemoInput key={'subject'+generation} name="subject" label={t('Subject','Asunto')} initial={template?.subject ?? initial.subject} max={140} />
    <MemoCategorySelect key={'category'+generation} lang={lang} initial={template?.category ?? initial.category} />
    <MemoInput key={'facts'+generation} name="facts" label={t('What happened?','¿Qué ocurrió?')} initial={template?.facts ?? initial.facts}
      help={template?.guide?.facts} max={4000} area />
    <MemoInput name="expectation" label={t('Policy or expectation (optional)','Política o expectativa (opcional)')} initial={initial.expectation} max={500} area />
    <MemoInput key={'step'+generation} name="nextStep" label={t('Next step (optional)','Próximo paso (opcional)')} initial={template?.nextStep ?? initial.nextStep} help={template?.guide?.nextStep} max={2000} area />
  </div>;
}

export function TemplateEditFields({ lang, template }: { lang: AuthLang; template?: MemoTemplate }) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  return <>
    <MemoInput name="name" label={t('Template name','Nombre de la plantilla')} initial={template?.name} max={100} required />
    <MemoInput name="subject" label={t('Default subject','Asunto predeterminado')} initial={template?.subject} max={140} required />
    <MemoCategorySelect lang={lang} initial={template?.category ?? 'general'} />
    <MemoInput name="facts" label={t('Suggested description (optional)','Descripción sugerida (opcional)')} initial={template?.facts} help={template?.guide?.facts} max={4000} area />
    <MemoInput name="nextStep" label={t('Suggested next step (optional)','Próximo paso sugerido (opcional)')} initial={template?.nextStep} help={template?.guide?.nextStep} max={2000} area />
  </>;
}
