-- 0026_field_encryption.sql
--
-- Application-level encryption for PIPEDA-sensitive payroll fields.
--
-- SINs, employee/employer bank account details, employer debit snapshots and
-- the CRA payroll account number used to be stored as plaintext. The
-- application now encrypts them with AES-256-GCM before writing:
--
--     v1:<iv base64>:<tag base64>:<ciphertext base64>
--
-- The 32-byte key lives only in the server environment
-- (`PAYROLL_ENCRYPTION_KEY`) and never in the database, so this is not
-- pgcrypto: a database dump or a leaked service-role key does not expose the
-- values without the application key.
--
-- Columns stay `text` (ciphertext fits; no destructive schema change).
--
-- Deployment order
--   1. Deploy the app with PAYROLL_ENCRYPTION_KEY set.
--   2. Apply this migration (comments + NOT VALID checks).
--   3. Run the backfill:  node apps/web/scripts/backfill-field-encryption.mjs
--                         node apps/web/scripts/backfill-field-encryption.mjs --apply
--   4. Optionally VALIDATE the constraints (see bottom) once every row is
--      encrypted.
--
-- The CHECK constraints are NOT VALID so existing plaintext rows do not block
-- the migration. They still apply to every INSERT/UPDATE, so a code path that
-- forgets to encrypt fails closed instead of silently writing plaintext.
--
-- Rotation: put the old key in PAYROLL_ENCRYPTION_KEY_PREVIOUS, set the new
-- key in PAYROLL_ENCRYPTION_KEY, then run the backfill with --reencrypt
-- --apply. See docs/field-encryption.md.

-- ---------------------------------------------------------------------------
-- Document the at-rest encryption on each sensitive column.
-- ---------------------------------------------------------------------------

COMMENT ON COLUMN public.employees.sin IS
  'PIPEDA-sensitive. AES-256-GCM ciphertext (v1:iv:tag:ciphertext) written by the app; never plaintext. Decrypted only for owner/admin (and the employee''s own T4/ROE). See docs/field-encryption.md.';
COMMENT ON COLUMN public.employees.eft_institution IS
  'Encrypted at rest (AES-256-GCM, v1: prefix). Employee direct-deposit institution number. See docs/field-encryption.md.';
COMMENT ON COLUMN public.employees.eft_transit IS
  'Encrypted at rest (AES-256-GCM, v1: prefix). Employee direct-deposit transit number. See docs/field-encryption.md.';
COMMENT ON COLUMN public.employees.eft_account IS
  'Encrypted at rest (AES-256-GCM, v1: prefix). Employee direct-deposit account number; only last 4 digits are displayed. See docs/field-encryption.md.';

COMMENT ON COLUMN public.organizations.eft_institution IS
  'Encrypted at rest (AES-256-GCM, v1: prefix). Employer EFT originator institution number. See docs/field-encryption.md.';
COMMENT ON COLUMN public.organizations.eft_transit IS
  'Encrypted at rest (AES-256-GCM, v1: prefix). Employer EFT originator transit number. See docs/field-encryption.md.';
COMMENT ON COLUMN public.organizations.eft_account IS
  'Encrypted at rest (AES-256-GCM, v1: prefix). Employer EFT originator account number. See docs/field-encryption.md.';
COMMENT ON COLUMN public.organizations.cra_payroll_account IS
  'Encrypted at rest (AES-256-GCM, v1: prefix). CRA payroll program account (BN + RPxxxx). See docs/field-encryption.md.';

COMMENT ON COLUMN public.employer_debits.bank_institution IS
  'Encrypted at rest (AES-256-GCM, v1: prefix). Snapshot of the employer institution number for this debit. See docs/field-encryption.md.';
COMMENT ON COLUMN public.employer_debits.bank_transit IS
  'Encrypted at rest (AES-256-GCM, v1: prefix). Snapshot of the employer transit number for this debit. See docs/field-encryption.md.';
COMMENT ON COLUMN public.employer_debits.bank_account IS
  'Encrypted at rest (AES-256-GCM, v1: prefix). Snapshot of the employer account number for this debit. See docs/field-encryption.md.';

COMMENT ON COLUMN public.organizations.cra_business_number IS
  'Public business identifier (CRA BN). Not encrypted and not written by the current app; business numbers are not personal information.';

-- ---------------------------------------------------------------------------
-- Enforce ciphertext for all new writes. NOT VALID = no scan, no validation of
-- existing rows, no rewrite — safe to apply before the backfill.
-- Re-runnable: duplicate constraints are ignored.
-- ---------------------------------------------------------------------------

