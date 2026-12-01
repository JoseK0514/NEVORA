export const EMPLOYEE_CONTACT_PATH = '/app/profile/edit';
export const EMPLOYEE_CONTACT_API = '/api/employee/profile';
export const EMPLOYEE_CONTACT_INTENT = 'x-nevora-employee-contact';

export type EmployeeContact = {phone: string; email: string; version: string};
export type EmployeeContactResult =
  | {state: 'saved'; contact: EmployeeContact}
  | {state: 'invalid_phone' | 'invalid_email' | 'conflict' | 'unavailable'};

export function parseEmployeeContact(value: unknown): EmployeeContact | null {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 3) return null;
  const {phone, email, version} = value as Partial<EmployeeContact>;
  if (typeof phone !== 'string' || phone.length > 2048 ||
      typeof email !== 'string' || email.length > 254 ||
      typeof version !== 'string' || !version || version.length > 100 ||
      /[\p{Cc}\p{Cf}]/u.test(phone.trim() + email.trim() + version)) return null;
  return {phone: phone.trim(), email: email.trim(), version};
}

export function validEmployeeContactEmail(email: string) {
  if (!email) return true;
  const [local, domain, extra] = email.split('@');
  return extra === undefined && email.length <= 254 && local.length <= 64
    && /^[a-z0-9!#$%&'*+\-/=?^_`{|}~]+(?:\.[a-z0-9!#$%&'*+\-/=?^_`{|}~]+)*$/i.test(local)
    && !!domain && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(domain);
}
