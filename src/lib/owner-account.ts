import {cleanContactEmail,cleanContactPhone,type EmployeeContactState} from './employee-contact';

/** The Owner's own phone and sign-in email (Jose, Dec 6, 2026, option A). The phone saves at once. A new sign-in email
 * needs the current password, then a single-use link sent to the new address; employees.email changes only when it
 * is opened, and the old address gets a notice. Migration 0104. */
export const OWNER_EMAIL_CONFIRM_PATH = '/confirm-sign-in-email';
export const OWNER_EMAIL_CONFIRM_API = '/api/auth/confirm-sign-in-email';
/** How long a link works, and how many links one Owner can ask for in a day. */
export const OWNER_EMAIL_LINK_LIFETIME_SECONDS = 24 * 60 * 60;
export const OWNER_EMAIL_DAILY_LIMIT = 5;

/** The same shape as the Employee contact read: phone, sign-in email, version and the email change waiting for its link. */
export type OwnerAccountState = EmployeeContactState;

export type OwnerPhoneResult =
  | {state: 'saved'; account: OwnerAccountState}
  | {state: 'conflict'; account?: OwnerAccountState}
  | {state: 'invalid_phone' | 'unavailable'};
export type OwnerEmailResult =
  | {state: 'sent'; account: OwnerAccountState; sentTo: string}
  | {state: 'email_unsupported' | 'email_not_sent'; account: OwnerAccountState}
  | {state: 'wrong_password' | 'limited' | 'session_ended' | 'same_email' | 'invalid_email' | 'email_taken' | 'email_limited' |
      'email_unavailable' | 'no_request' | 'unavailable'};
export type OwnerEmailCancelResult = {state: 'cancelled'; account: OwnerAccountState} | {state: 'unavailable'};
export type OwnerEmailConfirmResult =
  | {state: 'confirmed'; email: string}
  | {state: 'expired' | 'invalid' | 'taken' | 'unavailable'};

/** POST {phone, version}: exact keys and bounded sizes; the phone cleaned as the Employee contact edit cleans it. */
export function parseOwnerPhone(value: unknown): {phone: string; version: string} | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).sort().join(',') !== 'phone,version') return null;
  const {phone, version} = value as Record<string, unknown>;
  if (typeof phone !== 'string' || phone.length > 2048 || typeof version !== 'string' || !version || version.length > 100 ||
      /[\p{Cc}\p{Cf}]/u.test(version)) return null;
  return {phone: cleanContactPhone(phone), version};
}

/** POST {currentPassword, email} asks for a change; {resend: true} sends the open request's link again. */
export function parseOwnerEmail(value: unknown): {currentPassword: string; email: string} | {resend: true} | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const keys = Object.keys(value).sort().join(',');
  const body = value as Record<string, unknown>;
  if (keys === 'resend') return body.resend === true ? {resend: true} : null;
  if (keys !== 'currentPassword,email') return null;
  const {currentPassword, email} = body;
  if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 4096 ||
      typeof email !== 'string' || email.length > 2048) return null;
  return {currentPassword, email: cleanContactEmail(email)};
}
