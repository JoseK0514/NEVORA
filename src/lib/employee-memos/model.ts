import type { AuthLang } from '../auth-copy';

export const ownerMemos = '/app/employees/memos';
export const employeeMemos = '/app/profile/memos';
export function employeeMemoListQuery(view: unknown, page: unknown) {
  const query = new URLSearchParams();
  if (view === 'todo') query.set('view', 'todo');
  if (typeof page === 'string' && /^\d{1,5}$/.test(page) && Number(page) > 0 && Number(page) <= 10000) {
    query.set('page', String(Number(page)));
  }
  return query;
}

export function withEmployeeMemoList(path: string, query: URLSearchParams) {
  return query.size ? path + '?' + query.toString() : path;
}

export const myMemosTitle = (lang: AuthLang) => memoText(lang, 'My memos', 'Mis memorandos');
export const reviewMemosTitle = (lang: AuthLang) => memoText(lang, 'Review your memos', 'Revisar tus memorandos');
export const memoHistoryOrigin = 'employees';
export const memoPreviewView = 'preview';
export const memoTabs = ['attention', 'all', 'drafts', 'employees', 'templates'] as const;
export type MemoTab = typeof memoTabs[number];
export type MemoCategory = 'attendance' | 'general';
export type MemoEventKind = 'issued' | 'viewed' | 'acknowledged' | 'declined' | 'response' | 'reviewed' | 'withdrawn' | 'replaced' | 'restricted';
export type MemoState = 'draft' | 'issued' | 'withdrawn';
export type Receipt = 'acknowledged' | 'declined' | null;
export type MemoPerson = {
  id: string;
  name: string;
  location: string;
  role: 'EMPLOYEE' | 'LEAD';
  active: boolean;
  historyCount: number;
};
export type MemoDirectoryPerson = MemoPerson & { sharedIdentity: boolean };
export type MemoFields = {
  category: MemoCategory;
  subject: string;
  incidentDate: string;
  facts: string;
  expectation: string;
  nextStep: string;
};
export type MemoTemplate = Pick<MemoFields, 'category' | 'subject' | 'facts' | 'nextStep'> & {
  id: string;
  name: string;
  revision: number;
  guide?: { facts: string; nextStep: string };
};
export type MemoSummary = {
  id: string;
  revision: number;
  employeeId: string;
  recipient: string;
  subject: string;
  incidentDate: string;
  updatedAt: string;
  issuedAt: string | null;
  issuedZone: string | null;
  state: MemoState;
  receipt: Receipt;
  viewed: boolean;
  restricted: boolean;
  replaced: boolean;
  responseWaiting: boolean;
  reviewPending: boolean;
  attendanceChanged: boolean;
};
export type MemoDetail = MemoSummary & MemoFields & {
  person: MemoPerson;
  issuer: string | null;
  zone: string;
  location: string;
  attendanceFingerprint: string | null;
  attendanceBlocked: boolean;
  reviewCursor: string;
  replaces: string | null;
  replacement: string | null;
  replacementDraft: string | null;
  events: { kind: MemoEventKind; time: string; name: string; note: string | null }[];
};
export type MemoAction = 'save' | 'send' | 'discard' | 'replace' | 'withdraw' | 'restrict' | 'review' |
  'view' | 'acknowledge' | 'decline' | 'respond' | 'template_save' | 'template_delete';
export type CommandStatus = 'ok' | 'invalid' | 'denied' | 'conflict' | 'busy' | 'attendance_hold' | 'verify_attendance';
export type MemoResult = { status: CommandStatus; memoId?: string; templateId?: string };
export type MemoFormState = { error?: string; field?: string };
export const initialMemoState: MemoFormState = {};

export const isMemoId = (value: string) => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
export const isMemoEmployeeId = (value: string) => value.length > 0 && value.length <= 128 && !/[\u0000-\u001f]/.test(value);
export function isIncidentDate(value: string) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

