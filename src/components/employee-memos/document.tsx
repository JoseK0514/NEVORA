import Link from 'next/link';
import { CorpBody, CorpCard } from '@/components/corp/corp';
import { BCallout, BChip } from '@/components/owner-b/b-kit';
import { addDays, weekStartFor } from '@/lib/date-utils';
import type { AuthLang } from '@/lib/auth-copy';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { employeeMemoChip, employeeMemos, memoDate, memoStatus, memoText, myMemosTitle, ownerMemos, reviewMemosTitle, withEmployeeMemoList, type MemoDetail } from '@/lib/employee-memos/model';
import { createMemoIntent } from '@/lib/employee-memos/service.server';
import { MarkMemoViewed, MemoConfirmation, MemoEditFields, MemoForm, MemoInput } from './memo-form';
import { ComposerButtons, EmployeeMemoShell, MemoLink, MemoShell, memoHref, roleLabel } from './workspace';

function timecardHref(memo: MemoDetail) {
  const start = weekStartFor(memo.incidentDate);
  return memoHref('/app/timecards',{ start,end:addDays(start,6) })+'#timecard-'+encodeURIComponent(memo.employeeId);
}

function Contents({ memo, lang, showSubject = false }: { memo: MemoDetail; lang: AuthLang; showSubject?: boolean }) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const sections = [
    [t('Subject','Asunto'),showSubject ? memo.subject : ''],
    [t('Incident date','Fecha del incidente'),memo.incidentDate ? memoDate(memo.incidentDate,lang) : ''],
    [t('What happened','Lo que ocurrió'),memo.facts],
    [t('Policy or expectation','Política o expectativa'),memo.expectation],
    [t('Next step','Próximo paso'),memo.nextStep],
  ].filter(([,value])=>value);
  return <dl className="memo-document">{sections.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
function Timeline({ memo, lang }: { memo: MemoDetail; lang: AuthLang }) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const labels = {
    issued:t('Sent','Enviado'),viewed:t('Viewed','Visto'),acknowledged:t('Receipt acknowledged','Recibo confirmado'),
    declined:t('Confirmation declined','Confirmación rechazada'),response:t('Response sent','Respuesta enviada'),
    reviewed:t('Owner reviewed','Revisado por el dueño'),withdrawn:t('Withdrawn','Retirado'),replaced:t('Replaced','Reemplazado'),
    restricted:t('Access removed','Acceso retirado'),
  };
  if (!memo.events.length) return null;
  return <CorpCard id="memo-activity" label={t('Activity','Actividad')}>
    <ol className="memo-list">{memo.events.map((event,index)=><li className="memo-event" key={index}>
      <strong>{labels[event.kind]}</strong><br />
      <small className="memo-muted">{event.name} · {memoDate(event.time,lang,memo.zone,true)}</small>
      {event.note && <p>{event.note}</p>}
    </li>)}</ol>
  </CorpCard>;
}
function Draft({ memo, lang, proof, preview, editable }: { memo: MemoDetail; lang: AuthLang; proof: SessionMutationProof; preview: boolean; editable: boolean }) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const base = ownerMemos+'/'+memo.id;
  const who = [roleLabel(memo.person.role,lang),memo.person.location,memo.employeeId].join(' · ');
  const complete = !!(memo.subject && memo.incidentDate && memo.facts);
  if (!editable || !preview || !complete) return <CorpCard id="memo-draft" label={editable ? t('Draft','Borrador') : undefined}>
    <CorpBody><div className="memo-stack">
      <div><strong>{memo.person.name}</strong><br /><span className="memo-muted">{who}</span></div>
      {editable ? <>
        <p className="memo-muted">{t('Add the incident date, subject and what happened before sending.','Añade la fecha, el asunto y lo que ocurrió antes de enviar.')}</p>
        <MemoForm key={memo.revision} intent={createMemoIntent(proof,'save',memo.id,memo.revision)} lang={lang}>
          <input type="hidden" name="employeeId" value={memo.employeeId} />
          <MemoEditFields draft lang={lang} initial={memo} templates={[]} />
          <ComposerButtons lang={lang} />
        </MemoForm>
      </> : <>
        <p className="memo-note">{t('This employee can no longer receive memos. You can review or discard this draft.','Esta persona ya no puede recibir memorandos. Puedes revisar o descartar este borrador.')}</p>
        <Contents memo={memo} lang={lang} showSubject />
      </>}
      <details className="memo-fold"><summary>{t('Discard draft','Descartar borrador')}</summary>
        <MemoForm intent={createMemoIntent(proof,'discard',memo.id,memo.revision)} lang={lang}>
          <MemoConfirmation>{t('I want to discard this draft.','Quiero descartar este borrador.')}</MemoConfirmation>
          <div className="memo-actions"><button type="submit" className="memo-button memo-button--danger">{t('Discard this draft','Descartar este borrador')}</button></div>
        </MemoForm>
      </details>
    </div></CorpBody>
  </CorpCard>;
  return <div className="memo-stack">
    <CorpCard id="memo-preview" label={memo.subject}>
      <CorpBody><div className="memo-stack">
        <div><strong>{memo.person.name}</strong><br /><span className="memo-muted">{who}</span></div>
        <Contents memo={memo} lang={lang} />
      </div></CorpBody>
    </CorpCard>
    <CorpCard id="memo-delivery" label={t('Confirm and send','Confirmar y enviar')}>
      <CorpBody><div className="memo-stack">
        {memo.attendanceBlocked ? <p className="memo-note">{t('This attendance memo is on hold. Review time off, can’t-work requests and punch corrections for this date before sending.','Este memorando de asistencia está en pausa. Revisa los días libres, las solicitudes de no puedo trabajar y las correcciones de ponches para esta fecha antes de enviarlo.')}</p> :
          <MemoForm intent={createMemoIntent(proof,'send',memo.id,memo.revision)} lang={lang} autoComplete="off">
            <input type="hidden" name="recipientName" value={memo.person.name} />
            <input type="hidden" name="recipientLocation" value={memo.person.location} />
            <input type="hidden" name="recipientRole" value={memo.person.role} />
            <input type="hidden" name="fingerprint" value={memo.attendanceFingerprint ?? ''} />
            <p>{t('This memo will appear in the employee’s private To do list.','El memorando aparecerá en la lista privada de tareas del empleado.')}</p>
            <label className="memo-check"><input type="checkbox" name="confirmRecipient" value="yes" required />
              {t('I confirmed this is the right employee.','Confirmé que esta es la persona correcta.')}</label>
            {memo.category==='attendance' && <label className="memo-check"><input type="checkbox" name="verified" value="yes" required />
              {t('I checked the schedule, punches, reported absences and approved time off.','Revisé el horario, los ponches, las ausencias reportadas y el tiempo libre aprobado.')}</label>}
            <div className="memo-actions"><button type="submit" className="memo-button">{t('Send memo','Enviar memorando')}</button></div>
          </MemoForm>}
        <div className="memo-actions"><MemoLink href={base} secondary>{t('Back to draft','Volver al borrador')}</MemoLink>
          {memo.category==='attendance' && !!memo.incidentDate && <Link className="memo-link" prefetch={false}
            href={timecardHref(memo)}>{t('Open timecards','Abrir tarjetas de tiempo')}</Link>}</div>
      </div></CorpBody>
    </CorpCard>
  </div>;
}

