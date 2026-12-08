/**
 * Application-level field encryption for PIPEDA-sensitive payroll data.
 *
 * Plain JavaScript on purpose: the Next.js server code imports the typed
 * facade in `field-encryption.ts`, while admin scripts (the backfill/rotation
 * tool) import this file directly with Node — one implementation, no build
 * step, no duplicated crypto.
 *
 * Algorithm: AES-256-GCM with a random 96-bit IV and a 128-bit auth tag.
 * Storage format (versioned, self-describing):
 *
 *     v1:<iv base64>:<tag base64>:<ciphertext base64>
 *
 * The key lives only in the server environment (`PAYROLL_ENCRYPTION_KEY`,
 * 32 bytes as base64 or hex). It is never stored in the database, never sent
 * to the browser, and never logged.
 *
 * Failure policy (fail closed):
 *   - In production, a missing/invalid key makes every encryption attempt
 *     throw — we never silently fall back to plaintext.
 *   - Decrypting ciphertext without a usable key always throws.
 *   - Reading a legacy plaintext value (from before the backfill) still works;
 *     re-running the backfill encrypts it. Writes are always encrypted.
 *
 * This module has no dependencies beyond `node:crypto` so it can be executed
 * by Node directly (see apps/web/scripts/backfill-field-encryption.mjs).
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const ENCRYPTED_FIELD_PREFIX = "v1:";

const SCHEME = "v1";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

const MISSING_KEY_MESSAGE =
  "PAYROLL_ENCRYPTION_KEY is not configured. Refusing to store or return sensitive payroll fields " +
  "without application-level encryption. Set a 32-byte key (base64 or hex) — see docs/field-encryption.md.";

/**
 * @typedef {"MISSING_KEY" | "INVALID_KEY" | "INVALID_CIPHERTEXT" | "DECRYPT_FAILED" | "INVALID_VALUE"} FieldEncryptionErrorCode
 */

/**
 * Error type that never contains the plaintext or the key. Callers can branch
 * on `code` to tell a configuration problem from a corrupt row.
 */
export class FieldEncryptionError extends Error {
  /**
   * @param {FieldEncryptionErrorCode} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = "FieldEncryptionError";
    /** @type {FieldEncryptionErrorCode} */
    this.code = code;
  }
}

/** @type {Set<string>} */
const warnedOnce = new Set();

/**
 * @param {string} key
 * @param {string} message
 */
function warnOnce(key, message) {
  if (warnedOnce.has(key)) return;
  warnedOnce.add(key);
  console.warn(`[field-encryption] ${message}`);
}

function isProduction() {
  return process.env.NODE_ENV === "production";
}

/**
 * @returns {FieldEncryptionError}
 */
function missingKeyError() {
  return new FieldEncryptionError("MISSING_KEY", MISSING_KEY_MESSAGE);
}

/**
 * Parse a 32-byte key supplied as base64, base64url, or hex. An explicit
 * `base64:` / `hex:` prefix is also accepted.
 *
 * @param {string} raw
 * @param {string} [source]
 * @returns {Buffer}
 */
export function parseEncryptionKey(raw, source = "PAYROLL_ENCRYPTION_KEY") {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new FieldEncryptionError(
      "INVALID_KEY",
      `${source} is empty. Generate a key with: openssl rand -base64 32`,
    );
  }

  let text = raw.trim();
  let encoding = "base64";
  const lower = text.toLowerCase();

  if (lower.startsWith("hex:")) {
    encoding = "hex";
    text = text.slice(4).trim();
  } else if (lower.startsWith("base64:")) {
    text = text.slice(7).trim();
  } else if (/^[0-9a-fA-F]{64}$/.test(text)) {
    // A bare 64-character hex string is unambiguous.
    encoding = "hex";
  }

  /** @type {Buffer} */
  let key;
  if (encoding === "hex") {
    if (!/^[0-9a-fA-F]+$/.test(text) || text.length % 2 !== 0) {
      throw new FieldEncryptionError(
        "INVALID_KEY",
        `${source} is not valid hex. Expected 64 hex characters (32 bytes).`,
      );
    }
    key = Buffer.from(text, "hex");
  } else {
    // Accept URL-safe base64 in addition to standard base64.
    const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
    if (!BASE64_PATTERN.test(normalized)) {
      throw new FieldEncryptionError(
        "INVALID_KEY",
        `${source} is not valid base64. Expected a base64-encoded 32-byte key.`,
      );
    }
    key = Buffer.from(normalized, "base64");
  }

  if (key.length !== KEY_BYTES) {
    throw new FieldEncryptionError(
      "INVALID_KEY",
      `${source} must decode to exactly 32 bytes (got ${key.length}). Generate one with: openssl rand -base64 32`,
    );
  }

  return key;
}

