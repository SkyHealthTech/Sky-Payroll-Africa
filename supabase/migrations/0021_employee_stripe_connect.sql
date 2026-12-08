-- ═══════════════════════════════════════════════════════════
-- SKY PAYROLL — Employee Stripe Connect fields
-- Migration 0021
-- ═══════════════════════════════════════════════════════════
--
-- Stores the Stripe Connected Account ID for each employee
-- so Sky Payroll can pass it to Sky Wire when initiating
-- payroll disbursements via stripe.transfers.create().
--
-- Onboarding flow:
--   1. Admin clicks "Set up Stripe payouts" on employee edit page
--   2. Sky Wire creates a Stripe Express account + returns an onboarding URL
--   3. Employee completes Stripe onboarding (bank account, identity)
--   4. stripe_account_id is persisted here; future payroll runs use it
--   5. stripe_onboarding_status advances to 'active' via Stripe webhook

alter table employees
  add column if not exists stripe_account_id       text unique,
  add column if not exists stripe_onboarding_status text not null default 'not_started';
  -- 'not_started' | 'pending' | 'active' | 'restricted'
