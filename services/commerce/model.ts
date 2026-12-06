import type {PasswordRejection} from '../../src/lib/auth/password-requirements';
import {passwordRejection} from '../../src/lib/auth/password-policy';
import { validateWorkspaceProfile } from "../../src/lib/workspace/validation";
import type { CommerceReason } from "../../src/lib/commerce/status";
export const DAY = 86_400_000;
export class CommerceError extends Error {
  constructor(
    readonly code: string,
    readonly status = 400,
    readonly operationState?: 'refused',
    readonly passwordReason?: PasswordRejection,
  ) {
    super(code);
  }
}
/** Every plan NEVORA bills. `sale` plans are the ones anyone can start (docs/native/pricing-and-subscription-contract.md);
 * `small` and `team` stay only for subscriptions that started on them. `employees` counts active people who aren't the
 * Owner; `amount` is the monthly price in US cents. */
export const PLANS = {
  small: { employees: 15, amount: 1900, sale: false },
  team: { employees: 30, amount: 2900, sale: false },
  up30: { employees: 30, amount: 1700, sale: true },
  up50: { employees: 50, amount: 2700, sale: true },
  up100: { employees: 100, amount: 4500, sale: true },
} as const;
export type PlanKey = keyof typeof PLANS;
export const PLAN_KEYS = Object.keys(PLANS) as PlanKey[];
export const SALE_PLANS = PLAN_KEYS.filter(key => PLANS[key].sale);
/** The largest team anyone can buy for themselves; also the trial's limit. Larger teams get a quote. */
export const MAX_EMPLOYEES = 100;
export const isPlanKey = (value: unknown): value is PlanKey =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(PLANS, value);
export const isSalePlan = (value: unknown): value is PlanKey => isPlanKey(value) && PLANS[value].sale;
/** The employee limit a company has: its plan's, or the trial's when it has no plan yet. */
export const planLimit = (key: PlanKey | null) => (key ? PLANS[key].employees : MAX_EMPLOYEES);
/** The smallest plan on sale that covers `count` active employees. */
export function planFor(count: number) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_EMPLOYEES)
    throw new CommerceError("assisted_quote_required");
  const key = SALE_PLANS.find(plan => count <= PLANS[plan].employees)!;
  return { key, employees: PLANS[key].employees, amount: PLANS[key].amount };
}
export type AccessRecord = {
  trialEnd: number | null;
  paidThrough: number | null;
  pastDueSince: number | null;
  subscriptionStatus: string | null;
};
export function accessAt(record: AccessRecord, now = Date.now()) {
  let state: "trial" | "paid" | "grace" | "restricted" = "restricted";
  const renewalFailure = ["past_due", "unpaid"].includes(record.subscriptionStatus ?? "");
  const graceEnd = renewalFailure && record.paidThrough && record.pastDueSince
    ? record.pastDueSince + 7 * DAY : null;
  if (record.paidThrough && record.paidThrough > now) state = "paid";
  else if (record.trialEnd && record.trialEnd > now) state = "trial";
  else if (graceEnd && now < graceEnd) state = "grace";
  let reason: CommerceReason | null = null;
  if (state === "grace" || (state === "restricted" && renewalFailure)) reason = "payment_failed";
  else if (state === "restricted") reason = record.subscriptionStatus === "canceled"
    ? "subscription_canceled" : record.subscriptionStatus ? "payment_required"
      : record.trialEnd && record.trialEnd <= now ? "trial_ended" : "payment_required";
  return {
    state,
    operational: state !== "restricted",
    billing: true,
    export: true,
    reason,
    graceEndsAt: graceEnd ? new Date(graceEnd).toISOString() : null,
  };
}
export function parseEmail(value: unknown) {
  if (typeof value !== "string") throw new CommerceError("invalid_email");
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new CommerceError("invalid_email");
  return email;
}
export type Signup = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string;
  businessName: string;
  timeZone: string;
  locationName: string;
  employeeCount: number;
};
export function parseSignup(value: unknown): Signup {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new CommerceError("invalid_signup");
  const input = value as Record<string, unknown>;
  const text = (key: string, max: number) => {
    const value = input[key];
    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.length > max ||
      /[\p{Cc}\p{Cf}]/u.test(value)
    )
      throw new CommerceError("invalid_signup");
    return value.trim();
  };
  const email = text("email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new CommerceError("invalid_email");
  const password = input.password;
  if (typeof password !== 'string') throw new CommerceError('invalid_password');
  const reason=passwordRejection(password,{employeeId:'OWNER',companyName:text('businessName',160)});
  if(reason)throw new CommerceError('invalid_password',400,undefined,reason);
  const phone = text("phone", 32)
    .replace(/[^0-9]/g, "")
    .replace(/^1(?=\d{10}$)/, "");
  if (!/^\d{10}$/.test(phone)) throw new CommerceError("invalid_phone");
  const timeZone = text("timeZone", 100);
  try {
    validateWorkspaceProfile({ name: text("businessName", 160), timeZone });
  } catch {
    throw new CommerceError("invalid_timezone");
  }
  const employeeCount = input.employeeCount as number;
  planFor(employeeCount);
  return {
    email,
    password,
    firstName: text("firstName", 160),
    lastName: text("lastName", 160),
    phone,
    businessName: text("businessName", 160),
    timeZone,
    locationName: text("locationName", 48),
    employeeCount,
  };
}
