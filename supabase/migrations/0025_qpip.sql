-- Migration 0025 — Add QPIP columns to pay_run_lines
-- Quebec Parental Insurance Plan (RQAP) premiums — applies to Quebec employees only.
-- Existing rows default to 0.00; the payroll calculator will populate these for QC.
-- ---------------------------------------------------------------------

ALTER TABLE public.pay_run_lines
  ADD COLUMN IF NOT EXISTS qpip          numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS employer_qpip numeric(12,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.pay_run_lines.qpip          IS 'Employee QPIP (Quebec Parental Insurance Plan / RQAP) premium withheld — QC employees only';
COMMENT ON COLUMN public.pay_run_lines.employer_qpip IS 'Employer QPIP premium — QC employees only (1.4× employee premium)';
