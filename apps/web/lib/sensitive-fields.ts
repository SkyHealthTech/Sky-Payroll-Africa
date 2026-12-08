/**
 * Shared bridge between the database's `eft_*` column names and the
 * encryption helpers.
 *
 * Every write of bank details goes through `encryptBankColumns`; every read
 * uses `decryptBankColumnsStrict` (EFT file generation, disbursement — where a
 * failure must abort). Display paths mask/decrypt field-by-field where they
 * need a degraded "unavailable" value.
 */

import { decryptField, encryptField } from "./crypto/field-encryption";

/** Plaintext bank values used by the app / EFT file builder. */
export interface BankValues {
  institution: string | null;
  transit: string | null;
  account: string | null;
}

/** Ciphertext columns as stored on `employees` / `organizations`. */
export interface BankColumns {
  eft_institution: string | null;
  eft_transit: string | null;
  eft_account: string | null;
}

/** Encrypt a full set of bank values for storage. Blank values become null. */
export function encryptBankColumns(values: BankValues): BankColumns {
  return {
    eft_institution: encryptField(values.institution),
    eft_transit: encryptField(values.transit),
    eft_account: encryptField(values.account),
  };
}

/** Decrypt for money movement — throws if anything is unreadable. */
export function decryptBankColumnsStrict(row: BankColumns): BankValues {
  return {
    institution: decryptField(row.eft_institution),
    transit: decryptField(row.eft_transit),
    account: decryptField(row.eft_account),
  };
}
