-- Phase 3, part 2: per-organization CRA remitter type. Sky Coin Payroll is
-- going multi-org, and different employers are on different CRA
-- remittance schedules based on average monthly withholding (AMWA) --
-- treating everyone as a "regular" monthly remitter (0005) only works for
-- the smallest employers. See:
-- https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/remitting-source-deductions/how-when-remit-due-dates.html

alter table public.organizations
  add column remitter_type text not null default 'regular'
    check (remitter_type in ('regular', 'threshold_1', 'threshold_2'));

comment on column public.organizations.remitter_type is
  'CRA-assigned remittance frequency based on average monthly withholding (AMWA) two calendar years prior: regular (under $25,000/mo, monthly), threshold_1 ($25,000-$99,999.99/mo, twice monthly), threshold_2 ($100,000+/mo, up to 4x monthly). CRA determines and notifies employers of this directly -- Sky Coin Payroll does not calculate AMWA itself. Defaults to regular, which is also CRA''s default for a new employer with no withholding history yet.';

-- Widen remittances from "one row per calendar month" to "one row per CRA
-- remittance period" -- a threshold_1/2 organization has more than one
-- remittance period inside a single calendar month. period_month is kept
-- as the month a period falls in, for grouping/display.
alter table public.remittances
  add column period_start date,
  add column period_end date;

update public.remittances
  set period_start = period_month,
      period_end = (period_month + interval '1 month' - interval '1 day')::date
  where period_start is null;

alter table public.remittances
  alter column period_start set not null,
  alter column period_end set not null;

-- Drop whatever the old organization_id+period_month uniqueness constraint
-- was actually named (Postgres auto-names it; looked up rather than
-- hardcoded so this doesn't break if it differs from the expected default)
-- and replace it with one keyed on the actual period.
do $$
declare
  cname text;
begin
  select conname into cname
  from pg_constraint
  where conrelid = 'public.remittances'::regclass
    and contype = 'u'
    and pg_get_constraintdef(oid) ilike '%period_month%';

  if cname is not null then
    execute format('alter table public.remittances drop constraint %I', cname);
  end if;
end $$;

alter table public.remittances
  add constraint remittances_org_period_key unique (organization_id, period_start, period_end);
