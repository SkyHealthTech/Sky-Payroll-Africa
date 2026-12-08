/**
 * Typed facade over `field-encryption-core.mjs`.
 *
 * Server-only: the core uses `node:crypto` and the key must never reach the
 * browser bundle. Client components should only ever receive values that a
 * server component has already decrypted-and-masked (see `maskSin` /
 * `maskAccount`), never ciphertext or a key.
 */

import "server-only";

import {
  ENCRYPTED_FIELD_PREFIX,
  FieldEncryptionError,
  decryptField as decryptFieldCore,
  decryptFieldOrNull as decryptFieldOrNullCore,
  describeEncryption as describeEncryptionCore,
  encryptField as encryptFieldCore,
  isEncryptedField as isEncryptedFieldCore,
  lastDigits as lastDigitsCore,
  maskAccount as maskAccountCore,
  maskSin as maskSinCore,
  parseEncryptionKey as parseEncryptionKeyCore,
  resetEncryptionKeyCache as resetEncryptionKeyCacheCore,
} from "./field-encryption-core.mjs";

export { ENCRYPTED_FIELD_PREFIX, FieldEncryptionError };

export type FieldEncryptionErrorCode =
  | "MISSING_KEY"
  | "INVALID_KEY"
  | "INVALID_CIPHERTEXT"
  | "DECRYPT_FAILED"
  | "INVALID_VALUE";

export interface EncryptionDescription {
  configured: boolean;
  /** Truncated SHA-256 of the active key — safe to show, never the key itself. */
  fingerprint: string | null;
  /** Number of rotation keys still accepted for decryption. */
  previousKeyCount: number;
  errorCode: FieldEncryptionErrorCode | "UNKNOWN" | null;
}

/**
 * Encrypt a sensitive field for storage. `null`/empty become `null`; an
 * already-encrypted value is returned unchanged; a missing key throws in
 * production rather than storing plaintext.
 */
export function encryptField(value: string | null | undefined): string | null {
  return encryptFieldCore(value) as string | null;
}

/**
 * Decrypt a stored field. Legacy plaintext is returned as-is until the
 * backfill has run; ciphertext with no/wrong key throws.
 */
export function decryptField(value: string | null | undefined): string | null {
  return decryptFieldCore(value) as string | null;
}

/**
 * Decrypt for display, returning `null` instead of throwing on a key problem.
 * Logs the error code only (never the value).
 */
export function decryptFieldOrNull(value: string | null | undefined): string | null {
  return decryptFieldOrNullCore(value) as string | null;
}

/** True only for a well-formed `v1:iv:tag:ciphertext` value. */
export function isEncryptedField(value: unknown): boolean {
  return isEncryptedFieldCore(value);
}

/** Parse a base64/base64url/hex 32-byte key — used by tooling and tests. */
export function parseEncryptionKey(raw: string, source?: string): Buffer {
  return parseEncryptionKeyCore(raw, source) as Buffer;
}

/** Operator-facing key status; never returns key material. */
export function describeEncryption(): EncryptionDescription {
  return describeEncryptionCore() as EncryptionDescription;
}

/** Test-only: clear the process-local parsed-key cache. */
export function resetEncryptionKeyCache(): void {
  resetEncryptionKeyCacheCore();
}

/** `••• ••• 123` — last three digits of a SIN. */
export function maskSin(value: string | null | undefined): string {
  return maskSinCore(value);
}

/** `•••• 1234` — last four digits of a bank account. */
export function maskAccount(value: string | null | undefined): string {
  return maskAccountCore(value);
}

/** Last `count` digits, for custom masks. */
export function lastDigits(value: string | null | undefined, count: number): string {
  return lastDigitsCore(value, count);
}
