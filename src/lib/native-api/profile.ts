import type {PasswordChangeResult} from '@/lib/auth/password-change';
import type {EmployeeContactCancelResult, EmployeeContactResult, EmployeeContactState} from '@/lib/employee-contact';
import type {OwnerAccountState, OwnerEmailCancelResult, OwnerEmailResult, OwnerPhoneResult} from '@/lib/owner-account';

/** Native replies for the person's own contact details and password (Phase 1, Dec 6, 2026). Pure, so the status mapping
 * is tested on its own; the routes add apiVersion. The statuses match the web routes (/api/employee/profile and
 * /api/auth/change-password), with one rule of the native API: a refusal is never 401, because a 401 makes the app sign
 * out. Only an ended session answers 401. */
export type NativeReply = {status: number; body: Record<string, unknown>};

const reply = (status: number, body: Record<string, unknown>): NativeReply => ({status, body});

/** The contact details as the app reads them: the confirmed phone and email, the version to save against, and the
 * email change waiting for its link, if any. */
function contact(state: EmployeeContactState) {
  return {phone: state.phone, email: state.email, version: state.version, pending: state.pending};
}

/** GET: the contact details and the company's time zone, which the app uses to say when the link stops working. */
export function contactReadReply(read: {contact: EmployeeContactState; timeZone: string} | null): NativeReply {
  return read ? reply(200, {state: 'ready', contact: contact(read.contact), timeZone: read.timeZone}) : reply(503, {state: 'unavailable'});
}

const saveStatus: Record<EmployeeContactResult['state'], number> = {
  saved: 200, conflict: 409, invalid_phone: 422, invalid_email: 422, email_taken: 422, email_limited: 429,
  email_unsupported: 422, email_not_sent: 503, email_unavailable: 503, unavailable: 503,
};

/** POST: the phone saves at once; a new email waits for the link sent to it. `sentTo` is there only when a link went
 * out. email_not_sent and email_unsupported carry the details as saved (a phone saved with them stays saved). */
export function contactSaveReply(result: EmployeeContactResult): NativeReply {
  const body: Record<string, unknown> = {state: result.state};
  if ('contact' in result && result.contact) body.contact = contact(result.contact);
  if (result.state === 'saved' && result.sentTo) body.sentTo = result.sentTo;
  return reply(saveStatus[result.state], body);
}

/** DELETE: the open email change is withdrawn and its link stops working. */
export function contactCancelReply(result: EmployeeContactCancelResult): NativeReply {
  return result.state === 'cancelled' ? reply(200, {state: 'cancelled', contact: contact(result.contact)}) : reply(503, {state: 'unavailable'});
}

/** POST {currentPassword, newPassword, confirmation}: exact keys and bounded sizes, like the web route. */
export function passwordBody(body: unknown): {currentPassword: string; newPassword: string; confirmation: string} | null {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).sort().join(',') !== 'confirmation,currentPassword,newPassword') return null;
  const {currentPassword, newPassword, confirmation} = body as Record<string, unknown>;
  return typeof currentPassword === 'string' && typeof newPassword === 'string' && typeof confirmation === 'string' &&
    currentPassword.length <= 4096 && newPassword.length <= 4096 && confirmation.length <= 4096
    ? {currentPassword, newPassword, confirmation} : null;
}

/** A changed password has already ended every session of the person, this phone's included, so the app goes to
 * sign-in. wrong_password is 422, never 401: a typo must not sign the person out. */
export function passwordReply(result: PasswordChangeResult): NativeReply {
  switch (result.state) {
    case 'changed': return reply(200, {state: 'changed'});
    case 'session_ended': return reply(401, {state: 'session_ended'});
    case 'policy': return reply(422, {state: 'policy', reason: result.reason});
    case 'wrong_password': case 'same_password': case 'mismatch': return reply(422, {state: result.state});
    case 'limited': return reply(429, {state: 'limited'});
    case 'invalid': return reply(400, {state: 'invalid'});
    default: return reply(503, {state: 'unavailable'});
  }
}

/** The Owner's own phone and sign-in email (Jose, Dec 6, 2026, option A), in the Employee contact read's shape so the
 * app reads both the same way: `contact.email` is the sign-in email here. */
export function ownerAccountReadReply(read: {account: OwnerAccountState; timeZone: string} | null): NativeReply {
  return read ? reply(200, {state: 'ready', contact: contact(read.account), timeZone: read.timeZone}) : reply(503, {state: 'unavailable'});
}

/** POST {phone, version}: the Owner's phone saves at once. */
export function ownerPhoneReply(result: OwnerPhoneResult): NativeReply {
  switch (result.state) {
    case 'saved': return reply(200, {state: 'saved', contact: contact(result.account)});
    case 'conflict': return reply(409, result.account ? {state: 'conflict', contact: contact(result.account)} : {state: 'conflict'});
    case 'invalid_phone': return reply(422, {state: 'invalid_phone'});
    default: return reply(503, {state: 'unavailable'});
  }
}

const ownerEmailStatus: Record<OwnerEmailResult['state'], number> = {
  sent: 200, wrong_password: 422, same_email: 422, invalid_email: 422, email_taken: 422, email_unsupported: 422,
  limited: 429, email_limited: 429, no_request: 409, session_ended: 401, email_not_sent: 503, email_unavailable: 503, unavailable: 503,
};

/** POST {currentPassword, email} or {resend: true}: `sent` names where the link went. A wrong password is 422, never
 * 401, so a typo never signs the Owner out. */
export function ownerEmailReply(result: OwnerEmailResult): NativeReply {
  const body: Record<string, unknown> = {state: result.state};
  if ('account' in result) body.contact = contact(result.account);
  if (result.state === 'sent') body.sentTo = result.sentTo;
  return reply(ownerEmailStatus[result.state], body);
}

/** DELETE: the open sign-in email change is withdrawn and its link stops working. */
export function ownerEmailCancelReply(result: OwnerEmailCancelResult): NativeReply {
  return result.state === 'cancelled' ? reply(200, {state: 'cancelled', contact: contact(result.account)}) : reply(503, {state: 'unavailable'});
}