/** @type {{ rawPrimary: string | null, rawPrevious: string | null, keys: { primary: Buffer, previous: Buffer[] } | null }} */
let keyCache = { rawPrimary: null, rawPrevious: null, keys: null };

/**
 * Clear the process-local key cache. Only needed by tests (or if the env
 * changes at runtime, which normal deployments don't do).
 */
export function resetEncryptionKeyCache() {
  keyCache = { rawPrimary: null, rawPrevious: null, keys: null };
}

/**
 * @param {{ required: boolean }} options
 * @returns {{ primary: Buffer, previous: Buffer[] } | null}
 */
function readKeySet(options) {
  const rawPrimary = process.env.PAYROLL_ENCRYPTION_KEY ?? "";
  const rawPrevious = process.env.PAYROLL_ENCRYPTION_KEY_PREVIOUS ?? "";

  if (rawPrimary.trim() === "") {
    if (options.required) throw missingKeyError();
    return null;
  }

  if (keyCache.keys && keyCache.rawPrimary === rawPrimary && keyCache.rawPrevious === rawPrevious) {
    return keyCache.keys;
  }

  const primary = parseEncryptionKey(rawPrimary, "PAYROLL_ENCRYPTION_KEY");
  const previous = rawPrevious
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry, index) => parseEncryptionKey(entry, `PAYROLL_ENCRYPTION_KEY_PREVIOUS[${index}]`));

  keyCache = { rawPrimary, rawPrevious, keys: { primary, previous } };
  return keyCache.keys;
}

/**
 * True only for a well-formed `v1:` ciphertext. A plaintext value that merely
 * starts with `v1:` is not accepted (see decryptField, which treats it as
 * corrupt rather than as plaintext).
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isEncryptedField(value) {
  if (typeof value !== "string" || !value.startsWith(ENCRYPTED_FIELD_PREFIX)) return false;

  const parts = value.split(":");
  if (parts.length !== 4 || parts[0] !== SCHEME) return false;

  const [, ivB64, tagB64, ciphertextB64] = parts;
  if (!BASE64_PATTERN.test(ivB64) || !BASE64_PATTERN.test(tagB64) || !BASE64_PATTERN.test(ciphertextB64)) {
    return false;
  }

  return (
    Buffer.from(ivB64, "base64").length === IV_BYTES &&
    Buffer.from(tagB64, "base64").length === TAG_BYTES &&
    Buffer.from(ciphertextB64, "base64").length > 0
  );
}

/**
 * Encrypt one field value.
 *
 * - `null` / `undefined` / `""` become `null` (absent).
 * - An already-encrypted value is returned unchanged (idempotent, so writes
 *   and re-runs can never double-encrypt).
 * - With no key configured: throws in production; in development/test it
 *   warns once and returns plaintext so local UI work is possible. Never use
 *   the dev fallback with real data.
 *
 * @param {string | null | undefined} value
 * @returns {string | null}
 */
export function encryptField(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new FieldEncryptionError("INVALID_VALUE", "Encrypted fields must be strings.");
  }
  if (value === "") return null;
  if (isEncryptedField(value)) return value;
  if (value.startsWith(ENCRYPTED_FIELD_PREFIX)) {
    // Looks like a v1 ciphertext but is malformed. Refuse to "encrypt" it
    // (which would nest one opaque blob inside another).
    throw new FieldEncryptionError(
      "INVALID_CIPHERTEXT",
      "Refusing to encrypt a value that looks like malformed v1 ciphertext.",
    );
  }

  const keys = readKeySet({ required: false });
  if (!keys) {
    if (isProduction()) throw missingKeyError();
    warnOnce(
      "missing-key-dev",
      "PAYROLL_ENCRYPTION_KEY is not set — sensitive fields are being stored in PLAINTEXT (development only).",
    );
    return value;
  }

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, keys.primary, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    SCHEME,
    iv.toString("base64"),
    tag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");
}

/**
 * Decrypt one field value.
 *
 * - `null` / `undefined` / `""` are passed through as `null` / `null` / `""`.
 * - Legacy plaintext (no `v1:` prefix) is returned unchanged so a partially
 *   migrated database keeps working until the backfill runs.
 * - A malformed `v1:` value, a missing key, or an auth-tag mismatch throws.
 *
 * @param {string | null | undefined} value
 * @returns {string | null}
 */
