# Field encryption for sensitive payroll data

Sky Payroll encrypts Social Insurance Numbers, employee and employer bank
account details, employer debit snapshots, and the CRA payroll account number
**in the application** before they reach the database. The database only stores
AES-256-GCM ciphertext; the key lives in the server environment.

This document covers the threat model, the fields covered, key setup, the
backfill, rotation, and what is deliberately still plaintext.

---

## 1. Why application-level encryption

Supabase Row Level Security keeps one organization's rows away from another
organization's users, but it does not protect against:

- a database dump / backup leak,
- a leaked `SUPABASE_SERVICE_ROLE_KEY` (which bypasses RLS),
- an over-broad dashboard/query access grant,
- someone reading the `employees` table in the Supabase SQL editor.

Encrypting before insert means all of those only expose ciphertext. Only the
Next.js server has `PAYROLL_ENCRYPTION_KEY`, so only the server can decrypt —
and only into responses for the roles allowed below.

**Not in scope:** a fully compromised application server (it holds the key
while running) and end-user device compromise. Key material must stay out of
the repository, logs, and client bundles.

---

## 2. Fields covered

| Table | Column | What it is | Written by | Decrypted for |
| --- | --- | --- | --- | --- |
| `employees` | `sin` | 9-digit Social Insurance Number | employee create/update | owner/admin edit form; T4/ROE PDFs; CRA XML |
| `employees` | `eft_institution` | Direct-deposit institution number | employee create/update | owner/admin edit form; EFT file; Sky Wire batch |
| `employees` | `eft_transit` | Direct-deposit transit number | employee create/update | owner/admin edit form; EFT file; Sky Wire batch |
| `employees` | `eft_account` | Direct-deposit account number | employee create/update | owner/admin edit form; EFT file; Sky Wire batch |
| `organizations` | `eft_institution` | Employer EFT originator institution | Settings → Direct deposit | owner/admin settings; EFT file; employer debit |
| `organizations` | `eft_transit` | Employer EFT originator transit | Settings → Direct deposit | owner/admin settings; EFT file; employer debit |
| `organizations` | `eft_account` | Employer EFT originator account | Settings → Direct deposit | owner/admin settings; EFT file; employer debit |
| `organizations` | `cra_payroll_account` | CRA payroll program account (`123456789 RP0001`) | Settings → CRA account | settings; remittances; PD7A PDF |
| `employer_debits` | `bank_institution` | Snapshot of employer bank at debit time | `sendPayroll` | never (encrypted audit snapshot) |
| `employer_debits` | `bank_transit` | Snapshot of employer bank at debit time | `sendPayroll` | never (encrypted audit snapshot) |
| `employer_debits` | `bank_account` | Snapshot of employer bank at debit time | `sendPayroll` | never (encrypted audit snapshot) |

The columns remain `text`; ciphertext is longer than the plaintext and needs no
schema change. Migration `0026_field_encryption.sql` documents this on each
column and adds `NOT VALID` check constraints so any *new* write that forgets
to encrypt fails closed at the database.

### What is **not** encrypted (and why)

| Data | Status | Reason |
| --- | --- | --- |
| Employee first/last name, email, `address1`, `address2`, province, start/end dates | plaintext | Needed for payroll/T4/ROE rendering and list/search; **PII remaining at rest — future phase** |
| Pay rates, hours, salary, gross/net/tax amounts, TD1 claim amounts | plaintext | Payroll calculations and reporting; not identifiers/credentials |
| Organization name, legal name, address | plaintext | Business identity, printed on T4/ROE |
| `organizations.eft_short_name` | plaintext | Sender name printed on employee bank statements — not personal data |
| `organizations.cra_business_number` | plaintext | Public business identifier (not personal information); app does not currently write it |
| `organizations.skywire_api_key` | plaintext | Third-party API credential (secret, but not employee PII). Consider a secrets manager / vault in a later phase |
| `stripe_customer_id`, `stripe_account_id`, subscription IDs | plaintext | Opaque Stripe identifiers, not bank/SIN data |
| `td1_forms` | plaintext | Tax-credit amounts are financial data, but were outside this change's scope (no SIN/bank fields) |

## 3. Ciphertext format and algorithm

