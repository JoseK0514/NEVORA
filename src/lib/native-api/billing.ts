/**
 * The Owner's plan screen in the app (docs/native/pricing-and-subscription-contract.md). Pure projection of the
 * commerce service's `/internal/plans` reply to the app's fields: nothing about Stripe or internal ids reaches the
 * phone. Employees never call it.
 */
export type NativePlanKey = 'up30' | 'up50' | 'up100';
export type NativeBilling = {
  plans: { key: NativePlanKey; employees: number; amount: number; productId: string | null }[];
  /** The smallest plan covering today's active employees; null when the team needs a quote. */
  recommended: NativePlanKey | null;
  current: 'small' | 'team' | NativePlanKey | null;
  source: 'apple' | 'stripe' | null;
  paidThrough: string | null;
  trialEndsAt: string | null;
  activeEmployees: number;
  employeeLimit: number;
  apple: { accountToken: string; subscribeOpensAt: string | null } | null;
};

const SALE: readonly NativePlanKey[] = ['up30', 'up50', 'up100'];
const LIMITS: Record<NativePlanKey, number> = { up30: 30, up50: 50, up100: 100 };
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const instant = (value: unknown) => {
  if (value === null) return null;
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) throw Error('invalid_plans');
  return value;
};

/** Throws on anything unexpected, so the route answers "unavailable" instead of showing a wrong price. */
export function projectNativeBilling(value: unknown): NativeBilling {
  if (!object(value) || value.currency !== 'usd' || !Array.isArray(value.plans) || value.plans.length !== SALE.length) throw Error('invalid_plans');
  const plans = value.plans.map((row, index) => {
    const key = SALE[index];
    if (!object(row) || row.key !== key || row.employees !== LIMITS[key] || !Number.isSafeInteger(row.amount) || Number(row.amount) <= 0 || Number(row.amount) > 1_000_000)
      throw Error('invalid_plans');
    const productId = row.appleProductId === undefined ? null : row.appleProductId;
    if (productId !== null && (typeof productId !== 'string' || !/^[A-Za-z0-9.-]{1,200}$/.test(productId))) throw Error('invalid_plans');
    return { key, employees: LIMITS[key], amount: Number(row.amount), productId };
  });
  const active = value.activeEmployees, limit = value.employeeLimit;
  if (!Number.isSafeInteger(active) || Number(active) < 0 || ![15, 30, 50, 100].includes(limit as number)) throw Error('invalid_plans');
  const current = value.plan;
  if (current !== null && !['small', 'team', ...SALE].includes(current as string)) throw Error('invalid_plans');
  const source = value.billingSource;
  if (source !== null && source !== 'apple' && source !== 'stripe') throw Error('invalid_plans');
  let apple: NativeBilling['apple'] = null;
  if (value.apple !== null) {
    if (!object(value.apple) || typeof value.apple.accountToken !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.apple.accountToken))
      throw Error('invalid_plans');
    apple = { accountToken: value.apple.accountToken, subscribeOpensAt: instant(value.apple.subscribeOpensAt) };
  }
  return {
    plans,
    recommended: SALE.find(key => Math.max(1, Number(active)) <= LIMITS[key]) ?? null,
    current: current as NativeBilling['current'],
    source,
    paidThrough: instant(value.paidThrough),
    trialEndsAt: instant(value.trialEndsAt),
    activeEmployees: Number(active),
    employeeLimit: limit as number,
    apple,
  };
}

/** What the app hears after sending an Apple transaction. */
export type AppleOutcome = 'applied' | 'stale' | 'owned' | 'web' | 'held' | 'invalid' | 'unavailable';
const REFUSALS: Record<string, AppleOutcome> = {
  apple_transaction_owned: 'owned', billed_on_web: 'web', apple_subscription_held: 'held',
  apple_signature_invalid: 'invalid', apple_transaction_invalid: 'invalid', apple_environment_refused: 'invalid', invalid_apple_transaction: 'invalid',
};
export function appleOutcome(status: number, value: unknown): AppleOutcome {
  if (status === 200 && object(value) && (value.state === 'applied' || value.state === 'stale')) return value.state;
  const code = object(value) && object(value.error) && typeof value.error.code === 'string' ? value.error.code : '';
  return REFUSALS[code] ?? 'unavailable';
}

/** Parses the app's request: one signed transaction and, optionally, its renewal info. */
export function parseAppleSubmission(value: unknown): { signedTransaction: string; signedRenewalInfo?: string } | null {
  const jws = (v: unknown) => typeof v === 'string' && v.length <= 32768 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(v);
  if (!object(value) || !jws(value.signedTransaction) || Object.keys(value).some(k => k !== 'signedTransaction' && k !== 'signedRenewalInfo')) return null;
  if (value.signedRenewalInfo !== undefined && !jws(value.signedRenewalInfo)) return null;
  return { signedTransaction: value.signedTransaction as string, ...(value.signedRenewalInfo === undefined ? {} : { signedRenewalInfo: value.signedRenewalInfo as string }) };
}
