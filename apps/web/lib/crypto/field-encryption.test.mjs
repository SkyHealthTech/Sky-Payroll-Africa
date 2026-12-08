/**
 * Unit tests for the field-encryption core.
 *
 * Run with:  node --test lib/crypto/field-encryption.test.mjs
 *
 * These exercise the crypto/format/masking contract without a database or the
 * Next.js runtime. Keys below are deterministic test fixtures — never use a
 * fixed key anywhere real.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  FieldEncryptionError,
  decryptField,
  decryptFieldOrNull,
  describeEncryption,
  encryptField,
  isEncryptedField,
  lastDigits,
  maskAccount,
  maskSin,
  parseEncryptionKey,
  resetEncryptionKeyCache,
} from "./field-encryption-core.mjs";

const KEY_A = Buffer.alloc(32, 0x11).toString("base64");
const KEY_B = Buffer.alloc(32, 0x22).toString("base64");
const KEY_HEX = Buffer.alloc(32, 0x33).toString("hex");

const ORIGINAL_NODE_ENV = process.env.NODE_ENV;

function useKeys(primary, previous) {
  if (primary === undefined) delete process.env.PAYROLL_ENCRYPTION_KEY;
  else process.env.PAYROLL_ENCRYPTION_KEY = primary;
  if (previous === undefined) delete process.env.PAYROLL_ENCRYPTION_KEY_PREVIOUS;
  else process.env.PAYROLL_ENCRYPTION_KEY_PREVIOUS = previous;
  resetEncryptionKeyCache();
}

test.beforeEach(() => {
  process.env.NODE_ENV = "test";
  useKeys(KEY_A, undefined);
});

test.after(() => {
  if (ORIGINAL_NODE_ENV === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = ORIGINAL_NODE_ENV;
  useKeys(undefined, undefined);
});

test("round-trips a SIN with leading zeros", () => {
  const plaintext = "001234567";
  const ciphertext = encryptField(plaintext);
  assert.ok(ciphertext);
  assert.notEqual(ciphertext, plaintext);
  assert.equal(decryptField(ciphertext), plaintext);
});

test("round-trips unicode and long account strings", () => {
  const plaintext = "José-Ñandú — 123456789012";
  assert.equal(decryptField(encryptField(plaintext)), plaintext);
});

test("emits the versioned v1:iv:tag:ciphertext format", () => {
  const ciphertext = encryptField("123456789");
  assert.match(ciphertext, /^v1:[A-Za-z0-9+/]+={0,2}:[A-Za-z0-9+/]+={0,2}:[A-Za-z0-9+/]+={0,2}$/);
  const parts = ciphertext.split(":");
  assert.equal(parts.length, 4);
  assert.equal(parts[0], "v1");
  assert.equal(Buffer.from(parts[1], "base64").length, 12, "IV must be 96 bits");
  assert.equal(Buffer.from(parts[2], "base64").length, 16, "tag must be 128 bits");
  assert.ok(Buffer.from(parts[3], "base64").length > 0);
});

test("uses a fresh random IV for every encryption", () => {
  const first = encryptField("123456789");
  const second = encryptField("123456789");
  assert.notEqual(first, second);
  assert.equal(decryptField(first), decryptField(second));
});

test("encryption is idempotent (never double-encrypts)", () => {
  const once = encryptField("123456789");
  assert.equal(encryptField(once), once);
});

test("null, empty, and undefined normalize to null", () => {
  assert.equal(encryptField(null), null);
  assert.equal(encryptField(undefined), null);
  assert.equal(encryptField(""), null);
  assert.equal(decryptField(null), null);
  assert.equal(decryptField(""), "");
});

test("isEncryptedField distinguishes ciphertext from plaintext and malformed values", () => {
  const ciphertext = encryptField("001234567");
  assert.equal(isEncryptedField(ciphertext), true);
  assert.equal(isEncryptedField("001234567"), false);
  assert.equal(isEncryptedField("v1:not-a-ciphertext"), false);
  assert.equal(isEncryptedField("v1:AAAA:BBBB"), false);
  assert.equal(isEncryptedField(null), false);
  assert.equal(isEncryptedField(12345), false);
});

test("legacy plaintext reads pass through unchanged (pre-backfill compatibility)", () => {
  assert.equal(decryptField("001234567"), "001234567");
});

test("a malformed v1: value is rejected rather than returned as plaintext", () => {
  assert.throws(
    () => decryptField("v1:garbage"),
    (error) => error instanceof FieldEncryptionError && error.code === "INVALID_CIPHERTEXT",
  );
});

test("tampered ciphertext fails the GCM auth check", () => {
  const ciphertext = encryptField("123456789");
  const parts = ciphertext.split(":");
  // Flip one base64 character while keeping the value well-formed.
  const first = parts[3][0] === "A" ? "B" : "A";
  const tampered = [parts[0], parts[1], parts[2], first + parts[3].slice(1)].join(":");

  assert.ok(isEncryptedField(tampered), "tampered value should still look like ciphertext");
  assert.throws(
    () => decryptField(tampered),
    (error) => error instanceof FieldEncryptionError && error.code === "DECRYPT_FAILED",
  );
});

test("decrypting with the wrong key fails", () => {
  const ciphertext = encryptField("123456789");
  useKeys(KEY_B, undefined);
  assert.throws(
    () => decryptField(ciphertext),
    (error) => error instanceof FieldEncryptionError && error.code === "DECRYPT_FAILED",
  );
});

test("rotation: previous key still decrypts, new writes use the new key", () => {
  useKeys(KEY_A, undefined);
  const oldCiphertext = encryptField("001234567");

  useKeys(KEY_B, KEY_A);
  assert.equal(decryptField(oldCiphertext), "001234567");

  const newCiphertext = encryptField("001234567");
  assert.notEqual(newCiphertext, oldCiphertext);
  assert.equal(decryptField(newCiphertext), "001234567");

  // Once rotation has re-encrypted everything and the old key is removed,
  // old ciphertext is no longer readable.
  useKeys(KEY_B, undefined);
  assert.throws(
    () => decryptField(oldCiphertext),
    (error) => error instanceof FieldEncryptionError && error.code === "DECRYPT_FAILED",
  );
});

test("accepts a 64-character hex key", () => {
  useKeys(KEY_HEX, undefined);
  assert.equal(decryptField(encryptField("001234567")), "001234567");
  assert.equal(describeEncryption().configured, true);
});

test("rejects keys that are not exactly 32 bytes", () => {
  assert.throws(
    () => parseEncryptionKey(Buffer.alloc(16, 1).toString("base64")),
    (error) => error instanceof FieldEncryptionError && error.code === "INVALID_KEY",
  );
  assert.throws(
    () => parseEncryptionKey("not a key"),
    (error) => error instanceof FieldEncryptionError && error.code === "INVALID_KEY",
  );
});

test("production with no key fails closed on encrypt", () => {
  process.env.NODE_ENV = "production";
  useKeys(undefined, undefined);
  assert.throws(
    () => encryptField("123456789"),
    (error) => error instanceof FieldEncryptionError && error.code === "MISSING_KEY",
  );
});

test("ciphertext cannot be decrypted with no key configured (any environment)", () => {
  const ciphertext = encryptField("123456789");
  useKeys(undefined, undefined);
  assert.throws(
    () => decryptField(ciphertext),
    (error) => error instanceof FieldEncryptionError && error.code === "MISSING_KEY",
  );
  assert.equal(decryptFieldOrNull(ciphertext), null);
});

test("development with no key warns and stores plaintext (local-only fallback)", () => {
  process.env.NODE_ENV = "development";
  useKeys(undefined, undefined);
  assert.equal(encryptField("123456789"), "123456789");
});

test("describeEncryption exposes only a short fingerprint", () => {
  const description = describeEncryption();
  assert.equal(description.configured, true);
  assert.match(description.fingerprint ?? "", /^[0-9a-f]{8}$/);
  assert.ok(!JSON.stringify(description).includes(KEY_A));
});

test("maskSin shows only the last three digits", () => {
  assert.equal(maskSin("123456789"), "••• ••• 789");
  assert.equal(maskSin("123 456 789"), "••• ••• 789");
  assert.equal(maskSin("001234567"), "••• ••• 567");
  assert.equal(maskSin(null), "—");
  assert.equal(maskSin(""), "—");
  assert.equal(maskSin("12"), "•••");
});

test("maskAccount shows only the last four digits and fully hides short accounts", () => {
  assert.equal(maskAccount("123456789012"), "•••• 9012");
  assert.equal(maskAccount("0000001234"), "•••• 1234");
  assert.equal(maskAccount("1234"), "••••");
  assert.equal(maskAccount("123"), "••••");
  assert.equal(maskAccount(null), "—");
});

test("lastDigits never returns more digits than requested", () => {
  assert.equal(lastDigits("123456789", 3), "789");
  assert.equal(lastDigits("123", 4), "123");
  assert.equal(lastDigits("123456789", 0), "");
  assert.equal(lastDigits(null, 4), "");
});

test("masking helpers never render raw ciphertext", () => {
  const ciphertext = encryptField("123456789");
  assert.equal(maskSin(ciphertext), "—");
  assert.equal(maskAccount(ciphertext), "—");
  assert.equal(lastDigits(ciphertext, 4), "");
});