```
v1:<iv base64>:<tag base64>:<ciphertext base64>
```

- Algorithm: AES-256-GCM, 96-bit random IV per value, 128-bit auth tag.
- Encoding: UTF-8 plaintext, standard base64 components.
- Prefix `v1` is the format version. A future algorithm/format change can add
  `v2` without guessing at old values.
- Encryption is idempotent: a value that already looks like a well-formed
  `v1:` ciphertext is returned unchanged, so writes and backfill re-runs can
  never double-encrypt.
- Tampering or a wrong key fails the GCM auth check (throws
  `FieldEncryptionError` with code `DECRYPT_FAILED`); it never returns garbage.
- A malformed `v1:` value is treated as corrupt, **not** as plaintext.

Implementation: `apps/web/lib/crypto/field-encryption-core.mjs` (plain ESM,
`node:crypto`, shared by the app and the backfill script) with a typed facade in
`apps/web/lib/crypto/field-encryption.ts`.

## 4. Key configuration

| Variable | Required | Notes |
| --- | --- | --- |
| `PAYROLL_ENCRYPTION_KEY` | yes | 32 bytes. Base64 (43–44 chars), base64url, or 64-char hex. `base64:` / `hex:` prefixes also accepted. |
| `PAYROLL_ENCRYPTION_KEY_PREVIOUS` | only during rotation | Comma-separated old key(s), tried for decryption after the current key. |

Generate a key per environment:

```bash
openssl rand -base64 32
```

or with Node:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Add it to `apps/web/.env.local` for local development, and to the Vercel
project's environment variables for preview/production. Different keys per
environment; never reuse production material locally.

**Never** put the key in a `NEXT_PUBLIC_*` variable, a migration, a commit, a
log line, or a support ticket. Render/Vercel env vars are the intended store.

### Fail-closed behavior

| Situation | Behavior |
| --- | --- |
| Production, no/invalid key, write | Throws → the server action returns an error; **nothing is written** |
| Production, no/invalid key, read ciphertext | Throws → EFT/T4/ROE generation aborts with a generic error; display paths degrade to “Unavailable” |
| Development/test, no key, write | Warns once and stores plaintext (so local UI work is possible without a key). Never use with real data. |
| Any environment, plaintext legacy value read | Returned as-is until the backfill runs; writes after this change always encrypt |
| Ciphertext with the wrong key | `DECRYPT_FAILED` — never falls back to a plaintext read |

## 5. Access control

Encryption is paired with role checks (`apps/web/lib/sensitive-access.ts`):

| Role | Full SIN | Full bank account | T4/ROE PDF | CRA XML |
| --- | --- | --- | --- | --- |
| owner / admin | yes | yes | yes (any employee) | yes |
| bookkeeper | no — masked only | no — last 4 only | no (403) | no (403) |
| employee | own record only | no — masked | own record only | no |

- Employee edit form: owner/admin get decrypted inputs; bookkeepers and
  employees see `SIN on file: ••• ••• 123` / `Account on file: •••• 1234` with no inputs.
- Bank account is masked to the last four digits; SIN to the last three
  (matching the existing T4/RL-1 display convention).
- A role that cannot read a field also cannot overwrite it: `updateEmployee`
  omits sensitive columns unless the caller is owner/admin **and** the form
  rendered decrypted values (`sensitive_present=1`). This prevents a
  decryption failure from blanking a record on save.
- RLS is unchanged (this change does not weaken or replace it). Any member who
  queries Supabase directly with their own JWT receives ciphertext only.

## 6. Backfill existing plaintext rows

Script: `apps/web/scripts/backfill-field-encryption.mjs` (Node ≥ 18; no build
step, imports the same crypto core as the app).

It reads with the service-role key, verifies each encryption by decrypting it
in memory before writing, and reports per-table/column counts. It never prints
a field value. Tables that do not exist are skipped with a warning.

```bash
# from the repo root — dry run (default; no writes)
node apps/web/scripts/backfill-field-encryption.mjs

# write
node apps/web/scripts/backfill-field-encryption.mjs --apply

# limit to one table
node apps/web/scripts/backfill-field-encryption.mjs --only=employees --apply
```

