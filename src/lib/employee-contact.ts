export const EMPLOYEE_CONTACT_PATH = '/app/profile/edit';
export const EMPLOYEE_CONTACT_API = '/api/employee/profile';
export const EMPLOYEE_CONTACT_INTENT = 'x-nevora-employee-contact';
/** The public page the confirmation email links to (Jose, Nov 30, 2026) and its same-origin command. */
export const EMPLOYEE_CONTACT_CONFIRM_PATH = '/confirm-email';
export const EMPLOYEE_CONTACT_CONFIRM_API = '/api/auth/confirm-email';
export const EMPLOYEE_CONTACT_CONFIRM_INTENT = 'x-nevora-email-confirm';
/** How long a confirmation link works, and how many links one employee can ask for in a day. */
export const CONTACT_EMAIL_LINK_LIFETIME_SECONDS = 24 * 60 * 60;
export const CONTACT_EMAIL_DAILY_LIMIT = 5;
/** The screen stops waiting for a save after this long and says it couldn't confirm it. A save that sends a
 * confirmation link also waits for the mail transport, whose own deadline is 15 seconds. */
export const CONTACT_SAVE_TIMEOUT_MS = 10_000;
export const CONTACT_EMAIL_SAVE_TIMEOUT_MS = 20_000;

/** What the browser sends: the values the person typed and the version they were shown. */
export type EmployeeContact = {phone: string; email: string; version: string};
/** A new contact email waiting for its link to be opened. Until then `email` stays the confirmed address. */
export type PendingContactEmail = {email: string; expiresAt: string};
export type EmployeeContactState = EmployeeContact & {pending: PendingContactEmail | null};

export type EmployeeContactFieldProblem =
  'invalid_phone' | 'invalid_email' | 'email_taken' | 'email_limited' | 'email_unsupported' | 'email_not_sent';
export type EmployeeContactResult =
  | {state: 'saved'; contact: EmployeeContactState; sentTo?: string}
  | {state: 'conflict'; contact?: EmployeeContactState}
  | {state: 'email_unsupported' | 'email_not_sent'; contact: EmployeeContactState}
  | {state: 'invalid_phone' | 'invalid_email' | 'email_taken' | 'email_limited' | 'email_unavailable' | 'unavailable'};
export type EmployeeContactCancelResult = {state: 'cancelled'; contact: EmployeeContactState} | {state: 'unavailable'};
export type EmployeeContactConfirmResult =
  | {state: 'confirmed'; email: string}
  | {state: 'expired' | 'invalid' | 'taken' | 'unavailable'};

/** Invisible format characters (zero-width spaces, direction marks, the BOM) that come along when a number or an
 * address is pasted from a message or a contact card. */
const FORMAT = /\p{Cf}/gu;
/** Every Unicode dash and the minus sign, which a pasted phone number often carries instead of "-". */
const DASHES = /[\p{Pd}−﹣－]/gu;

/** A pasted phone number as the person meant it: compatibility forms folded (full-width digits and brackets), format
 * characters removed, Unicode spaces and dashes made plain, then trimmed: "‎(787) 555‑0142" becomes
 * "(787) 555-0142". */
export function cleanContactPhone(value: string): string {
  return value.normalize('NFKC').replace(FORMAT, '').replace(/\s+/gu, ' ').replace(DASHES, '-').trim();
}

/** A pasted address without format characters or surrounding space, in composed Unicode ("josé" as one letter é, not
 * e plus a combining accent), so the same address always compares equal. */
export function cleanContactEmail(value: string): string {
  return value.normalize('NFC').replace(FORMAT, '').trim();
}

/** The request body, cleaned as the screen cleans it. Only types, sizes and the version are refused here; the values
 * themselves are checked by the save, which answers with the field that is wrong. */
export function parseEmployeeContact(value: unknown): EmployeeContact | null {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 3) return null;
  const {phone, email, version} = value as Partial<EmployeeContact>;
  if (typeof phone !== 'string' || phone.length > 2048 ||
      typeof email !== 'string' || email.length > 2048 ||
      typeof version !== 'string' || !version || version.length > 100 || /[\p{Cc}\p{Cf}]/u.test(version)) return null;
  return {phone: cleanContactPhone(phone), email: cleanContactEmail(email), version};
}