function OwnerActions({ memo, lang, proof }: { memo: MemoDetail; lang: AuthLang; proof: SessionMutationProof }) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const intent = (action: 'review'|'replace'|'withdraw'|'restrict') => createMemoIntent(proof,action,memo.id,memo.revision);
  if (memo.restricted) return null;
  const withdrawLabel = t('Withdraw memo','Retirar memorando');
  return <CorpCard id="memo-management" label={t('Manage memo','Gestionar memorando')}>
    <CorpBody><div className="memo-stack">
      {memo.state==='issued' && <>
        {memo.reviewPending && <MemoForm intent={intent('review')} lang={lang}>
          <input type="hidden" name="reviewCursor" value={memo.reviewCursor} />
          <div className="memo-actions"><button type="submit" className="memo-button">{t('Mark reviewed','Marcar como revisado')}</button></div>
        </MemoForm>}
        {memo.replacementDraft ? <div className="memo-actions">
          <MemoLink href={ownerMemos+'/'+memo.replacementDraft} secondary>
            {t('Continue replacement draft','Continuar el borrador de reemplazo')}
          </MemoLink>
        </div> : <details className="memo-fold"><summary>{t('Create a corrected copy','Crear una copia corregida')}</summary>
          <MemoForm intent={intent('replace')} lang={lang}>
            <p>{t('The current copy stays active until you send the replacement. Both copies remain in the employee’s history.','La copia actual seguirá activa hasta que envíes el reemplazo. Ambas copias quedarán en el historial del empleado.')}</p>
            <div className="memo-actions"><button type="submit" className="memo-button memo-button--secondary">{t('Start replacement draft','Crear borrador de reemplazo')}</button></div>
          </MemoForm>
        </details>}
        <details className="memo-fold"><summary aria-label={withdrawLabel}><span aria-hidden="true">{withdrawLabel}</span></summary>
          <MemoForm intent={intent('withdraw')} lang={lang}>
            <p>{t('The withdrawn memo and your reason stay in the employee’s history.','El memorando retirado y el motivo quedarán en el historial del empleado.')}</p>
            <MemoInput name="note" label={t('Reason shown to employee','Motivo visible para el empleado')} max={4000} area required />
            <MemoConfirmation>{t('I want to withdraw this memo.','Quiero retirar este memorando.')}</MemoConfirmation>
            <div className="memo-actions"><button type="submit" className="memo-button memo-button--danger">{t('Withdraw this memo','Retirar este memorando')}</button></div>
          </MemoForm>
        </details>
      </>}
      <details className="memo-fold"><summary>{t('Sent to the wrong employee?','¿Se envió a la persona equivocada?')}</summary>
        <MemoForm intent={intent('restrict')} lang={lang}>
          <p>{t('Remove this copy from the recipient’s account and retain the activity for the Owner.','Retira esta copia de la cuenta del destinatario y conserva la actividad para el dueño.')}</p>
          <MemoInput name="note" label={t('Private reason','Motivo privado')} max={4000} area required />
          <MemoConfirmation>{t('I want to remove this employee’s access.','Quiero retirar el acceso de esta persona.')}</MemoConfirmation>
          <div className="memo-actions"><button type="submit" className="memo-button memo-button--danger">{t('Remove recipient access','Retirar acceso al destinatario')}</button></div>
        </MemoForm>
      </details>
    </div></CorpBody>
  </CorpCard>;
}
function EmployeeActions({ memo, lang, proof, listQuery }: {
  memo: MemoDetail; lang: AuthLang; proof: SessionMutationProof; listQuery?: URLSearchParams;
}) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  if (memo.state!=='issued') return null;
  const intent = (action:'acknowledge'|'decline'|'respond'|'view') => createMemoIntent(proof,action,memo.id,memo.revision);
  const held = memo.attendanceChanged || memo.attendanceBlocked;
  return <CorpCard id="memo-employee-actions" label={t('Your response','Tu respuesta')}>
    {!memo.viewed && <MarkMemoViewed intent={intent('view')} />}
    <CorpBody><div className="memo-stack">
      {!memo.receipt && <>
        {/* Profile E2E (Dec 1, 2026): a memo on hold says so up front, in an amber note, instead of a teal Acknowledge
          * that would only fail. */}
        {held && <BCallout tone="amber" title={t('On hold','En pausa')}>{t('The attendance record changed. You can send a response while the Owner reviews the memo.','El registro de asistencia cambió. Puedes enviar una respuesta mientras el dueño revisa el memorando.')}</BCallout>}
        {!held && <div>
          <p className="memo-card-copy">{t('Confirming receipt only says you received this memo. You can send a response separately.','Confirmar el recibo solo indica que recibiste este memorando. Puedes enviar una respuesta por separado.')}</p>
          <MemoForm lang={lang} intent={intent('acknowledge')}>
            <MemoListFields query={listQuery} />
            <div className="memo-actions"><button type="submit" className="memo-button">{t('Acknowledge receipt','Confirmar recibo')}</button></div>
          </MemoForm>
        </div>}
        <details className="memo-fold"><summary>{t('Decline to acknowledge','Rechazar confirmación')}</summary>
          <MemoForm lang={lang} intent={intent('decline')}>
            <MemoListFields query={listQuery} />
            <p>{t('The Owner will see that you declined. A response is optional.','El dueño verá que rechazaste la confirmación. Puedes responder si deseas.')}</p>
            <div className="memo-actions"><button type="submit" className="memo-button memo-button--secondary">{t('Decline confirmation','Rechazar la confirmación')}</button></div>
          </MemoForm>
        </details>
      </>}
      <details className="memo-fold"><summary>{t('Send a response','Enviar una respuesta')}</summary>
        <MemoForm lang={lang} intent={intent('respond')}>
          <MemoListFields query={listQuery} />
          <MemoInput name="note" label={t('Response to the Owner','Respuesta al dueño')} max={4000} area required />
          <div className="memo-actions"><button type="submit" className="memo-button memo-button--secondary">{t('Submit response','Enviar respuesta')}</button></div>
        </MemoForm>
      </details>
    </div></CorpBody>
  </CorpCard>;
}

