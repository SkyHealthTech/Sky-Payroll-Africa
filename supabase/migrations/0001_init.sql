-- Sky Coin Payroll — Phase 0 schema
-- Multi-tenant core: organizations, memberships, employees, pay schedules,
-- tax table versions, pay runs and their (immutable-once-approved) lines.
--
-- No money movement tables yet (bank_accounts, payment_transactions,
-- remittances, t4_filings) — those arrive with their own phases. This
-- migration is deliberately just "can we calculate and record a payroll
-- correctly, for the right tenant, with no way to fake history."

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- organizations (the tenant)
-- ---------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text,
  cra_business_number text,
  address text,
  default_province text not null default 'ON',
  pay_frequency text not null default 'biweekly'
    check (pay_frequency in ('weekly', 'biweekly', 'semimonthly', 'monthly')),
  vacation_rate numeric(5, 2) not null default 4.00,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger organizations_set_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- memberships (who can act on behalf of which organization, and how)
-- ---------------------------------------------------------------------
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'bookkeeper', 'employee')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create index memberships_user_id_idx on public.memberships(user_id);
create index memberships_organization_id_idx on public.memberships(organization_id);

-- ---------------------------------------------------------------------
-- employees
-- ---------------------------------------------------------------------
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  -- Set once the employee has their own self-serve login (Phase 2). Null until then.
  user_id uuid references auth.users(id) on delete set null,
  first_name text not null,
  last_name text not null,
  email text,
  province text not null,
  pay_type text not null check (pay_type in ('hourly', 'salary')),
  hourly_rate numeric(10, 2) not null default 0,
  hours_per_period numeric(6, 2) not null default 0,
  annual_salary numeric(12, 2) not null default 0,
  claims_bpa_only boolean not null default true,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index employees_organization_id_idx on public.employees(organization_id);

create trigger employees_set_updated_at
  before update on public.employees
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- tax_table_versions — data, not code. One row per (year, jurisdiction_scope).
-- jurisdiction_scope is 'CA' for now (one JSON blob covers federal + every
-- province/territory); kept as a column rather than assumed so a future
-- non-Canadian jurisdiction doesn't require a schema change.
-- ---------------------------------------------------------------------
create table public.tax_table_versions (
  id uuid primary key default gen_random_uuid(),
  year text not null,
  jurisdiction_scope text not null default 'CA',
  data jsonb not null,
  created_at timestamptz not null default now(),
  unique (year, jurisdiction_scope)
);

-- ---------------------------------------------------------------------
-- pay_schedules
-- ---------------------------------------------------------------------
create table public.pay_schedules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  frequency text not null check (frequency in ('weekly', 'biweekly', 'semimonthly', 'monthly')),
  anchor_date date not null,
  created_at timestamptz not null default now()
);

create index pay_schedules_organization_id_idx on public.pay_schedules(organization_id);

-- ---------------------------------------------------------------------
-- pay_runs
-- ---------------------------------------------------------------------
create table public.pay_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  frequency text not null check (frequency in ('weekly', 'biweekly', 'semimonthly', 'monthly')),
  status text not null default 'draft' check (status in ('draft', 'approved', 'paid', 'void')),
  created_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index pay_runs_organization_id_idx on public.pay_runs(organization_id);

create trigger pay_runs_set_updated_at
  before update on public.pay_runs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- pay_run_lines — one row per employee per pay run. Immutable once the
-- parent pay run leaves 'draft' (enforced by trigger, not just convention —
-- see 0004_audit_log.sql for the immutability trigger).
-- ---------------------------------------------------------------------
create table public.pay_run_lines (
  id uuid primary key default gen_random_uuid(),
  pay_run_id uuid not null references public.pay_runs(id) on delete cascade,
  employee_id uuid not null references public.employees(id),
  tax_table_version_id uuid not null references public.tax_table_versions(id),
  hours numeric(6, 2) not null default 0,
  gross numeric(12, 2) not null,
  cpp_base numeric(12, 2) not null,
  cpp2 numeric(12, 2) not null default 0,
  ei numeric(12, 2) not null,
  federal_tax numeric(12, 2) not null,
  provincial_tax numeric(12, 2) not null,
  total_deductions numeric(12, 2) not null,
  net numeric(12, 2) not null,
  employer_cpp numeric(12, 2) not null,
  employer_cpp2 numeric(12, 2) not null default 0,
  employer_ei numeric(12, 2) not null,
  vacation_accrued numeric(12, 2) not null default 0,
  created_at timestamptz not null default now()
);

create index pay_run_lines_pay_run_id_idx on public.pay_run_lines(pay_run_id);
create index pay_run_lines_employee_id_idx on public.pay_run_lines(employee_id);
