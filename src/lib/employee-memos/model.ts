import type { AuthLang } from '../auth-copy';

export const ownerMemos = '/app/employees/memos';
export const employeeMemos = '/app/profile/memos';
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
  ['starter-late','attendance','Late arrival','Llegada tarde'],
  ['starter-punch','attendance','Missed punch','Ponche omitido'],
  ['starter-shift','attendance','Missed shift','Turno no trabajado'],
  ['starter-conduct','general','Workplace conduct','Conducta en el trabajo'],
  ['starter-coaching','general','Coaching follow-up','Seguimiento de orientación'],
] as const;

export function starterMemoTemplates(lang: AuthLang): MemoTemplate[] {
  return starters.map(([id, category, en, es]) => ({
    id, category, revision: 0, name: lang === 'es' ? es : en, subject: lang === 'es' ? es : en,
    facts: '', nextStep: '',
  }));
}

export const memoText = (lang: AuthLang, en: string, es: string) => lang === 'es' ? es : en;

export function memoDate(value: string, lang: AuthLang, zone = 'UTC', withTime = false) {
  return new Intl.DateTimeFormat(lang === 'es' ? 'es-PR' : 'en-US', {
    timeZone: zone, dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' } : {}),
  }).format(new Date(value));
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