export function decryptField(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new FieldEncryptionError("INVALID_VALUE", "Encrypted fields must be strings.");
  }
  if (value === "") return "";

  if (!isEncryptedField(value)) {
    if (value.startsWith(ENCRYPTED_FIELD_PREFIX)) {
      throw new FieldEncryptionError(
        "INVALID_CIPHERTEXT",
        "Value looks like v1 ciphertext but is malformed; refusing to treat it as plaintext.",
      );
    }
    // Pre-backfill plaintext row.
    return value;
  }

  const keys = readKeySet({ required: true });
  if (!keys) throw missingKeyError(); // unreachable with required:true, keeps TS/JS honest

  const [, ivB64, tagB64, ciphertextB64] = value.split(":");
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ciphertext = Buffer.from(ciphertextB64, "base64");

  for (const key of [keys.primary, ...keys.previous]) {
    try {
      const decipher = createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
      return plaintext;
    } catch {
      // Wrong key or tampered ciphertext — try the next rotation key.
    }
  }

  throw new FieldEncryptionError(
    "DECRYPT_FAILED",
    "Unable to decrypt sensitive field: authentication failed (wrong key or corrupted ciphertext).",
  );
}

/**
 * Decrypt for display when a failure should degrade to "not available"
 * instead of taking down the page. Logs only the error code — never the value.
 *
 * @param {string | null | undefined} value
 * @returns {string | null}
 */
export function decryptFieldOrNull(value) {
  try {
    return decryptField(value);
  } catch (error) {
    const code = error instanceof FieldEncryptionError ? error.code : "UNKNOWN";
    warnOnce(
      `decrypt-${code}`,
      `Unable to decrypt a sensitive field (${code}); displaying it as unavailable. Check PAYROLL_ENCRYPTION_KEY.`,
    );
    return null;
  }
}

/**
 * Fingerprint of the active key, for operator verification in logs/reports.
 * Safe to display: it is a truncated SHA-256 of the key, not the key itself.
 *
 * @param {Buffer} key
 * @returns {string}
 */
function fingerprint(key) {
  return createHash("sha256").update(key).digest("hex").slice(0, 8);
}

/**
 * Describe encryption configuration without exposing key material.
 *
 * @returns {{ configured: boolean, fingerprint: string | null, previousKeyCount: number, errorCode: string | null }}
 */
export function describeEncryption() {
  try {
    const keys = readKeySet({ required: false });
    if (!keys) return { configured: false, fingerprint: null, previousKeyCount: 0, errorCode: null };
    return {
      configured: true,
      fingerprint: fingerprint(keys.primary),
      previousKeyCount: keys.previous.length,
      errorCode: null,
    };
  } catch (error) {
    return {
      configured: false,
      fingerprint: null,
      previousKeyCount: 0,
      errorCode: error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
    };
  }
}

// ── Masking helpers ───────────────────────────────────────────────────────────
// Used by server components/actions before a value crosses to the browser.
// They accept plaintext (call decryptField first) and never return more than
// the authorised suffix.

/**
 * @param {string | null | undefined} value
 * @returns {string}
 */
function digitsOf(value) {
  return String(value ?? "").replace(/\D/g, "");
}

/**
 * Never let raw ciphertext leak into a masked label by accident. Display
 * helpers expect plaintext; if a caller forgot to decrypt, return "—".
 *
 * @param {string | null | undefined} value
 * @returns {boolean}
 */
function looksLikeCiphertext(value) {
  return typeof value === "string" && value.startsWith(ENCRYPTED_FIELD_PREFIX);
}

/**
 * Social Insurance Number for display: `••• ••• 123` (last three digits).
 * Matches the masking already used on the T4 / RL-1 pages.
 *
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function maskSin(value) {
  if (looksLikeCiphertext(value)) return "—";
  const digits = digitsOf(value);
  if (digits === "") return "—";
  if (digits.length < 3) return "•••";
  return `••• ••• ${digits.slice(-3)}`;
}

/**
 * Bank account number for display: `•••• 1234` (last four digits). Accounts
 * with four or fewer digits are fully hidden.
 *
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function maskAccount(value) {
  if (looksLikeCiphertext(value)) return "—";
  const digits = digitsOf(value);
  if (digits === "") return "—";
  if (digits.length <= 4) return "••••";
  return `•••• ${digits.slice(-4)}`;
}

/**
 * Last N digits, for callers that need a custom mask. Never returns more than
 * the requested number of characters.
 *
 * @param {string | null | undefined} value
 * @param {number} count
 * @returns {string}
 */
export function lastDigits(value, count) {
  if (looksLikeCiphertext(value)) return "";
  const digits = digitsOf(value);
  if (count <= 0) return "";
  return digits.slice(-count);
}
