-- 0020_stripe_pad.sql
-- Store the employer's Stripe customer ID on the organization record.
-- Sky Wire creates the Stripe customer the first time it processes a payroll
-- collection debit via Stripe ACSS. Sky Payroll persists the returned cus_xxx
-- ID here so subsequent payroll runs can pass it back to Sky Wire — avoiding
-- duplicate Stripe customer creation for the same employer.

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;  -- Stripe cus_xxx for ACSS PAD debits

COMMENT ON COLUMN public.organizations.stripe_customer_id IS
  'Stripe Customer ID used for ACSS pre-authorized debit (PAD) payroll collection. '
  'Created by Sky Wire on first payroll run; cached here for reuse.';