const starters = [
  {
    id:'starter-late', category:'attendance',
    en:{ name:'Late arrival', facts:'Enter the scheduled start and the actual arrival time you verified.',
      nextStep:'Record what you agreed to do next and when you’ll check in.' },
    es:{ name:'Llegada tarde', facts:'Incluye la hora de entrada programada y la hora de llegada que verificaste.',
      nextStep:'Anota el próximo paso acordado y cuándo le darán seguimiento.' },
  },
  {
    id:'starter-punch', category:'attendance',
    en:{ name:'Missed punch', facts:'Name the missing punch and how you verified the time worked.',
      nextStep:'Note who will request or review the time correction.' },
    es:{ name:'Ponche omitido', facts:'Indica cuál ponche falta y cómo verificaste el tiempo trabajado.',
      nextStep:'Anota quién solicitará o revisará la corrección del ponche.' },
  },
  {
    id:'starter-shift', category:'attendance',
    en:{ name:'Missed shift', facts:'Record the scheduled shift, any notice received, and what you verified.',
      nextStep:'Add the agreed follow-up and who will handle it.' },
    es:{ name:'Turno no trabajado', facts:'Indica cuál era el turno, si recibiste algún aviso y qué verificaste.',
      nextStep:'Anota el seguimiento acordado y quién se encargará.' },
  },
  {
    id:'starter-conduct', category:'general',
    en:{ name:'Workplace conduct', facts:'Describe what you observed, when it happened, and where.',
      nextStep:'Record the agreed action and the date for any follow-up.' },
    es:{ name:'Conducta en el trabajo', facts:'Describe lo que observaste, cuándo ocurrió y en qué lugar.',
      nextStep:'Anota la acción acordada y la fecha de seguimiento, si aplica.' },
  },
  {
    id:'starter-coaching', category:'general',
    en:{ name:'Coaching follow-up', facts:'Summarize what you discussed and what the employee agreed to work on.',
      nextStep:'Record what you’ll check at the next conversation and when.' },
    es:{ name:'Seguimiento de orientación', facts:'Resume la conversación y en qué acordaron trabajar.',
      nextStep:'Anota qué revisarán en la próxima conversación y cuándo.' },
  },
] as const;

export function starterMemoTemplates(lang: AuthLang): MemoTemplate[] {
  return starters.map(({id, category, [lang]: {name, facts, nextStep}}) => ({
    id, category, revision:0, name, subject:name, facts:'', nextStep:'', guide:{ facts, nextStep },
  }));
}

export const memoText = (lang: AuthLang, en: string, es: string) => lang === 'es' ? es : en;

export function memoDate(value: string, lang: AuthLang, zone = 'UTC', withTime = false) {
  // Profile E2E (Dec 1, 2026): Spanish reads "1 dic 2026, 6:12 p. m." (the es locale, 12-hour). es-PR's medium date
  // was "12/01/2026", which reads as January 12 elsewhere.
  return new Intl.DateTimeFormat(lang === 'es' ? 'es' : 'en-US', {
    timeZone: zone, dateStyle: 'medium', ...(withTime ? { timeStyle: 'short', hourCycle: 'h12' } : {}),
  }).format(new Date(value));
}

export function memoListDate(record: Pick<MemoSummary, 'issuedAt' | 'issuedZone' | 'updatedAt'>, lang: AuthLang, workspaceZone: string) {
  return record.issuedAt
    ? memoDate(record.issuedAt, lang, record.issuedZone ?? workspaceZone)
    : memoDate(record.updatedAt, lang, workspaceZone);
}

/** The Employee's own view of a memo's state (Profile E2E, Dec 1, 2026): what it asks of them, not the sender's "Sent" or
 * "Viewed". The receipt comes from the memo's events. Receipt, refusal and response stay distinct (AGENTS.md): a refusal
 * reads "Declined"; "Responded" needs the events, so only the detail (which has them) says it. Closed memos keep their
 * own words, quiet. */
export function employeeMemoChip(record: MemoSummary & { events?: { kind: MemoEventKind }[] }, lang: AuthLang): { label: string; tone: 'amber' | 'green' | 'grey' } {
  const t = (en: string, es: string) => memoText(lang, en, es);
  if (record.restricted || record.replaced || record.state !== 'issued') return { label: memoStatus(record, lang), tone: 'grey' };
  if (record.receipt === 'acknowledged') return { label: t('Acknowledged', 'Recibo confirmado'), tone: 'green' };
  if (record.receipt === 'declined') return record.events?.some(event => event.kind === 'response')
    ? { label: t('Responded', 'Respondido'), tone: 'grey' } : { label: t('Declined', 'Rechazado'), tone: 'grey' };
  return { label: t('Needs your acknowledgement', 'Necesita tu confirmación'), tone: 'amber' };
}

export function memoStatus(record: MemoSummary, lang: AuthLang) {
  const t = (en: string, es: string) => memoText(lang, en, es);
  if (record.restricted) return t('Access removed', 'Acceso retirado');
  if (record.replaced) return t('Replaced', 'Reemplazado');
  if (record.state === 'withdrawn') return t('Withdrawn', 'Retirado');
  if (record.state === 'draft') return t('Draft', 'Borrador');
  if (record.receipt === 'acknowledged') return t('Receipt acknowledged', 'Recibo confirmado');
  if (record.receipt === 'declined') return t('Confirmation declined', 'Confirmación rechazada');
  if (record.viewed) return t('Viewed', 'Visto');
  return t('Sent', 'Enviado');
}
