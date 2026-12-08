-- 0017_overtime.sql
-- Add overtime columns to pay_run_lines.
-- overtime_hours: the OT hours entered for this employee in the pay run.
-- overtime_gross: the dollar amount earned as overtime (OT hours × rate × multiplier).
-- Both default to 0 so existing rows are unaffected and the immutability
-- trigger on non-draft pay runs is not triggered retroactively.

alter table public.pay_run_lines
  add column if not exists overtime_hours numeric(6, 2) not null default 0,
  add column if not exists overtime_gross numeric(12, 2) not null default 0;

comment on column public.pay_run_lines.overtime_hours is
  'Hours worked beyond the standard period threshold (e.g. >44 hrs/week in ON)';
comment on column public.pay_run_lines.overtime_gross is
  'Overtime earnings: overtime_hours × hourly_rate × 1.5 (or configured multiplier)';