function parsePending(value: unknown): PendingContactEmail | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object') return undefined;
  const {email, expiresAt} = value as Partial<PendingContactEmail>;
  return typeof email === 'string' && email.length <= 254 && typeof expiresAt === 'string' && Number.isFinite(Date.parse(expiresAt))
    ? {email, expiresAt} : undefined;
}

/** The server's view of the person's contact details, from a save, conflict or cancel answer. */
export function parseEmployeeContactState(value: unknown): EmployeeContactState | null {
  if (!value || typeof value !== 'object') return null;
  const {phone, email, version, pending} = value as Partial<EmployeeContactState>;
  const waiting = parsePending(pending);
  if (typeof phone !== 'string' || phone.length > 64 || typeof email !== 'string' || email.length > 254 ||
      typeof version !== 'string' || !version || version.length > 100 || waiting === undefined) return null;
  return {phone, email, version, pending: waiting};
}

const LOCAL_CHAR = "(?:[a-z0-9!#$%&'*+\\-/=?^_`{|}~]|[\\p{L}\\p{M}\\p{N}])";
/** The part before "@": dot-separated pieces of the ASCII characters RFC 5322 allows plus letters, marks and digits
 * from any script (RFC 6531), so "josé.rivera" passes as "ana" does. */
const LOCAL = new RegExp(`^${LOCAL_CHAR}+(?:\\.${LOCAL_CHAR}+)*$`, 'iu');
/** A domain label: letters, marks or digits from any script, with hyphens inside. */
const LABEL = /^[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}-]{0,61}[\p{L}\p{M}\p{N}])?$/u;

/** One plain address, internationalised ones included (josé@correo.mx, ana@correo.méxico). Empty means "no contact
 * email" and is valid. */
export function validEmployeeContactEmail(email: string) {
  if (!email) return true;
  const [local, domain, extra] = email.split('@');
  if (extra !== undefined || !local || !domain || email.length > 254 || local.length > 64 || !LOCAL.test(local)) return false;
  const labels = domain.split('.');
  return labels.length >= 2 && labels.every(label => LABEL.test(label)) && !/^\d+$/.test(labels[labels.length - 1]);
}

/** The address uses characters outside ASCII, which a mail server accepts only with SMTPUTF8. */
export const internationalEmail = (email: string) => /[^\x00-\x7f]/.test(email);

/** The number as Team stores it ("787-555-0142"), "" for no number, or null when it isn't a phone number. */
export function contactPhoneToStore(phone: string, normalize: (value: string) => string | null): string | null {
  if (!phone) return '';
  return /^[+()\d .-]+$/.test(phone) ? normalize(phone) : null;
}

/** What the screen shows for a save's answer: a problem with one field goes under that field. */
export type ContactSaveOutcome =
  | {kind: 'saved'; contact: EmployeeContactState; sentTo: string | null}
  | {kind: 'field'; field: 'phone' | 'email'; problem: EmployeeContactFieldProblem; contact: EmployeeContactState | null}
  | {kind: 'conflict'; contact: EmployeeContactState | null}
  | {kind: 'session_ended'}
  | {kind: 'email_unavailable'}
  | {kind: 'unavailable'};

/** Maps a save's HTTP status and parsed JSON body (null when it had none) to what the screen shows. A refused value is
 * a field error whatever the status (400 included), never "Couldn't confirm the save". */
export function contactSaveOutcome(status: number, body: unknown): ContactSaveOutcome {
  if (status === 401) return {kind: 'session_ended'};
  const value = body && typeof body === 'object' ? body as {state?: unknown; contact?: unknown; sentTo?: unknown} : {};
  const contact = value.contact === undefined ? null : parseEmployeeContactState(value.contact);
  switch (value.state) {
    case 'saved':
      return status >= 200 && status < 300 && contact
        ? {kind: 'saved', contact, sentTo: typeof value.sentTo === 'string' ? value.sentTo : null} : {kind: 'unavailable'};
    case 'invalid_phone': return {kind: 'field', field: 'phone', problem: 'invalid_phone', contact: null};
    case 'invalid_email': case 'email_taken': case 'email_limited':
      return {kind: 'field', field: 'email', problem: value.state, contact: null};
    case 'email_unsupported': case 'email_not_sent':
      return {kind: 'field', field: 'email', problem: value.state, contact};
    case 'conflict': return {kind: 'conflict', contact};
    case 'email_unavailable': return {kind: 'email_unavailable'};
    default: return {kind: 'unavailable'};
  }
}
