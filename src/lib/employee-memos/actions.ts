'use server';

import { redirect } from 'next/navigation';
import { readSessionMutationProof } from '@/lib/auth/session';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { applyMemoCommand, checkMemoIntent, employeeMemosEnabled } from './service.server';
import { employeeMemos, isIncidentDate, isMemoEmployeeId, isMemoId, memoText, ownerMemos, type CommandStatus, type MemoAction, type MemoFormState } from './model';

const actions: readonly MemoAction[] = ['save','send','discard','replace','withdraw','restrict','review','view','acknowledge','decline','respond','template_save','template_delete'];
const employeeActions: readonly MemoAction[] = ['view','acknowledge','decline','respond'];
const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
};
const hasText = (value: string, length: number, required = false) => value.length <= length && (!required || !!value) && !value.includes('\u0000');
const templateId = (value: string) => /^[a-z0-9-]{1,64}$/.test(value);

async function submit(form: FormData, isView = false): Promise<MemoFormState> {
  const lang = await readPageLang();
  const t = (en: string, es: string) => memoText(lang, en, es);
  const error = (message: string) => ({ error: message });
  const denied = () => error(t('Your access changed. Reopen Memos and try again.', 'Tu acceso cambió. Vuelve a abrir Memorandos e inténtalo de nuevo.'));
  const invalid = () => error(t('Check the required fields and try again.', 'Revisa los campos obligatorios e inténtalo de nuevo.'));
  const action = field(form, 'action') as MemoAction;
  const id = field(form, 'id');
  const operation = field(form, 'operation');
  const revision = Number(field(form, 'revision'));
  const signature = field(form, 'signature');
  if (!employeeMemosEnabled()) return denied();
  const proof = await readSessionMutationProof();
  if (!proof || !actions.includes(action) || (isView !== (action === 'view'))) return denied();
  const own = employeeActions.includes(action);
  if (own ? !['EMPLOYEE','LEAD'].includes(proof.employee.role) : proof.employee.role !== 'OWNER') return denied();
  const isTemplate = action.startsWith('template_');
  if (!isMemoId(operation) || !Number.isInteger(revision) || revision < 0 || revision >= 2147483647 ||
      (id && !(isTemplate ? templateId(id) : isMemoId(id))) ||
      !checkMemoIntent(proof, { action, id, revision, operation, signature })) return denied();

  const command: { action: MemoAction } & Record<string, unknown> = {
    action, revision, ...(id ? isTemplate ? { templateId: id } : { memoId: id } : {}),
  };
  if (action === 'save' || action === 'template_save') {
    const subject = field(form, 'subject');
    const facts = field(form, 'facts');
    const nextStep = field(form, 'nextStep');
    const category = field(form, 'category');
    const complete = action === 'template_save' || field(form, 'next') === 'preview';
    if (!hasText(subject, 140, complete) || !hasText(facts, 4000, action === 'save' && complete) || !hasText(nextStep, 2000) ||
      !['general','attendance'].includes(category)) return invalid();
    Object.assign(command, { subject, facts, nextStep, category });
    if (action === 'save') {
      const employeeId = field(form, 'employeeId');
      const incidentDate = field(form, 'incidentDate');
      const expectation = field(form, 'expectation');
      if (!isMemoEmployeeId(employeeId) || ((complete || !!incidentDate) && !isIncidentDate(incidentDate)) || !hasText(expectation, 500)) return invalid();
      Object.assign(command, { employeeId, incidentDate: incidentDate || null, expectation });
    } else {
      const name = field(form, 'name');
      if (!hasText(name, 100, true)) return invalid();
      command.name = name;
    }
  }
  if (action === 'send') {
    Object.assign(command, {
      recipientName: field(form, 'recipientName'), recipientLocation: field(form, 'recipientLocation'),
      recipientRole: field(form, 'recipientRole'), attendanceFingerprint: field(form, 'fingerprint'),
      verified: field(form, 'verified') === 'yes',
    });
    if (field(form, 'confirmRecipient') !== 'yes') return error(t('Confirm the recipient before sending.', 'Confirma la persona antes de enviar.'));
  }
  if (action === 'review') {
    const cursor = field(form, 'reviewCursor');
    if (!/^\d{1,19}$/.test(cursor)) return invalid();
    command.reviewCursor = cursor;
  }
  if (action === 'withdraw' || action === 'restrict' || action === 'respond') {
    const note = field(form, 'note');
    if (!hasText(note, 4000, true)) return invalid();
    command.note = note;
  }

  let result;
  try {
    result = await applyMemoCommand(proof, operation, command);
  } catch {
    return error(t('We couldn’t confirm the change. Try again with the same information.', 'No pudimos confirmar el cambio. Inténtalo de nuevo con la misma información.'));
  }
  const failures: Record<Exclude<CommandStatus,'ok'>, string> = {
    denied: denied().error,
    invalid: invalid().error,
    busy: t('The attendance record is being updated. Wait a moment and try again.', 'Se está actualizando el registro de asistencia. Espera un momento e inténtalo de nuevo.'),
    conflict: t('This information changed. Reopen the memo or template to see the current version.', 'La información cambió. Vuelve a abrir el memorando o la plantilla para ver la versión actual.'),
    attendance_hold: t('This memo is on hold because the attendance record needs another review.', 'Este memorando está en pausa porque hay que revisar el registro de asistencia.'),
    verify_attendance: t('Confirm that you reviewed the attendance record before sending.', 'Confirma que revisaste el registro de asistencia antes de enviar.'),
  };
  if (result.status !== 'ok') return error(failures[result.status]);
  if (action === 'view') return {};
  if (isTemplate) redirect(ownerMemos + '?tab=templates');
  if (action === 'discard') redirect(ownerMemos + '?tab=drafts');
  const next = result.memoId ?? id;
  const root = own ? employeeMemos : ownerMemos;
  if (action === 'save' && field(form, 'next') === 'preview') redirect(root + '/' + next + '?view=preview');
  redirect(root + '/' + next);
}

export async function submitMemo(_previous: MemoFormState, form: FormData) {
  return submit(form);
}

export async function recordMemoView(form: FormData) {
  await submit(form, true);
}