function MemoListFields({ query }: { query?: URLSearchParams }) {
  return query && Array.from(query, ([name,value]) => <input key={name} type="hidden" name={'list-'+name} value={value} />);
}

export function MemoDocumentPage({ memo, lang, proof, owner, preview, historyReturn, employeeListQuery }: {
  memo: MemoDetail; lang: AuthLang; proof: SessionMutationProof; owner: boolean; preview: boolean; historyReturn?: string;
  employeeListQuery?: URLSearchParams;
}) {
  const t = (en: string, es: string) => memoText(lang,en,es);
  const base = owner ? ownerMemos : employeeMemos;
  const draft = memo.state==='draft';
  const editable = memo.person.active && ['EMPLOYEE','LEAD'].includes(memo.person.role);
  const draftTitle = editable
    ? (preview ? t('Preview memo','Revisar memorando') : t('Edit draft','Editar borrador'))
    : t('Saved draft','Borrador guardado');
  const back = historyReturn
    ? { href:historyReturn,label:t('Memo history','Historial de memorandos') }
    : !owner && employeeListQuery
      ? { href:withEmployeeMemoList(base,employeeListQuery), label:employeeListQuery.has('view') ? reviewMemosTitle(lang) : myMemosTitle(lang) }
      : !owner ? { href:base,label:myMemosTitle(lang) }
      : { href:draft ? memoHref(base,{ tab:'drafts' }) : base,label:draft ? t('Drafts','Borradores') : t('Memos','Memorandos') };
  const chip = owner ? null : employeeMemoChip(memo,lang);
  const content = draft ? <Draft memo={memo} lang={lang} proof={proof} preview={preview} editable={editable} /> : <div className="memo-stack">
      <CorpCard id="memo-content">
        <CorpBody><div className="memo-stack">
          <div className="memo-record__meta">{chip ? <BChip tone={chip.tone}>{chip.label}</BChip> : <span className="memo-tag">{memoStatus(memo,lang)}</span>}
            {memo.issuedAt && <span className="memo-muted">{memoDate(memo.issuedAt,lang,memo.zone,true)}</span>}
          </div>
          <div><strong>{memo.recipient}</strong> <span className="memo-muted">{memo.location}</span></div>
          {owner && memo.attendanceChanged && <p className="memo-note">{t('Attendance changed since this memo was sent. Review the underlying record before leaving this copy active.','El registro de asistencia cambió desde el envío. Revisa el registro antes de dejar activa esta copia.')}</p>}
          <Contents memo={memo} lang={lang} />
          <div className="memo-actions">
            <a className="memo-link" href={'/api/employee-memos/'+memo.id} type="text/plain" download>{t('Download memo','Descargar memorando')}<span className="c-sr"> (TXT)</span></a>
            {owner && memo.attendanceChanged && <Link className="memo-link" href={timecardHref(memo)} prefetch={false}>{t('Open timecards','Abrir tarjetas de tiempo')}</Link>}
            {owner && !historyReturn && <Link className="memo-link" prefetch={false}
              href={memoHref(base,{ tab:'employees',employee:memo.employeeId })}>{t('Employee history','Historial del empleado')}</Link>}
            {memo.replaces && <Link className="memo-link" href={base+'/'+memo.replaces} prefetch={false}>{t('View original','Ver el original')}</Link>}
            {memo.replacement && <Link className="memo-link" href={base+'/'+memo.replacement} prefetch={false}>{t('View replacement','Ver reemplazo')}</Link>}
          </div>
        </div></CorpBody>
      </CorpCard>
      {owner ? <OwnerActions memo={memo} lang={lang} proof={proof} /> : <EmployeeActions memo={memo} lang={lang} proof={proof} listQuery={employeeListQuery} />}
      <Timeline memo={memo} lang={lang} />
    </div>;
  const title = draft ? draftTitle : memo.subject;
  if (!owner) return <EmployeeMemoShell lang={lang} title={title} back={back}>{content}</EmployeeMemoShell>;
  return <MemoShell lang={lang} title={title} back={back}>{content}</MemoShell>;
}