DO $chk$
BEGIN
  ALTER TABLE public.employees
    ADD CONSTRAINT employees_sin_encrypted_chk
    CHECK (sin IS NULL OR sin LIKE 'v1:%') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$chk$;

DO $chk$
BEGIN
  ALTER TABLE public.employees
    ADD CONSTRAINT employees_eft_institution_encrypted_chk
    CHECK (eft_institution IS NULL OR eft_institution LIKE 'v1:%') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$chk$;

DO $chk$
BEGIN
  ALTER TABLE public.employees
    ADD CONSTRAINT employees_eft_transit_encrypted_chk
    CHECK (eft_transit IS NULL OR eft_transit LIKE 'v1:%') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$chk$;

DO $chk$
BEGIN
  ALTER TABLE public.employees
    ADD CONSTRAINT employees_eft_account_encrypted_chk
    CHECK (eft_account IS NULL OR eft_account LIKE 'v1:%') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$chk$;

DO $chk$
BEGIN
  ALTER TABLE public.organizations
    ADD CONSTRAINT organizations_eft_institution_encrypted_chk
    CHECK (eft_institution IS NULL OR eft_institution LIKE 'v1:%') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$chk$;

DO $chk$
BEGIN
  ALTER TABLE public.organizations
    ADD CONSTRAINT organizations_eft_transit_encrypted_chk
    CHECK (eft_transit IS NULL OR eft_transit LIKE 'v1:%') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$chk$;

DO $chk$
BEGIN
  ALTER TABLE public.organizations
    ADD CONSTRAINT organizations_eft_account_encrypted_chk
    CHECK (eft_account IS NULL OR eft_account LIKE 'v1:%') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$chk$;

DO $chk$
BEGIN
  ALTER TABLE public.organizations
    ADD CONSTRAINT organizations_cra_payroll_account_encrypted_chk
    CHECK (cra_payroll_account IS NULL OR cra_payroll_account LIKE 'v1:%') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$chk$;

DO $chk$
BEGIN
  ALTER TABLE public.employer_debits
    ADD CONSTRAINT employer_debits_bank_institution_encrypted_chk
    CHECK (bank_institution IS NULL OR bank_institution LIKE 'v1:%') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$chk$;

DO $chk$
BEGIN
  ALTER TABLE public.employer_debits
    ADD CONSTRAINT employer_debits_bank_transit_encrypted_chk
    CHECK (bank_transit IS NULL OR bank_transit LIKE 'v1:%') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$chk$;

DO $chk$
BEGIN
  ALTER TABLE public.employer_debits
    ADD CONSTRAINT employer_debits_bank_account_encrypted_chk
    CHECK (bank_account IS NULL OR bank_account LIKE 'v1:%') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$chk$;

-- ---------------------------------------------------------------------------
-- After the backfill has encrypted every row, confirm and then validate the
-- constraints (which scans the tables and proves no plaintext remains):
--
--   select count(*) from public.employees
--    where (sin               is not null and sin               not like 'v1:%')
--       or (eft_institution   is not null and eft_institution   not like 'v1:%')
--       or (eft_transit       is not null and eft_transit       not like 'v1:%')
--       or (eft_account       is not null and eft_account       not like 'v1:%');
--   -- must be 0 (repeat for organizations / employer_debits)
--
--   alter table public.employees       validate constraint employees_sin_encrypted_chk;
--   alter table public.employees       validate constraint employees_eft_institution_encrypted_chk;
--   alter table public.employees       validate constraint employees_eft_transit_encrypted_chk;
--   alter table public.employees       validate constraint employees_eft_account_encrypted_chk;
--   alter table public.organizations   validate constraint organizations_eft_institution_encrypted_chk;
--   alter table public.organizations   validate constraint organizations_eft_transit_encrypted_chk;
--   alter table public.organizations   validate constraint organizations_eft_account_encrypted_chk;
--   alter table public.organizations   validate constraint organizations_cra_payroll_account_encrypted_chk;
--   alter table public.employer_debits validate constraint employer_debits_bank_institution_encrypted_chk;
--   alter table public.employer_debits validate constraint employer_debits_bank_transit_encrypted_chk;
--   alter table public.employer_debits validate constraint employer_debits_bank_account_encrypted_chk;
-- ---------------------------------------------------------------------------
