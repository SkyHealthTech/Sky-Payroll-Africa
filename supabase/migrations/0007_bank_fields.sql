-- 0007_bank_fields.sql
-- Add direct-deposit (EFT) banking information to employees and organizations.
-- These fields are optional — EFT file generation will flag employees whose
-- bank info is missing rather than failing silently.

-- Employee bank account — used as the payee in each C-record of the EFT file
ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS eft_institution text,   -- CPA 3-digit institution number (e.g. '001' = BMO, '002' = Scotiabank)
  ADD COLUMN IF NOT EXISTS eft_transit     text,   -- 5-digit branch transit number
  ADD COLUMN IF NOT EXISTS eft_account     text;   -- account number (up to 12 digits, numeric)

-- Organization EFT originator info — used in the A-record (file header) and Z-record
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS eft_institution text,   -- employer's 3-digit institution number
  ADD COLUMN IF NOT EXISTS eft_transit     text,   -- employer's 5-digit transit number
  ADD COLUMN IF NOT EXISTS eft_account     text,   -- employer's account number
  ADD COLUMN IF NOT EXISTS eft_short_name  text;   -- up to 15 chars — appears on employee bank statements as sender name
