import { createHash, createHmac, verify as verifySignature, X509Certificate } from "node:crypto";
import type { PoolClient } from "pg";
import { CommerceError, PLANS, SALE_PLANS, type PlanKey } from "./model";
import type { Business, CommerceStore } from "./store";
import { terminalSubscription } from "./stripe-identity";

/**
 * Apple subscriptions (docs/native/pricing-and-subscription-contract.md). The server, never the app, decides access:
 * every signed transaction and notification is checked against Apple's root certificate, this app's bundle and
 * products, an allowed environment and the company's own account token.
 */

/** Apple Root CA - G3, SHA-256, from https://www.apple.com/certificateauthority/ (checked December 5, 2026). */
export const APPLE_ROOT_G3_SHA256 =
  "63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79";
/** Marker extensions Apple puts on the App Store signing leaf and its intermediate (DER-encoded OIDs). */
const LEAF_OID = Buffer.from("060a2a864886f76364060b01", "hex"); // 1.2.840.113635.100.6.11.1
const INTERMEDIATE_OID = Buffer.from("060a2a864886f76364060201", "hex"); // 1.2.840.113635.100.6.2.1

export type AppleEnvironment = "Production" | "Sandbox";
export type AppleConfig = {
  bundleId: string;
  environments: readonly AppleEnvironment[];
  /** Tests only: the fingerprint of a generated root. Runtime configuration never sets it. */
  rootFingerprint?: string;
};

export function readAppleConfig(env: Readonly<Record<string, string | undefined>>, environment: string): AppleConfig | undefined {
  const bundleId = env.NEVORA_APPLE_BUNDLE_ID;
  if (bundleId === undefined) return undefined;
  if (!/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+){1,10}$/.test(bundleId) || bundleId.length > 155)
    throw Error("apple_configuration_invalid");
  const environments = (env.NEVORA_APPLE_ENVIRONMENTS ?? "").split(",").map(value => value.trim()).filter(Boolean);
  if (!environments.length || environments.some(value => value !== "Production" && value !== "Sandbox") ||
      new Set(environments).size !== environments.length ||
      (environments.includes("Production") && environment !== "production"))
    throw Error("apple_configuration_invalid");
  return { bundleId, environments: environments as AppleEnvironment[] };
}

export const appleProductId = (bundleId: string, plan: PlanKey) => `${bundleId}.plan.${plan}`;
export const applePlanFor = (bundleId: string, productId: unknown): PlanKey | null =>
  SALE_PLANS.find(plan => appleProductId(bundleId, plan) === productId) ?? null;

