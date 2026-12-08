-- 0027_time_adjustments.sql
-- Time-entry adjustments referenced by the time page and /api/time/adjust.
-- Production already has these columns; this makes fresh databases match.

alter table public.time_entries
  add column if not exists adjusted_minutes integer,
  add column if not exists adjustment_note text,
  add column if not exists adjusted_by uuid references auth.users(id);

comment on column public.time_entries.adjusted_minutes is
  'Admin override for paid minutes; COALESCE(adjusted_minutes, total_minutes) is used by pay runs.';
comment on column public.time_entries.adjustment_note is
  'Mandatory explanation when an admin adjusts a time entry.';
comment on column public.time_entries.adjusted_by is
  'Auth user who made the adjustment.';
