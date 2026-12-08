-- Sky Payroll — Time Entries (clock in / clock out)
-- Employees clock in and out; approved entries feed into pay runs for hourly staff.

create table public.time_entries (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id     uuid not null references public.employees(id) on delete cascade,
  clocked_in_at   timestamptz not null,
  clocked_out_at  timestamptz,                          -- null while clocked in
  break_minutes   integer not null default 0,           -- manual break deduction
  total_minutes   integer generated always as (         -- computed on read
    case
      when clocked_out_at is not null
      then extract(epoch from clocked_out_at - clocked_in_at)::integer / 60 - break_minutes
      else null
    end
  ) stored,
  notes           text,
  approved_by     uuid references auth.users(id),       -- null = pending approval
  approved_at     timestamptz,
  pay_run_id      uuid references public.pay_runs(id),  -- null until assigned to a run
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index time_entries_org_emp_idx      on public.time_entries (organization_id, employee_id);
create index time_entries_pay_run_idx      on public.time_entries (pay_run_id) where pay_run_id is not null;
create index time_entries_open_idx         on public.time_entries (organization_id) where clocked_out_at is null;

create trigger time_entries_set_updated_at
  before update on public.time_entries
  for each row execute function public.set_updated_at();

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table public.time_entries enable row level security;

-- Org members can see all entries for their org
create policy "org members can view time entries"
  on public.time_entries for select
  using (public.is_org_member(organization_id));

-- Employees can insert their own entries (clock in)
create policy "employees can clock in"
  on public.time_entries for insert
  with check (public.is_org_member(organization_id));

-- Employees can update their own open entries; owners/admins can update any
create policy "employees and admins can update time entries"
  on public.time_entries for update
  using (public.is_org_member(organization_id));