/** The company's `appAccountToken`: a UUID derived from its id with the catalog key, so Apple never sees the id. */
export function appleAccountToken(key: Buffer, businessId: string) {
  const bytes = createHmac("sha256", key).update(`apple-account-token:${businessId}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const base64url = (part: string) => {
  if (!/^[A-Za-z0-9_-]*$/.test(part)) throw new CommerceError("apple_signature_invalid");
  return Buffer.from(part, "base64url");
};

/** Verifies an App Store JWS (transaction, renewal info or notification) and returns its payload. */
export function verifyAppleJws(jws: unknown, options: { rootFingerprint?: string; now?: number } = {}): Record<string, unknown> {
  if (typeof jws !== "string" || jws.length > 32768) throw new CommerceError("apple_signature_invalid");
  const parts = jws.split(".");
  if (parts.length !== 3) throw new CommerceError("apple_signature_invalid");
  let header: unknown, payload: unknown;
  try {
    header = JSON.parse(base64url(parts[0]).toString("utf8"));
    payload = JSON.parse(base64url(parts[1]).toString("utf8"));
  } catch (error) {
    if (error instanceof CommerceError) throw error;
    throw new CommerceError("apple_signature_invalid");
  }
  if (!object(header) || header.alg !== "ES256" || !Array.isArray(header.x5c) || header.x5c.length !== 3 || !object(payload))
    throw new CommerceError("apple_signature_invalid");
  const now = options.now ?? Date.now();
  let leaf: X509Certificate, intermediate: X509Certificate, root: X509Certificate;
  try {
    [leaf, intermediate, root] = header.x5c.map(value => {
      if (typeof value !== "string" || value.length > 8192 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw Error();
      return new X509Certificate(Buffer.from(value, "base64"));
    });
  } catch {
    throw new CommerceError("apple_signature_invalid");
  }
  const valid = (certificate: X509Certificate) =>
    Date.parse(certificate.validFrom) <= now && now <= Date.parse(certificate.validTo);
  if (root.fingerprint256 !== (options.rootFingerprint ?? APPLE_ROOT_G3_SHA256) ||
      !root.verify(root.publicKey) || !intermediate.checkIssued(root) || !intermediate.verify(root.publicKey) ||
      !leaf.checkIssued(intermediate) || !leaf.verify(intermediate.publicKey) || !intermediate.ca || leaf.ca ||
      ![leaf, intermediate, root].every(valid) ||
      !leaf.raw.includes(LEAF_OID) || !intermediate.raw.includes(INTERMEDIATE_OID))
    throw new CommerceError("apple_signature_invalid");
  const signature = base64url(parts[2]);
  if (signature.length !== 64 ||
      !verifySignature("sha256", Buffer.from(`${parts[0]}.${parts[1]}`), { key: leaf.publicKey, dsaEncoding: "ieee-p1363" }, signature))
    throw new CommerceError("apple_signature_invalid");
  return payload;
}

export type AppleTransaction = {
  transactionId: string;
  originalTransactionId: string;
  plan: PlanKey;
  environment: AppleEnvironment;
  expiresAt: number;
  revoked: boolean;
  signedAt: number;
};

const digits = (value: unknown) => typeof value === "string" && /^[0-9]{1,32}$/.test(value) ? value : null;
const millis = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;

/** Reads a verified transaction payload for this company, or refuses it. */
export function readAppleTransaction(payload: Record<string, unknown>, config: AppleConfig, accountToken: string): AppleTransaction {
  const transactionId = digits(payload.transactionId), originalTransactionId = digits(payload.originalTransactionId);
  const plan = applePlanFor(config.bundleId, payload.productId), expiresAt = millis(payload.expiresDate);
  const signedAt = millis(payload.signedDate), environment = payload.environment;
  if (payload.bundleId !== config.bundleId || !plan || payload.type !== "Auto-Renewable Subscription" ||
      !transactionId || !originalTransactionId || !expiresAt || !signedAt)
    throw new CommerceError("apple_transaction_invalid");
  if (typeof environment !== "string" || !(config.environments as readonly string[]).includes(environment))
    throw new CommerceError("apple_environment_refused");
  if (typeof payload.appAccountToken !== "string" || payload.appAccountToken.toLowerCase() !== accountToken)
    throw new CommerceError("apple_transaction_owned", 409);
  return {
    transactionId, originalTransactionId, plan, environment: environment as AppleEnvironment, expiresAt,
    revoked: payload.revocationDate !== undefined && payload.revocationDate !== null, signedAt,
  };
}

/** Billing grace from verified renewal info for the same subscription: Apple keeps access open until this time. */
export function appleGraceUntil(payload: Record<string, unknown> | null, transaction: AppleTransaction) {
  if (!payload || payload.originalTransactionId !== transaction.originalTransactionId ||
      payload.environment !== transaction.environment) return null;
  return millis(payload.gracePeriodExpiresDate);
}

export type AppleApplyResult = { state: "applied" | "stale"; plan: PlanKey; paidThrough: string | null };

/**
 * Records a verified transaction against the company, under its lock. A newer signature wins; one original
 * transaction belongs to one company; a live web subscription refuses an Apple one. Returns the capacity to push to
 * the company database, which the caller applies inside the same lock.
 */
export async function applyAppleTransaction(
  client: PoolClient, business: Business, transaction: AppleTransaction, graceUntil: number | null, now: number,
): Promise<AppleApplyResult & { capacity: number | null }> {
  const owner = await client.query("SELECT id FROM commerce.businesses WHERE apple_original_transaction_id=$1", [transaction.originalTransactionId]);
  if (owner.rowCount && owner.rows[0].id !== business.id) throw new CommerceError("apple_transaction_owned", 409);
  const current = (await client.query(
    "SELECT apple_original_transaction_id,apple_signed_at,billing_source,paid_through,stripe_subscription_id,subscription_status FROM commerce.businesses WHERE id=$1",
    [business.id],
  )).rows[0];
  const paidThrough = transaction.revoked ? null : Math.max(transaction.expiresAt, graceUntil ?? 0);
  const live = paidThrough !== null && paidThrough > now;
  const sameSubscription = current.apple_original_transaction_id === transaction.originalTransactionId;
  if (sameSubscription && current.apple_signed_at && new Date(current.apple_signed_at).getTime() > transaction.signedAt)
    return { state: "stale", plan: business.planKey ?? transaction.plan, paidThrough: business.paidThrough ? new Date(business.paidThrough).toISOString() : null, capacity: null };
  if (!sameSubscription) {
    // A lapsed transaction for a subscription the company doesn't hold changes nothing.
    if (!live) return { state: "stale", plan: business.planKey ?? transaction.plan, paidThrough: business.paidThrough ? new Date(business.paidThrough).toISOString() : null, capacity: null };
    if (current.stripe_subscription_id && current.subscription_status && !terminalSubscription(current.subscription_status))
      throw new CommerceError("billed_on_web", 409);
    const heldUntil = current.paid_through ? new Date(current.paid_through).getTime() : 0;
    if (current.billing_source === "apple" && current.apple_original_transaction_id && heldUntil > now)
      throw new CommerceError("apple_subscription_held", 409);
  }
  // Apple's billing grace keeps access open after a failed renewal; the status says why, for the Owner's screen.
  const inGrace = !transaction.revoked && transaction.expiresAt <= now && live;
  const status = transaction.revoked || !live ? "canceled" : inGrace ? "past_due" : "active";
  await client.query(
    `UPDATE commerce.businesses SET billing_source='apple',apple_original_transaction_id=$2,apple_environment=$3,apple_signed_at=$4,
      paid_through=$5,plan_key=$6,subscription_status=$7,past_due_since=$8,sync_at=clock_timestamp() WHERE id=$1`,
    [business.id, transaction.originalTransactionId, transaction.environment, new Date(transaction.signedAt),
      paidThrough === null ? null : new Date(paidThrough), transaction.plan, status,
      inGrace ? new Date(transaction.expiresAt) : null],
  );
  await client.query("INSERT INTO commerce.audit(business_id,event) VALUES($1,$2)",
    [business.id, `apple_${transaction.revoked ? "revoked" : live ? "applied" : "lapsed"}:${transaction.plan}`]);
  return {
    state: "applied", plan: transaction.plan,
    paidThrough: paidThrough === null ? null : new Date(paidThrough).toISOString(),
    capacity: live ? PLANS[transaction.plan].employees : null,
  };
}

/** Fingerprint helper for tests that generate their own chain. */
export const certificateFingerprint = (der: Buffer) =>
  createHash("sha256").update(der).digest("hex").toUpperCase().match(/../g)!.join(":");

/** Runs a transaction's verification and storage for one company. */
export async function recordAppleTransaction(
  store: CommerceStore, config: AppleConfig, businessId: string, signedTransaction: unknown, signedRenewal: unknown,
  apply: (client: PoolClient, business: Business, capacity: number) => Promise<void>, now: number,
): Promise<AppleApplyResult> {
  const payload = verifyAppleJws(signedTransaction, { rootFingerprint: config.rootFingerprint, now });
  const renewal = signedRenewal === undefined || signedRenewal === null ? null
    : verifyAppleJws(signedRenewal, { rootFingerprint: config.rootFingerprint, now });
  return store.withBusinessLock(businessId, async (client, business) => {
    const transaction = readAppleTransaction(payload, config, appleAccountToken(store.key, business.id));
    const result = await applyAppleTransaction(client, business, transaction, appleGraceUntil(renewal, transaction), now);
    if (result.capacity !== null) await apply(client, business, result.capacity);
    return { state: result.state, plan: result.plan, paidThrough: result.paidThrough };
  });
}
