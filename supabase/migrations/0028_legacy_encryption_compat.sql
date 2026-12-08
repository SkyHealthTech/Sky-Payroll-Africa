-- 0028_legacy_encryption_compat.sql
-- Migration 0026 added NOT VALID ciphertext checks. NOT VALID still evaluates
-- on UPDATE, so rows that contain legacy plaintext EFT/CRA values cannot be
-- updated at all — including billing/plan columns. That is currently blocking
-- Stripe subscription reconciliation.
--
-- Allow the legacy plaintext formats temporarily so existing rows can be
-- updated. New app writes still encrypt (v1:). Run the encryption backfill,
-- then restore strict constraints by removing the plaintext alternatives.

alter table public.organizations drop constraint if exists organizations_eft_institution_encrypted_chk;
alter table public.organizations drop constraint if exists organizations_eft_transit_encrypted_chk;
alter table public.organizations drop constraint if exists organizations_eft_account_encrypted_chk;
alter table public.organizations drop constraint if exists organizations_cra_payroll_account_encrypted_chk;

alter table public.organizations
  add constraint organizations_eft_institution_encrypted_chk
    check (eft_institution is null or eft_institution like 'v1:%' or eft_institution ~ '^[0-9]{3}$') not valid,
  add constraint organizations_eft_transit_encrypted_chk
    check (eft_transit is null or eft_transit like 'v1:%' or eft_transit ~ '^[0-9]{5}$') not valid,
  add constraint organizations_eft_account_encrypted_chk
    check (eft_account is null or eft_account like 'v1:%' or eft_account ~ '^[0-9]{1,12}$') not valid,
  add constraint organizations_cra_payroll_account_encrypted_chk
    check (cra_payroll_account is null or cra_payroll_account like 'v1:%' or cra_payroll_account ~ '^[0-9]{9}[A-Z]{2}[0-9]{4}$') not valid;

alter table public.employees drop constraint if exists employees_eft_institution_encrypted_chk;
alter table public.employees drop constraint if exists employees_eft_transit_encrypted_chk;
alter table public.employees drop constraint if exists employees_eft_account_encrypted_chk;

alter table public.employees
  add constraint employees_eft_institution_encrypted_chk
    check (eft_institution is null or eft_institution like 'v1:%' or eft_institution ~ '^[0-9]{3}$') not valid,
  add constraint employees_eft_transit_encrypted_chk
    check (eft_transit is null or eft_transit like 'v1:%' or eft_transit ~ '^[0-9]{5}$') not valid,
  add constraint employees_eft_account_encrypted_chk
    check (eft_account is null or eft_account like 'v1:%' or eft_account ~ '^[0-9]{1,12}$') not valid;

notify pgrst, 'reload schema';
