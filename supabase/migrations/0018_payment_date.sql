-- 0018_payment_date.sql
-- Adds payment_date to pay_runs so admins can schedule disbursement
-- independently from the period end date. Also adds employer debit tracking.

ALTER TABLE public.pay_runs
  ADD COLUMN IF NOT EXISTS payment_date   date,          -- date funds are released to employees
  ADD COLUMN IF NOT EXISTS payment_status text           -- 'scheduled' | 'collecting' | 'collected' | 'disbursed'
    CHECK (payment_status IN ('scheduled','collecting','collected','disbursed'));

-- Track employer-side debit (pull from employer bank → holding account)
CREATE TABLE IF NOT EXISTS public.employer_debits (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     uuid        NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  pay_run_id          uuid        NOT NULL REFERENCES public.pay_runs(id) ON DELETE CASCADE,
  amount              numeric(12,2) NOT NULL,
  -- Employer bank details (snapshot at time of submission)
  bank_institution    text        NOT NULL,
  bank_transit        text        NOT NULL,
  bank_account        text        NOT NULL,
  status              text        NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','collected','failed')),
  skywire_debit_id    text,        -- reference from Sky Wire collection endpoint
  scheduled_date      date,        -- date to pull from employer
  collected_at        timestamptz,
  error_message       text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT employer_debits_pay_run_unique UNIQUE (pay_run_id)
);

ALTER TABLE public.employer_debits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "org members see own employer_debits"
  ON public.employer_debits FOR SELECT
  USING (public.is_org_member(organization_id));
