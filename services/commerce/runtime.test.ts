import { expect, it } from '@rstest/core';
import { createRuntime } from "./runtime";

const base = {
  NODE_ENV: "test" as const,
  NEVORA_COMMERCE_ENVIRONMENT: "development",
  NEVORA_COMMERCE_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString("base64"),
  NEVORA_COMMERCE_ORIGIN: "http://localhost:3100",
  NEVORA_COMMERCE_DATABASE_URL: "postgresql://fictional@127.0.0.1/catalog",
  STRIPE_SECRET_KEY: "sk_test_fictional_only",
  STRIPE_PRICE_UP30: "price_up30",
  STRIPE_PRICE_UP50: "price_up50",
  STRIPE_PRICE_UP100: "price_up100",
  STRIPE_WEBHOOK_SECRET: "whsec_fictional_only",
};
function runtime(overrides: Record<string, string | undefined> = {}) {
  const result = createRuntime({ ...base, ...overrides });
  void result.pool.end();
  return result;
}
const staging = {
  NEVORA_COMMERCE_ENVIRONMENT: "staging",
  NEVORA_COMMERCE_ORIGIN: "https://signup-staging.example.test",
  NEVORA_COMMERCE_UI_ORIGIN: "https://signup-staging.example.test",
  NEVORA_COMMERCE_DATABASE_URL:
    "postgresql://nv_commerce_api_111111111111111111111111:fictional@db.example/catalog?sslmode=verify-full",
};

it("accepts restricted sandbox keys with an explicit account binding", () => {
  const result = runtime({ STRIPE_SECRET_KEY: "rk_test_fictional_only", STRIPE_ACCOUNT_ID: "acct_fictional" });
  expect(result.billing?.options).toMatchObject({ live: false, expectedAccountId: "acct_fictional" });
});
it("requires an explicit valid account when hosted billing is configured", () => {
  for (const STRIPE_ACCOUNT_ID of [undefined, "", "wrong", "acct_"]) {
    expect(() => runtime({ ...staging, STRIPE_ACCOUNT_ID })).toThrow("stripe_account_required");
  }
});
it.each(["sk_live_fictional_only", "rk_live_fictional_only", "pk_test_fictional_only"])("rejects %s in staging", (STRIPE_SECRET_KEY) => {
  expect(() => runtime({ ...staging, STRIPE_ACCOUNT_ID: "acct_fictional", STRIPE_SECRET_KEY })).toThrow("stripe_environment_mismatch");
});
it("requires a complete explicit Tax choice and rejects malformed flags before billing starts", () => {
  for (const env of [
    { NEVORA_COMMERCE_TAX_ENABLED: "yes" },
    { NEVORA_COMMERCE_TAX_ENABLED: "true" },
    { NEVORA_COMMERCE_TAX_ENABLED: "true", NEVORA_COMMERCE_TAX_CODE: "txcd_10103000", NEVORA_COMMERCE_TAX_BEHAVIOR: "unspecified" },
    { NEVORA_COMMERCE_TAX_ENABLED: "true", NEVORA_COMMERCE_TAX_CODE: "invented", NEVORA_COMMERCE_TAX_BEHAVIOR: "exclusive" },
  ]) expect(() => runtime({ ...env, STRIPE_SECRET_KEY: undefined })).toThrow("stripe_tax_configuration_invalid");
});
it("defaults Tax off and carries an explicit Tax choice only when enabled", () => {
  expect(runtime().billing?.options).not.toHaveProperty("tax");
  expect(runtime({ NEVORA_COMMERCE_TAX_ENABLED: "true", NEVORA_COMMERCE_TAX_CODE: "txcd_10103000", NEVORA_COMMERCE_TAX_BEHAVIOR: "exclusive" }).billing?.options).toMatchObject({ tax: { code: "txcd_10103000", behavior: "exclusive" } });
});
it('enables plan changes only with three explicit distinct Portal configurations',()=>{
 expect(runtime().billing?.options).not.toHaveProperty('portalConfigurations');
 const portals={STRIPE_PORTAL_UP30_CONFIG:'bpc_up30',STRIPE_PORTAL_UP50_CONFIG:'bpc_up50',STRIPE_PORTAL_UP100_CONFIG:'bpc_up100'};
 expect(runtime(portals).billing?.options).toMatchObject({portalConfigurations:{up30:'bpc_up30',up50:'bpc_up50',up100:'bpc_up100'}});
 for(const patch of [{STRIPE_PORTAL_UP30_CONFIG:'bpc_up30'},{...portals,STRIPE_PORTAL_UP50_CONFIG:undefined},{...portals,STRIPE_PORTAL_UP30_CONFIG:'https://foreign.invalid'},{...portals,STRIPE_PORTAL_UP50_CONFIG:'bpc_up30'}])expect(()=>runtime(patch)).toThrow('stripe_portal_configuration_invalid');
});
it("sells only with every new tier Price and keeps legacy Prices optional", () => {
  for (const missing of ["STRIPE_PRICE_UP30", "STRIPE_PRICE_UP50", "STRIPE_PRICE_UP100"])
    expect(() => runtime({ [missing]: undefined })).toThrow("stripe_configuration_incomplete");
  expect(() => runtime({ STRIPE_PRICE_UP50: "price_up30" })).toThrow("stripe_configuration_incomplete");
  expect(runtime().billing?.options.prices).toEqual({ up30: "price_up30", up50: "price_up50", up100: "price_up100" });
  expect(runtime({ STRIPE_PRICE_SMALL: "price_small", STRIPE_PRICE_TEAM: "price_team" }).billing?.options.prices)
    .toEqual({ small: "price_small", team: "price_team", up30: "price_up30", up50: "price_up50", up100: "price_up100" });
});
it("reads the Apple bundle and allows Production purchases only in production", () => {
  expect(runtime().apple).toBeUndefined();
  expect(runtime({ NEVORA_APPLE_BUNDLE_ID: "com.velani.nevora.employee", NEVORA_APPLE_ENVIRONMENTS: "Sandbox" }).apple)
    .toEqual({ bundleId: "com.velani.nevora.employee", environments: ["Sandbox"] });
  for (const env of [{ NEVORA_APPLE_ENVIRONMENTS: "Sandbox" }, { NEVORA_APPLE_BUNDLE_ID: "x", NEVORA_APPLE_ENVIRONMENTS: "Sandbox" },
    { NEVORA_APPLE_BUNDLE_ID: "com.velani.nevora.employee" }, { NEVORA_APPLE_BUNDLE_ID: "com.velani.nevora.employee", NEVORA_APPLE_ENVIRONMENTS: "Production" },
    { NEVORA_APPLE_BUNDLE_ID: "com.velani.nevora.employee", NEVORA_APPLE_ENVIRONMENTS: "Xcode" }])
    if (env.NEVORA_APPLE_BUNDLE_ID) expect(() => runtime(env)).toThrow("apple_configuration_invalid");
    else expect(runtime(env).apple).toBeUndefined();
});
it("opens billing workers without giving them the receiver signing secret", async () => {
 const result=createRuntime({...base,...staging,STRIPE_ACCOUNT_ID:'acct_fictional',STRIPE_WEBHOOK_SECRET:undefined},'worker');
 try{expect(result.billing?.options).toMatchObject({live:false});expect(result.billing?.options.webhookSecret).toBeUndefined();await expect(result.billing!.webhook('{}','fixture')).rejects.toThrow('webhook_not_configured');}finally{await result.pool.end();}
});
