-- 0009_remittance_breakdown_cra_bn.sql
--
-- Two improvements to the CRA remittance flow:
--
-- 1. Break down amount_owed into its components. The PD7A (Statement of
--    Account for Current Source Deductions) that CRA sends every month has
--    five separate lines, and employers who remit through CRA My Business
--    Account or their bank's CRA tax-payment form need to enter the total
--    of all of them, but understanding the split is useful for reconciliation.
--    We store them separately so the UI can show the breakdown, even though
--    the remittance itself is always the sum.
--
--    Components:
--      employee_cpp  — employee share of CPP (and QPP in QC)
--      employee_cpp2 — employee share of CPP2
--      employer_cpp  — employer's matching CPP contribution
--      employer_cpp2 — employer's matching CPP2 contribution
--      employee_ei   — employee EI premiums withheld
--      employer_ei   — employer EI premium (employee EI × 1.4)
--      income_tax    — federal + provincial income tax withheld from employees
--
-- 2. Add cra_payroll_account to organizations. This is the 15-character CRA
--    Business Number + program account identifier (e.g. "123456789 RP0001").
--    It appears on every PD7A and is what the bank or CRA My Business Account
--    requires when making the remittance. Stored as text so leading zeros and
--    spaces are preserved exactly as CRA issues them.

ALTER TABLE public.remittances
  ADD COLUMN IF NOT EXISTS employee_cpp  numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS employee_cpp2 numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS employer_cpp  numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS employer_cpp2 numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS employee_ei   numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS employer_ei   numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS income_tax    numeric(12, 2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.remittances.employee_cpp  IS 'Employee CPP/QPP contributions withheld — matches T4 Box 16/17 sum for the period.';
COMMENT ON COLUMN public.remittances.employee_cpp2 IS 'Employee CPP2/QPP2 contributions withheld — matches T4 Box 16A sum for the period.';
COMMENT ON COLUMN public.remittances.employer_cpp  IS 'Employer CPP/QPP matching contribution — equals employee_cpp in most cases.';
COMMENT ON COLUMN public.remittances.employer_cpp2 IS 'Employer CPP2/QPP2 matching contribution.';
COMMENT ON COLUMN public.remittances.employee_ei   IS 'Employee EI premiums withheld — matches T4 Box 18 sum for the period.';
COMMENT ON COLUMN public.remittances.employer_ei   IS 'Employer EI premium — employee_ei × 1.4 (or reduced factor if employer has approved reduced rate).';
COMMENT ON COLUMN public.remittances.income_tax    IS 'Federal + provincial income tax withheld from employees — matches T4 Box 22 sum for the period.';

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS cra_payroll_account text;

COMMENT ON COLUMN public.organizations.cra_payroll_account IS
  'CRA payroll program account number, format "123456789 RP0001". Appears on PD7A remittance slips and is required when remitting via bank or CRA My Business Account.';
