-- Migration 0023: deduction overrides + extra deductions on pay_run_lines
-- Allows admins to manually override any calculated statutory deduction
-- (e.g. CPP already maxed at a prior employer) and add extra line items
-- (union dues, benefits premiums, garnishments, additional tax withholding).
-- All override columns are nullable — NULL means "use the calculated value".
-- The immutability trigger already blocks edits once the run leaves draft,
-- so no additional guard is needed here.

alter table public.pay_run_lines
  add column if not exists cpp_override           numeric(12, 2) default null,
  add column if not exists cpp2_override          numeric(12, 2) default null,
  add column if not exists ei_override            numeric(12, 2) default null,
  add column if not exists federal_tax_override   numeric(12, 2) default null,
  add column if not exists provincial_tax_override numeric(12, 2) default null,
  add column if not exists extra_deductions       numeric(12, 2) not null default 0,
  add column if not exists extra_deductions_note  text           default null,
  add column if not exists overtime_hours         numeric(6, 2)  not null default 0,
  add column if not exists overtime_gross         numeric(12, 2) not null default 0;

comment on column public.pay_run_lines.cpp_override is
  'When set, replaces the calculated CPP/QPP base deduction for this employee this period. Use when the employee already contributed the annual maximum at a prior employer.';

comment on column public.pay_run_lines.ei_override is
  'When set, replaces the calculated EI deduction. Use when the employee already hit the maximum insurable earnings at a prior employer.';

comment on column public.pay_run_lines.extra_deductions is
  'Additional deductions not captured by statutory calculations: union dues, group benefits premiums, garnishments, voluntary additional tax withholding, etc.';

comment on column public.pay_run_lines.extra_deductions_note is
  'Human-readable label for the extra_deductions amount, printed on pay stubs.';
