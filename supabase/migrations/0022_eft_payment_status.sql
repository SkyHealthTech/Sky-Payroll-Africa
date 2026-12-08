-- 0022_eft_payment_status.sql
-- Adds 'eft_pending' to the pay_runs.payment_status CHECK constraint.
--
-- 'eft_pending' means the pay run has been confirmed and locked (status = 'paid')
-- but the employer must still download and upload the CPA 005 EFT file to their
-- bank portal before employees actually receive funds.
--
-- Also adds 'requires_verification' and 'debit_failed' which the disbursement
-- action already writes (were missing from the original constraint).

-- PostgreSQL doesn't support ALTER CONSTRAINT to change the check expression,
-- so we drop and recreate.

ALTER TABLE public.pay_runs
  DROP CONSTRAINT IF EXISTS pay_runs_payment_status_check;

ALTER TABLE public.pay_runs
  ADD CONSTRAINT pay_runs_payment_status_check
    CHECK (payment_status IN (
      'scheduled',
      'collecting',
      'requires_verification',   -- employer bank microdeposit verification pending
      'debit_failed',            -- employer bank pull failed
      'collected',
      'disbursed',
      'processing',              -- Sky Wire batch initiated, awaiting settlement
      'eft_pending'              -- EFT file ready; employer must upload to bank
    ));
