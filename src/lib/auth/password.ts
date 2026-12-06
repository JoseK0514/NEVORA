import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { normalizePassword } from "./password-requirements";

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;
const LEGACY_FORMAT = "scrypt";
const NORMALIZED_FORMAT = "scrypt-nfc";

/** Produce the persisted scrypt$salt$key format with a fresh 16-byte salt.
 * The legacy primitive floor preserves existing fixture/hash compatibility. All
 * enrollment callers must apply password-policy with authoritative context before
 * hashing; sign-in verification deliberately does not reapply enrollment policy. */
export function hashPassword(password: string) {
  return encodePassword(password, LEGACY_FORMAT);
}

/** Owner password changes use NFC for both storage and verification. */
export function hashNormalizedPassword(password: string) {
  return encodePassword(normalizePassword(password), NORMALIZED_FORMAT);
}

async function encodePassword(password: string, format: typeof LEGACY_FORMAT | typeof NORMALIZED_FORMAT) {
  if (password.length < 8) {
    throw new Error("Password must contain at least 8 characters.");
  }

  const salt = randomBytes(16);
  const derivedKey = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;

  return `${format}$${salt.toString("hex")}$${derivedKey.toString("hex")}`;
}

/** Verify the stored format without accepting truncated hex. Malformed hashes
 * return false; valid-format derivation errors propagate to the auth boundary. */
export async function verifyPassword(password: string, encoded: string) {
  if (typeof encoded !== "string") {
    return false;
  }

  const parts = encoded.split("$");
  if (parts.length !== 3) {
    return false;
  }

  const [algorithm, saltHex, hashHex] = parts;

  // Buffer's hex decoder can truncate malformed input. Validate the complete
  // existing generated format before deriving or comparing a key.
  if (
    (algorithm !== LEGACY_FORMAT && algorithm !== NORMALIZED_FORMAT) ||
    saltHex.length !== 32 ||
    hashHex.length !== KEY_LENGTH * 2 ||
    /[^0-9a-f]/i.test(saltHex) ||
    /[^0-9a-f]/i.test(hashHex)
  ) {
    return false;
  }

  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  // Exactly verify legacy passwords, including credentials saved in decomposed form.
  const candidate = algorithm === NORMALIZED_FORMAT ? normalizePassword(password) : password;
  const actual = (await scryptAsync(candidate, salt, expected.length)) as Buffer;

  if (actual.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(actual, expected);
}

let dummyHash: Promise<string> | null = null;
/** A real scrypt hash of a random secret, made once per process. Sign-in checks unknown or inactive Employee IDs
 * against it so every failed sign-in costs the same time and doesn't reveal which IDs exist. */
export function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(24).toString("hex"));
  return dummyHash;
}
