import type {PasswordRejection} from './password-requirements';

export type PasswordChangeResult =
  | {state:'changed'|'wrong_password'|'same_password'|'session_ended'|'limited'|'mismatch'|'invalid'|'unavailable'}
  | {state:'policy';reason:PasswordRejection};

export const PASSWORD_CHANGE_PATH = '/app/profile/password';
export const PASSWORD_CHANGE_API = '/api/auth/change-password';
export const PASSWORD_CHANGE_INTENT = 'x-nevora-password-change';

export const PASSWORD_UPDATED_COOKIE = 'nv-password-updated';
export const PASSWORD_UPDATED_SIGN_IN = '/login?passwordUpdated=1';
