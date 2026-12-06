import { PLAN_KEYS, SALE_PLANS, type PlanKey } from "./model";

const envName = (plan: PlanKey) => plan.toUpperCase();

export type StripeTaxConfig = {
  code: string;
  behavior: "inclusive" | "exclusive";
};
export function readStripeConfig(
  env: Readonly<Record<string, string | undefined>>,
  environment: string,
  usage:'application'|'worker'='application',
) {
  const flag = env.NEVORA_COMMERCE_TAX_ENABLED;
  let tax: StripeTaxConfig | undefined;
  if (flag !== undefined && flag !== "true" && flag !== "false")
    throw Error("stripe_tax_configuration_invalid");
  if (flag === "true") {
    const code = env.NEVORA_COMMERCE_TAX_CODE;
    const behavior = env.NEVORA_COMMERCE_TAX_BEHAVIOR;
    if (!code || !/^txcd_\d{8}$/.test(code) || (behavior !== "inclusive" && behavior !== "exclusive"))
      throw Error("stripe_tax_configuration_invalid");
    tax = { code, behavior };
  }
  const key = env.STRIPE_SECRET_KEY;
  if (!key) return undefined;
  const mode = /^(?:sk|rk)_(test|live)_[A-Za-z0-9_]+$/.exec(key)?.[1];
  const live = mode === "live";
  if (!mode || (live && (environment !== "production" || env.NEVORA_COMMERCE_STRIPE_LIVE_ENABLED !== "true")))
    throw Error("stripe_environment_mismatch");
  const expectedAccountId = env.STRIPE_ACCOUNT_ID;
  if ((environment !== "development" || expectedAccountId !== undefined) && !/^acct_[A-Za-z0-9]+$/.test(expectedAccountId ?? ""))
    throw Error("stripe_account_required");
  // Every plan on sale needs its Price; the legacy ones are needed only while a subscription on them exists.
  if (SALE_PLANS.some(plan => !env[`STRIPE_PRICE_${envName(plan)}`]) || (usage==='application'&&!env.STRIPE_WEBHOOK_SECRET))
    throw Error("stripe_configuration_incomplete");
  if(usage==='worker'&&env.STRIPE_WEBHOOK_SECRET)throw Error('worker_webhook_credential_forbidden');
  const prices: Partial<Record<PlanKey, string>> = {};
  for (const plan of PLAN_KEYS) {
    const price = env[`STRIPE_PRICE_${envName(plan)}`];
    if (price === undefined) continue;
    if (!/^price_[A-Za-z0-9]+$/.test(price) || Object.values(prices).includes(price)) throw Error("stripe_configuration_incomplete");
    prices[plan] = price;
  }
  // Plan changes move a subscription to a plan on sale, so only those plans have portal configurations: all or none.
  const portals = SALE_PLANS.map(plan => env[`STRIPE_PORTAL_${envName(plan)}_CONFIG`]);
  if (portals.some(value => value !== undefined) &&
      (portals.some(value => !/^bpc_[A-Za-z0-9]+$/.test(value ?? "")) || new Set(portals).size !== portals.length))
    throw Error('stripe_portal_configuration_invalid');
  const portalConfigurations: Partial<Record<PlanKey,string>>|undefined = portals.every(Boolean)
    ? Object.fromEntries(SALE_PLANS.map((plan, index) => [plan, portals[index]!])) : undefined;
  return { key, live, expectedAccountId, prices, webhookSecret: env.STRIPE_WEBHOOK_SECRET, ...(tax ? { tax } : {}), ...(portalConfigurations?{portalConfigurations}:{}) };
}
