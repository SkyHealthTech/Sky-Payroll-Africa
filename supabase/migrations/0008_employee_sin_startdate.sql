-- 0008_employee_sin_startdate.sql
-- Add Social Insurance Number (SIN) and employment start date to employees.
-- SIN is required on T4 slips (CRA Box 12) and Records of Employment (Block 2).
-- start_date (first day worked) is required on ROE (Block 3).
--
-- SIN is stored as text (not numeric) to preserve leading zeros.
-- It should be treated as sensitive PII — encrypt at rest via Supabase vault
-- before going to production if your threat model warrants it.

ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS sin        text,         -- Social Insurance Number, 9 digits, no dashes
  ADD COLUMN IF NOT EXISTS start_date date,         -- First day worked (Block 3 on ROE)
  ADD COLUMN IF NOT EXISTS address1   text,         -- Street address (for T4 employee copy)
  ADD COLUMN IF NOT EXISTS address2   text,         -- City, Province, Postal (for T4 employee copy)
  ADD COLUMN IF NOT EXISTS end_date   date;         -- Last day worked (populated when issuing ROE)