Environment: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`PAYROLL_ENCRYPTION_KEY`. By default the script loads `apps/web/.env.local`;
real environment variables win over file values. `--env=PATH` points at a
different file, `--batch=500` controls page size, `--help` lists options.

Output counters per column:

- `Scanned` — non-null/non-empty values inspected
- `Empty` — null/empty (left alone)
- `Already` — valid `v1:` ciphertext (skipped)
- `Encrypted` — newly encrypted (or `To encrypt` in dry-run)
- `Re-encrypted` — rewritten under the current key during rotation
- `Failed` — encryption/verification/PATCH failures (exit code 1; re-run after fixing)

The script is idempotent: a second `--apply` reports `0` encrypted and writes
nothing.

### Recommended deployment order

1. Generate `PAYROLL_ENCRYPTION_KEY` and add it to the deployment environment.
2. Deploy the application code.
3. Apply `supabase/migrations/0026_field_encryption.sql` (comments + `NOT VALID`
   constraints — safe before or after the backfill, but not before the code
   deploy, because the old code writes plaintext).
4. Run the backfill dry-run, then `--apply`.
5. Optionally validate the constraints (SQL at the bottom of 0026) to prove no
   plaintext remains.
6. Rotate the key if it was ever exposed during setup.

## 7. Key rotation

Rotation is online: old ciphertext stays readable through
`PAYROLL_ENCRYPTION_KEY_PREVIOUS` while rows are re-encrypted.

1. Generate a new key: `openssl rand -base64 32`.
2. Set `PAYROLL_ENCRYPTION_KEY_PREVIOUS=<old key>` and
   `PAYROLL_ENCRYPTION_KEY=<new key>` in the environment; redeploy/restart.
3. Verify reads still work (open Settings → Direct deposit as owner, open a T4).
4. Re-encrypt every value under the new key:

   ```bash
   node apps/web/scripts/backfill-field-encryption.mjs --reencrypt
   node apps/web/scripts/backfill-field-encryption.mjs --reencrypt --apply
   ```

   The dry-run reports what will be re-encrypted; `--apply` rewrites and
   verifies each value. Any `Failed` row means stop and investigate.
5. Once the script reports no failures, remove
   `PAYROLL_ENCRYPTION_KEY_PREVIOUS` and redeploy. Old ciphertext is no longer
   readable, which is the point of rotation.
6. Re-run the dry-run once more: it should report `0` to encrypt and `0`
   failures.

**If the key is lost** (not just rotated), existing ciphertext cannot be
recovered. Restore from a backup made before encryption, or re-collect the
affected SIN/bank details from employees/employers. Never delete the key
without completing a rotation.

## 8. Verification

Unit tests (crypto format, round-trip, tamper detection, wrong key, rotation,
masking, fail-closed behavior):

```bash
cd apps/web
node lib/crypto/field-encryption.test.mjs
# or: npm run test:encryption
```

Note: use the direct command rather than `node --test` if your environment
restricts child processes; the test file runs the same assertions in-process.

Database checks after the backfill:

```sql
-- Should return 0 on every table.
select count(*) from public.employees
 where (sin             is not null and sin             not like 'v1:%')
    or (eft_institution is not null and eft_institution not like 'v1:%')
    or (eft_transit     is not null and eft_transit     not like 'v1:%')
    or (eft_account     is not null and eft_account     not like 'v1:%');
```

Then `validate constraint` (statements at the end of migration 0026) proves the
invariant to PostgreSQL and lets the planner trust it going forward.

## 9. Operational notes

- **Never log sensitive values.** Error paths log only `FieldEncryptionError.code`
  plus a table/row id. Do not add `console.log(value)` around these fields.
- **Searching/sorting** encrypted columns is not possible in SQL; query by id
  or decrypt in the app. Masked last-4 display is derived after decryption on
  the server.
- **Exports:** EFT files, T4/ROE PDFs, and the CRA XML are the only outputs that
  contain full values. They are generated server-side and restricted as above;
  treat the downloaded files as sensitive.
- **Local dev:** without a key, writes warn and store plaintext. Set a
  throwaway key in `.env.local` if you are testing real-looking data.
- **Rollback:** dropping the `*_encrypted_chk` constraints and removing the env
  var returns writes to the old plaintext behavior — do **not** do this in
  production. Decryption of already-encrypted rows still requires the key.
