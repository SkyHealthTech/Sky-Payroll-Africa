-- Migration 0024: add stripe_pi_id to employer_debits
-- Needed so the Stripe webhook can look up employer debit records
-- by PaymentIntent ID and update their status when ACSS PAD settles.

ALTER TABLE public.employer_debits
  ADD COLUMN IF NOT EXISTS stripe_pi_id text;

CREATE INDEX IF NOT EXISTS employer_debits_stripe_pi_idx
  ON public.employer_debits (stripe_pi_id)
  WHERE stripe_pi_id IS NOT NULL;
