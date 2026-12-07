import 'server-only';
import {changeOwnPassword, type RecoveryDelivery} from '@/lib/auth/recovery.server';
import {normalizePassword} from '@/lib/auth/password-requirements';
import {cancelOwnEmployeeContactEmail, readOwnEmployeeContactForEdit, saveOwnEmployeeContact} from '@/lib/data/employee-profile.server';
import type {ContactEmailDelivery} from '@/lib/employee-contact-delivery.server';
import {parseEmployeeContact} from '@/lib/employee-contact';
import type {SqlExecutor} from '@/lib/notifications/types';
import type {SessionMutationProof} from '@/lib/shift-changes/types';
import {cancelOwnerEmailChange,readOwnerAccount,requestOwnerEmailChange,saveOwnerPhone} from '@/lib/data/owner-account.server';
import {parseOwnerEmail,parseOwnerPhone} from '@/lib/owner-account';
import type {OwnerEmailDelivery} from '@/lib/owner-email-delivery.server';
import {contactCancelReply, contactReadReply, contactSaveReply, ownerAccountReadReply, ownerEmailCancelReply, ownerEmailReply, ownerPhoneReply,
  passwordBody, passwordReply, type NativeReply} from './profile';

/** The person's own contact details and password from the iPhone app (Phase 1, Dec 6, 2026). Each call is the web's
 * own service: the Employee contact edit (Jose, Nov 30, 2026: the phone saves at once, a new email changes only when
 * the link sent to it is opened) and the signed-in password change. The services keep every role, session, version and
 * rate rule; this layer only parses the native body and maps the answer. `executor` is for the integration tests. */

export async function readNativeContact(proof: SessionMutationProof, executor?: SqlExecutor): Promise<NativeReply> {
  return contactReadReply(await readOwnEmployeeContactForEdit(proof, executor));
}

/** body: {phone, email, version}, the values typed and the version the app was shown. Sending the pending address
 * again is Resend: a new link replaces the old one. */
export async function saveNativeContact(proof: SessionMutationProof, body: unknown, delivery: ContactEmailDelivery | null,
  executor?: SqlExecutor, token?: string): Promise<NativeReply> {
  const typed = parseEmployeeContact(body);
  if (!typed) return {status: 400, body: {state: 'invalid'}};
  return contactSaveReply(await saveOwnEmployeeContact(proof, typed, executor, {delivery, ...(token ? {token} : {})}));
}

export async function cancelNativeContact(proof: SessionMutationProof, executor?: SqlExecutor): Promise<NativeReply> {
  return contactCancelReply(await cancelOwnEmployeeContactEmail(proof, executor));
}

/** body: {currentPassword, newPassword, confirmation}. The current password is counted like a sign-in attempt. A
 * change ends every session of the person, so the app signs in again with the new password. */
export async function changeNativePassword(proof: SessionMutationProof, body: unknown, address: string | null,
  delivery: Pick<RecoveryDelivery, 'notifyReset'> | null, executor?: SqlExecutor): Promise<NativeReply> {
  const typed = passwordBody(body);
  if (!typed) return {status: 400, body: {state: 'invalid'}};
  if (normalizePassword(typed.newPassword) !== normalizePassword(typed.confirmation)) return passwordReply({state: 'mismatch'});
  return passwordReply(await changeOwnPassword(proof, typed.currentPassword, typed.newPassword, address, executor, delivery));
}

/** The Owner's phone and sign-in email (Jose, Dec 6, 2026, option A; migration 0104). */
export async function readNativeOwnerAccount(proof: SessionMutationProof, executor?: SqlExecutor): Promise<NativeReply> {
  return ownerAccountReadReply(await readOwnerAccount(proof, executor));
}

/** body: {phone, version}. */
export async function saveNativeOwnerPhone(proof: SessionMutationProof, body: unknown, executor?: SqlExecutor): Promise<NativeReply> {
  const typed = parseOwnerPhone(body);
  if (!typed) return {status: 400, body: {state: 'invalid'}};
  return ownerPhoneReply(await saveOwnerPhone(proof, typed, executor));
}

/** body: {currentPassword, email} asks for a change; {resend: true} sends the open request's link again. */
export async function requestNativeOwnerEmail(proof: SessionMutationProof, body: unknown, address: string | null,
  delivery: OwnerEmailDelivery | null, executor?: SqlExecutor, token?: string): Promise<NativeReply> {
  const typed = parseOwnerEmail(body);
  if (!typed) return {status: 400, body: {state: 'invalid'}};
  return ownerEmailReply(await requestOwnerEmailChange(proof, typed, {delivery, address, ...(token ? {token} : {})}, executor));
}

export async function cancelNativeOwnerEmail(proof: SessionMutationProof, executor?: SqlExecutor): Promise<NativeReply> {
  return ownerEmailCancelReply(await cancelOwnerEmailChange(proof, executor));
}
