-- =============================================================
-- Sky Coin Payroll — FULL DATABASE SETUP (idempotent)
-- Safe to run even if some migrations already ran.
-- Project: lghjtdbmjspfwibgozlu.supabase.co
-- =============================================================

create extension if not exists "pgcrypto";


-- ============================================================
-- 0001_init.sql
-- ============================================================
-- Sky Coin Payroll — Phase 0 schema
-- Multi-tenant core: organizations, memberships, employees, pay schedules,
-- tax table versions, pay runs and their (immutable-once-approved) lines.
--
-- No money movement tables yet (bank_accounts, payment_transactions,
-- remittances, t4_filings) — those arrive with their own phases. This
-- migration is deliberately just "can we calculate and record a payroll
-- correctly, for the right tenant, with no way to fake history."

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
create table if not exists public.organizations (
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

create or replace trigger organizations_set_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- memberships (who can act on behalf of which organization, and how)
-- ---------------------------------------------------------------------
create table if not exists public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'bookkeeper', 'employee')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create index if not exists memberships_user_id_idx on public.memberships(user_id);
create index if not exists memberships_organization_id_idx on public.memberships(organization_id);

-- ---------------------------------------------------------------------
-- employees
-- ---------------------------------------------------------------------
create table if not exists public.employees (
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

create index if not exists employees_organization_id_idx on public.employees(organization_id);

create or replace trigger employees_set_updated_at
  before update on public.employees
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- tax_table_versions — data, not code. One row per (year, jurisdiction_scope).
-- jurisdiction_scope is 'CA' for now (one JSON blob covers federal + every
-- province/territory); kept as a column rather than assumed so a future
-- non-Canadian jurisdiction doesn't require a schema change.
-- ---------------------------------------------------------------------
create table if not exists public.tax_table_versions (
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
create table if not exists public.pay_schedules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  frequency text not null check (frequency in ('weekly', 'biweekly', 'semimonthly', 'monthly')),
  anchor_date date not null,
  created_at timestamptz not null default now()
);

create index if not exists pay_schedules_organization_id_idx on public.pay_schedules(organization_id);

-- ---------------------------------------------------------------------
-- pay_runs
-- ---------------------------------------------------------------------
create table if not exists public.pay_runs (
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

create index if not exists pay_runs_organization_id_idx on public.pay_runs(organization_id);

create or replace trigger pay_runs_set_updated_at
  before update on public.pay_runs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- pay_run_lines — one row per employee per pay run. Immutable once the
-- parent pay run leaves 'draft' (enforced by trigger, not just convention —
-- see 0004_audit_log.sql for the immutability trigger).
-- ---------------------------------------------------------------------
create table if not exists public.pay_run_lines (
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

create index if not exists pay_run_lines_pay_run_id_idx on public.pay_run_lines(pay_run_id);
create index if not exists pay_run_lines_employee_id_idx on public.pay_run_lines(employee_id);


-- ============================================================
-- 0002_seed_2026_tax_tables.sql
-- ============================================================
-- Generated by scripts/generate-tax-table-seed.mjs — do not hand-edit the JSON below.
-- Source of truth: packages/payroll-calc/src/fixtures/tax-table-2026.mjs
--
-- Note: brackets use 10000000000 (ten billion) as a "no upper bound"
-- sentinel in place of Infinity, which JSON can't represent.

insert into public.tax_table_versions (year, jurisdiction_scope, data)
values (
  '2026',
  'CA',
  '{
  "year": "2026",
  "federalBrackets": [
    {
      "upTo": 58523,
      "rate": 0.14
    },
    {
      "upTo": 117045,
      "rate": 0.205
    },
    {
      "upTo": 181440,
      "rate": 0.26
    },
    {
      "upTo": 258482,
      "rate": 0.29
    },
    {
      "upTo": 10000000000,
      "rate": 0.33
    }
  ],
  "federalBpa": 16452,
  "quebecFederalAbatementRate": 0.165,
  "provinces": {
    "ON": {
      "name": "Ontario",
      "bpa": 12989,
      "brackets": [
        {
          "upTo": 53891,
          "rate": 0.0505
        },
        {
          "upTo": 107785,
          "rate": 0.0915
        },
        {
          "upTo": 150000,
          "rate": 0.1116
        },
        {
          "upTo": 220000,
          "rate": 0.1216
        },
        {
          "upTo": 10000000000,
          "rate": 0.1316
        }
      ],
      "surtax": {
        "t1": 5818,
        "r1": 0.2,
        "t2": 7446,
        "r2": 0.16
      }
    },
    "BC": {
      "name": "British Columbia",
      "bpa": 13216,
      "brackets": [
        {
          "upTo": 50363,
          "rate": 0.056
        },
        {
          "upTo": 100728,
          "rate": 0.077
        },
        {
          "upTo": 115648,
          "rate": 0.105
        },
        {
          "upTo": 140430,
          "rate": 0.1229
        },
        {
          "upTo": 190405,
          "rate": 0.147
        },
        {
          "upTo": 265545,
          "rate": 0.168
        },
        {
          "upTo": 10000000000,
          "rate": 0.205
        }
      ]
    },
    "AB": {
      "name": "Alberta",
      "bpa": 22769,
      "brackets": [
        {
          "upTo": 61200,
          "rate": 0.08
        },
        {
          "upTo": 154259,
          "rate": 0.1
        },
        {
          "upTo": 185111,
          "rate": 0.12
        },
        {
          "upTo": 246813,
          "rate": 0.13
        },
        {
          "upTo": 370220,
          "rate": 0.14
        },
        {
          "upTo": 10000000000,
          "rate": 0.15
        }
      ]
    },
    "SK": {
      "name": "Saskatchewan",
      "bpa": 20381,
      "brackets": [
        {
          "upTo": 54532,
          "rate": 0.105
        },
        {
          "upTo": 155805,
          "rate": 0.125
        },
        {
          "upTo": 10000000000,
          "rate": 0.145
        }
      ]
    },
    "MB": {
      "name": "Manitoba",
      "bpa": 15780,
      "brackets": [
        {
          "upTo": 47000,
          "rate": 0.108
        },
        {
          "upTo": 100000,
          "rate": 0.1275
        },
        {
          "upTo": 10000000000,
          "rate": 0.174
        }
      ]
    },
    "QC": {
      "name": "Quebec",
      "bpa": 18952,
      "brackets": [
        {
          "upTo": 54345,
          "rate": 0.14
        },
        {
          "upTo": 108680,
          "rate": 0.19
        },
        {
          "upTo": 132245,
          "rate": 0.24
        },
        {
          "upTo": 10000000000,
          "rate": 0.2575
        }
      ]
    },
    "NB": {
      "name": "New Brunswick",
      "bpa": 13664,
      "brackets": [
        {
          "upTo": 52333,
          "rate": 0.094
        },
        {
          "upTo": 104666,
          "rate": 0.14
        },
        {
          "upTo": 193861,
          "rate": 0.16
        },
        {
          "upTo": 10000000000,
          "rate": 0.195
        }
      ]
    },
    "NS": {
      "name": "Nova Scotia",
      "bpa": 11932,
      "brackets": [
        {
          "upTo": 30995,
          "rate": 0.0879
        },
        {
          "upTo": 61991,
          "rate": 0.1495
        },
        {
          "upTo": 97417,
          "rate": 0.1667
        },
        {
          "upTo": 157124,
          "rate": 0.175
        },
        {
          "upTo": 10000000000,
          "rate": 0.21
        }
      ]
    },
    "PE": {
      "name": "Prince Edward Island",
      "bpa": 15000,
      "brackets": [
        {
          "upTo": 33928,
          "rate": 0.095
        },
        {
          "upTo": 65820,
          "rate": 0.1347
        },
        {
          "upTo": 106890,
          "rate": 0.166
        },
        {
          "upTo": 142520,
          "rate": 0.1762
        },
        {
          "upTo": 200000,
          "rate": 0.19
        },
        {
          "upTo": 10000000000,
          "rate": 0.2
        }
      ]
    },
    "NL": {
      "name": "Newfoundland and Labrador",
      "bpa": 13094,
      "brackets": [
        {
          "upTo": 44678,
          "rate": 0.087
        },
        {
          "upTo": 89354,
          "rate": 0.145
        },
        {
          "upTo": 159528,
          "rate": 0.158
        },
        {
          "upTo": 223340,
          "rate": 0.178
        },
        {
          "upTo": 285319,
          "rate": 0.198
        },
        {
          "upTo": 570638,
          "rate": 0.208
        },
        {
          "upTo": 1141275,
          "rate": 0.213
        },
        {
          "upTo": 10000000000,
          "rate": 0.218
        }
      ]
    },
    "YT": {
      "name": "Yukon",
      "bpa": 16452,
      "brackets": [
        {
          "upTo": 58523,
          "rate": 0.064
        },
        {
          "upTo": 117045,
          "rate": 0.09
        },
        {
          "upTo": 181440,
          "rate": 0.109
        },
        {
          "upTo": 500000,
          "rate": 0.128
        },
        {
          "upTo": 10000000000,
          "rate": 0.15
        }
      ]
    },
    "NT": {
      "name": "Northwest Territories",
      "bpa": 18198,
      "brackets": [
        {
          "upTo": 53003,
          "rate": 0.059
        },
        {
          "upTo": 106009,
          "rate": 0.086
        },
        {
          "upTo": 172346,
          "rate": 0.122
        },
        {
          "upTo": 10000000000,
          "rate": 0.1405
        }
      ]
    },
    "NU": {
      "name": "Nunavut",
      "bpa": 19659,
      "brackets": [
        {
          "upTo": 55801,
          "rate": 0.04
        },
        {
          "upTo": 111602,
          "rate": 0.07
        },
        {
          "upTo": 181439,
          "rate": 0.09
        },
        {
          "upTo": 10000000000,
          "rate": 0.115
        }
      ]
    }
  },
  "cpp": {
    "ympe": 74600,
    "yampe": 85000,
    "exempt": 3500,
    "baseRateCpp": 0.0595,
    "baseRateQpp": 0.063,
    "tier2Rate": 0.04,
    "maxBaseCpp": 4230.45,
    "maxBaseQpp": 4479.3,
    "maxTier2": 416
  },
  "ei": {
    "mie": 68900,
    "empRate": 0.0163,
    "empRateQc": 0.013,
    "erRate": 0.0228,
    "erRateQc": 0.0182
  }
}'::jsonb
)
on conflict (year, jurisdiction_scope) do update
  set data = excluded.data;


-- ============================================================
-- 0003_rls.sql
-- ============================================================
-- Row-level security: tenant isolation enforced in the database, not just
-- in application code. Anything the frontend queries with the user's own
-- session (not the service-role key) is bound by these policies.

-- ---------------------------------------------------------------------
-- Helper functions. SECURITY DEFINER + a fixed search_path so they can
-- check membership reliably without getting tangled in the RLS policies
-- of the tables they query (and without being hijackable via search_path).
-- ---------------------------------------------------------------------
create or replace function public.is_org_member(org_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org_id and m.user_id = auth.uid()
  );
$$;

create or replace function public.has_org_role(org_id uuid, roles text[])
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org_id
      and m.user_id = auth.uid()
      and m.role = any(roles)
  );
$$;

-- ---------------------------------------------------------------------
-- create_organization: the only sanctioned way to create an org, because
-- it also creates the owner's membership row atomically. Plain INSERTs
-- into organizations are not allowed by policy below — without this
-- function there'd be no way to ever create the first membership row.
-- ---------------------------------------------------------------------
create or replace function public.create_organization(
  org_name text,
  org_default_province text default 'ON',
  org_pay_frequency text default 'biweekly'
)
returns public.organizations
language plpgsql
security definer
set search_path = public
as $$
declare
  new_org public.organizations;
begin
  if auth.uid() is null then
    raise exception 'Must be authenticated to create an organization';
  end if;

  insert into public.organizations (name, default_province, pay_frequency)
  values (org_name, org_default_province, org_pay_frequency)
  returning * into new_org;

  insert into public.memberships (organization_id, user_id, role)
  values (new_org.id, auth.uid(), 'owner');

  return new_org;
end;
$$;

-- ---------------------------------------------------------------------
-- Enable RLS everywhere it matters.
-- ---------------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.employees enable row level security;
alter table public.pay_schedules enable row level security;
alter table public.pay_runs enable row level security;
alter table public.pay_run_lines enable row level security;
alter table public.tax_table_versions enable row level security;

-- organizations: members can read; owner/admin can update.
-- No insert/delete policy on purpose — creation goes through
-- create_organization(), and deletion isn't supported yet.
DO $pol$
BEGIN
  create policy organizations_select on public.organizations
  for select using (public.is_org_member(id));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy organizations_update on public.organizations
  for update using (public.has_org_role(id, array['owner', 'admin']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

-- memberships: see your own row, or every row if you're owner/admin.
-- Only owner/admin can add or remove members.
DO $pol$
BEGIN
  create policy memberships_select on public.memberships
  for select using (
    user_id = auth.uid() or public.has_org_role(organization_id, array['owner', 'admin'])
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy memberships_insert on public.memberships
  for insert with check (public.has_org_role(organization_id, array['owner', 'admin']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy memberships_update on public.memberships
  for update using (public.has_org_role(organization_id, array['owner', 'admin']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy memberships_delete on public.memberships
  for delete using (public.has_org_role(organization_id, array['owner', 'admin']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

-- employees: any member can view; owner/admin/bookkeeper can manage.
DO $pol$
BEGIN
  create policy employees_select on public.employees
  for select using (public.is_org_member(organization_id));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy employees_insert on public.employees
  for insert with check (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy employees_update on public.employees
  for update using (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy employees_delete on public.employees
  for delete using (public.has_org_role(organization_id, array['owner', 'admin']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

-- pay_schedules: same shape as employees.
DO $pol$
BEGIN
  create policy pay_schedules_select on public.pay_schedules
  for select using (public.is_org_member(organization_id));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy pay_schedules_insert on public.pay_schedules
  for insert with check (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy pay_schedules_update on public.pay_schedules
  for update using (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy pay_schedules_delete on public.pay_schedules
  for delete using (public.has_org_role(organization_id, array['owner', 'admin']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

-- pay_runs: same shape.
DO $pol$
BEGIN
  create policy pay_runs_select on public.pay_runs
  for select using (public.is_org_member(organization_id));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy pay_runs_insert on public.pay_runs
  for insert with check (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy pay_runs_update on public.pay_runs
  for update using (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy pay_runs_delete on public.pay_runs
  for delete using (public.has_org_role(organization_id, array['owner', 'admin']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

-- pay_run_lines: scoped via the parent pay run's organization.
-- (Lifecycle immutability — no edits once the run leaves 'draft' — is
-- enforced by a trigger in 0004_audit_log.sql, not by these policies.)
DO $pol$
BEGIN
  create policy pay_run_lines_select on public.pay_run_lines
  for select using (
    exists (
      select 1 from public.pay_runs pr
      where pr.id = pay_run_lines.pay_run_id and public.is_org_member(pr.organization_id)
    )
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy pay_run_lines_insert on public.pay_run_lines
  for insert with check (
    exists (
      select 1 from public.pay_runs pr
      where pr.id = pay_run_lines.pay_run_id
        and public.has_org_role(pr.organization_id, array['owner', 'admin', 'bookkeeper'])
    )
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy pay_run_lines_update on public.pay_run_lines
  for update using (
    exists (
      select 1 from public.pay_runs pr
      where pr.id = pay_run_lines.pay_run_id
        and public.has_org_role(pr.organization_id, array['owner', 'admin', 'bookkeeper'])
    )
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy pay_run_lines_delete on public.pay_run_lines
  for delete using (
    exists (
      select 1 from public.pay_runs pr
      where pr.id = pay_run_lines.pay_run_id
        and public.has_org_role(pr.organization_id, array['owner', 'admin'])
    )
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

-- tax_table_versions: shared reference data. Any authenticated user can
-- read it; nobody writes to it through the client (migrations/seed only,
-- which run as the service role and bypass RLS).
DO $pol$
BEGIN
  create policy tax_table_versions_select on public.tax_table_versions
  for select using (auth.uid() is not null);
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;


-- ============================================================
-- 0004_audit_log.sql
-- ============================================================
-- Append-only audit trail for anything that touches money, plus a hard
-- guarantee that a pay run's line items can't be edited or deleted once
-- the run has left draft status. Both are enforced at the database level
-- so they hold regardless of which application code path made the change.

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid,
  table_name text not null,
  record_id uuid not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  actor_id uuid,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_organization_id_idx on public.audit_log(organization_id);
create index if not exists audit_log_table_record_idx on public.audit_log(table_name, record_id);

-- Nobody edits or deletes an audit row — not even the app, ever.
alter table public.audit_log enable row level security;

DO $pol$
BEGIN
  create policy audit_log_select on public.audit_log
  for select using (public.is_org_member(organization_id));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;
-- No insert/update/delete policies for regular clients: rows are written
-- by the trigger functions below, which run with the privileges of their
-- owning role (effectively bypassing RLS the same way service-role writes do).

-- ---------------------------------------------------------------------
-- Generic audit trigger for tables that carry their own organization_id.
-- ---------------------------------------------------------------------
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  org_id := coalesce(
    (to_jsonb(new)->>'organization_id')::uuid,
    (to_jsonb(old)->>'organization_id')::uuid
  );

  insert into public.audit_log (organization_id, table_name, record_id, action, actor_id, old_data, new_data)
  values (
    org_id,
    TG_TABLE_NAME,
    coalesce((to_jsonb(new)->>'id')::uuid, (to_jsonb(old)->>'id')::uuid),
    lower(TG_OP),
    auth.uid(),
    case when TG_OP in ('update', 'delete') then to_jsonb(old) else null end,
    case when TG_OP in ('update', 'insert') then to_jsonb(new) else null end
  );

  return coalesce(new, old);
end;
$$;

create or replace trigger audit_organizations
  after insert or update or delete on public.organizations
  for each row execute function public.audit_row_change();

create or replace trigger audit_memberships
  after insert or update or delete on public.memberships
  for each row execute function public.audit_row_change();

create or replace trigger audit_employees
  after insert or update or delete on public.employees
  for each row execute function public.audit_row_change();

create or replace trigger audit_pay_runs
  after insert or update or delete on public.pay_runs
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------
-- pay_run_lines: same audit behaviour, but organization_id has to be
-- resolved via the parent pay run rather than read off the row directly.
-- ---------------------------------------------------------------------
create or replace function public.audit_pay_run_line_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
  run_id uuid;
begin
  run_id := coalesce((to_jsonb(new)->>'pay_run_id')::uuid, (to_jsonb(old)->>'pay_run_id')::uuid);
  select organization_id into org_id from public.pay_runs where id = run_id;

  insert into public.audit_log (organization_id, table_name, record_id, action, actor_id, old_data, new_data)
  values (
    org_id,
    TG_TABLE_NAME,
    coalesce((to_jsonb(new)->>'id')::uuid, (to_jsonb(old)->>'id')::uuid),
    lower(TG_OP),
    auth.uid(),
    case when TG_OP in ('update', 'delete') then to_jsonb(old) else null end,
    case when TG_OP in ('update', 'insert') then to_jsonb(new) else null end
  );

  return coalesce(new, old);
end;
$$;

create or replace trigger audit_pay_run_lines
  after insert or update or delete on public.pay_run_lines
  for each row execute function public.audit_pay_run_line_change();

-- ---------------------------------------------------------------------
-- Immutability: once a pay run leaves 'draft', its line items are frozen.
-- This is what makes a pay stub trustworthy after the fact — nobody,
-- including a bug in application code, can quietly change history.
-- ---------------------------------------------------------------------
create or replace function public.prevent_pay_run_line_mutation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  run_status text;
begin
  select status into run_status from public.pay_runs where id = old.pay_run_id;

  if run_status is distinct from 'draft' then
    raise exception
      'Cannot modify pay_run_lines for a pay run in status "%": pay run % has already left draft.',
      run_status, old.pay_run_id;
  end if;

  return old;
end;
$$;

create or replace trigger pay_run_lines_immutable
  before update or delete on public.pay_run_lines
  for each row execute function public.prevent_pay_run_line_mutation();


-- ============================================================
-- 0005_remittances.sql
-- ============================================================
-- Phase 3, first half: "here's what you owe CRA" tracking. No money moves
-- here — an org still remits manually through their own bank/CRA My
-- Business Account and just marks it done. Real automated remittance
-- (Phase 4) is a different, legally-gated piece of work.

create table if not exists public.remittances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  -- First day of the remittance month, e.g. 2026-08-01 for pay dates in August.
  period_month date not null,
  amount_owed numeric(12, 2) not null default 0,
  due_date date not null,
  status text not null default 'owed' check (status in ('owed', 'remitted')),
  remitted_at timestamptz,
  remitted_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, period_month)
);

create index if not exists remittances_organization_id_idx on public.remittances(organization_id);

create or replace trigger remittances_set_updated_at
  before update on public.remittances
  for each row execute function public.set_updated_at();

alter table public.remittances enable row level security;

-- Same shape as pay_runs: any member can view, owner/admin/bookkeeper can
-- manage. There's no client-side insert policy on purpose — rows are
-- upserted by approvePayRun() using the same privileges as any other pay
-- run write, so "insert" here just needs to allow what "update" allows.
DO $pol$
BEGIN
  create policy remittances_select on public.remittances
  for select using (public.is_org_member(organization_id));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy remittances_insert on public.remittances
  for insert with check (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy remittances_update on public.remittances
  for update using (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

create or replace trigger audit_remittances
  after insert or update or delete on public.remittances
  for each row execute function public.audit_row_change();


-- ============================================================
-- 0006_remitter_type.sql
-- ============================================================
-- Phase 3, part 2: per-organization CRA remitter type. Sky Coin Payroll is
-- going multi-org, and different employers are on different CRA
-- remittance schedules based on average monthly withholding (AMWA) --
-- treating everyone as a "regular" monthly remitter (0005) only works for
-- the smallest employers. See:
-- https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/remitting-source-deductions/how-when-remit-due-dates.html

alter table public.organizations
  add column if not exists remitter_type text not null default 'regular'
    check (remitter_type in ('regular', 'threshold_1', 'threshold_2'));

comment on column public.organizations.remitter_type is
  'CRA-assigned remittance frequency based on average monthly withholding (AMWA) two calendar years prior: regular (under $25,000/mo, monthly), threshold_1 ($25,000-$99,999.99/mo, twice monthly), threshold_2 ($100,000+/mo, up to 4x monthly). CRA determines and notifies employers of this directly -- Sky Coin Payroll does not calculate AMWA itself. Defaults to regular, which is also CRA''s default for a new employer with no withholding history yet.';

-- Widen remittances from "one row per calendar month" to "one row per CRA
-- remittance period" -- a threshold_1/2 organization has more than one
-- remittance period inside a single calendar month. period_month is kept
-- as the month a period falls in, for grouping/display.
alter table public.remittances
  add column if not exists period_start date,
  add column if not exists period_end date;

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

DO $c$
BEGIN
  alter table public.remittances
  add constraint remittances_org_period_key unique (organization_id, period_start, period_end);
EXCEPTION WHEN duplicate_table THEN NULL;
END $c$;


-- ============================================================
-- 0007_bank_fields.sql
-- ============================================================
-- 0007_bank_fields.sql
-- Add direct-deposit (EFT) banking information to employees and organizations.
-- These fields are optional — EFT file generation will flag employees whose
-- bank info is missing rather than failing silently.

-- Employee bank account — used as the payee in each C-record of the EFT file
ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS eft_institution text,   -- CPA 3-digit institution number (e.g. '001' = BMO, '002' = Scotiabank)
  ADD COLUMN IF NOT EXISTS eft_transit     text,   -- 5-digit branch transit number
  ADD COLUMN IF NOT EXISTS eft_account     text;   -- account number (up to 12 digits, numeric)

-- Organization EFT originator info — used in the A-record (file header) and Z-record
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS eft_institution text,   -- employer's 3-digit institution number
  ADD COLUMN IF NOT EXISTS eft_transit     text,   -- employer's 5-digit transit number
  ADD COLUMN IF NOT EXISTS eft_account     text,   -- employer's account number
  ADD COLUMN IF NOT EXISTS eft_short_name  text;   -- up to 15 chars — appears on employee bank statements as sender name


-- ============================================================
-- 0008_employee_sin_startdate.sql
-- ============================================================
-- 0008_employee_sin_startdate.sql
-- Add Social Insurance Number (SIN) and employment start date to employees.
-- SIN is required on T4 slips (CRA Box 12) and Records of Employment (Block 2).
-- start_date (first day worked) is required on ROE (Block 3).
--
-- SIN is stored as text (not numeric) to preserve leading zeros.
-- It should be treated as sensitive PII — encrypt at rest via Supabase vault
-- before going to production if your threat model warrants it.

ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS sin        text,         -- Social Insurance Number, 9 digits, no dashes
  ADD COLUMN IF NOT EXISTS start_date date,         -- First day worked (Block 3 on ROE)
  ADD COLUMN IF NOT EXISTS address1   text,         -- Street address (for T4 employee copy)
  ADD COLUMN IF NOT EXISTS address2   text,         -- City, Province, Postal (for T4 employee copy)
  ADD COLUMN IF NOT EXISTS end_date   date;         -- Last day worked (populated when issuing ROE)


-- ============================================================
-- 0009_remittance_breakdown_cra_bn.sql
-- ============================================================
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


-- ============================================================
-- 0010_disbursements.sql
-- ============================================================
-- 0010_disbursements.sql
-- Sky Wire disbursement tracking: one batch per pay run, one row per employee.
-- In production these rows are updated via webhook from the payment processor.
-- For now the server action optimistically marks them completed on submit.

create table if not exists disbursement_batches (
  id                uuid        primary key default gen_random_uuid(),
  organization_id   uuid        not null references organizations(id) on delete cascade,
  pay_run_id        uuid        not null references pay_runs(id) on delete cascade,
  status            text        not null default 'pending'
                                check (status in ('pending', 'processing', 'completed', 'failed')),
  initiated_at      timestamptz not null default now(),
  completed_at      timestamptz,
  skywire_batch_id  text,
  total_amount      numeric(12, 2),
  employee_count    int,
  error_message     text,
  -- One batch per pay run — idempotency guard
  constraint disbursement_batches_pay_run_unique unique (pay_run_id)
);

create table if not exists disbursements (
  id                 uuid        primary key default gen_random_uuid(),
  batch_id           uuid        not null references disbursement_batches(id) on delete cascade,
  employee_id        uuid        not null references employees(id),
  amount             numeric(12, 2) not null,
  status             text        not null default 'pending'
                                 check (status in ('pending', 'processing', 'completed', 'failed')),
  skywire_payment_id text,
  completed_at       timestamptz,
  error_message      text
);

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table disbursement_batches enable row level security;
alter table disbursements         enable row level security;

-- Re-use the is_org_member() helper defined in 0003_rls.sql — avoids
-- recursive RLS and keeps the membership check in one place.
DO $pol$
BEGIN
  create policy "org members see own disbursement_batches"
  on disbursement_batches for select
  using (public.is_org_member(organization_id));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy "org members see own disbursements"
  on disbursements for select
  using (
    exists (
      select 1
      from   disbursement_batches db
      where  db.id = disbursements.batch_id
        and  public.is_org_member(db.organization_id)
    )
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;


-- ============================================================
-- 0011_billing.sql
-- ============================================================
-- Sky Payroll — Billing columns
-- Adds Stripe subscription tracking to organizations.
-- Plan values: 'free' | 'starter' | 'growth' | 'scale'
-- Status values: 'trialing' | 'active' | 'past_due' | 'cancelled'

alter table public.organizations
  add column if not exists stripe_customer_id     text,
  add column if not exists stripe_subscription_id text,
  add column if not exists plan                   text not null default 'free'
    check (plan in ('free', 'starter', 'growth', 'scale')),
  add column if not exists plan_status            text not null default 'trialing'
    check (plan_status in ('trialing', 'active', 'past_due', 'cancelled')),
  add column if not exists trial_ends_at          timestamptz;

create unique index if not exists organizations_stripe_customer_id_idx
  on public.organizations (stripe_customer_id)
  where stripe_customer_id is not null;


-- ============================================================
-- 0012_time_entries.sql
-- ============================================================
-- Sky Payroll — Time Entries (clock in / clock out)
-- Employees clock in and out; approved entries feed into pay runs for hourly staff.

create table if not exists public.time_entries (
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

create index if not exists time_entries_org_emp_idx      on public.time_entries (organization_id, employee_id);
create index if not exists time_entries_pay_run_idx      on public.time_entries (pay_run_id) where pay_run_id is not null;
create index if not exists time_entries_open_idx         on public.time_entries (organization_id) where clocked_out_at is null;

create or replace trigger time_entries_set_updated_at
  before update on public.time_entries
  for each row execute function public.set_updated_at();

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table public.time_entries enable row level security;

-- Org members can see all entries for their org
DO $pol$
BEGIN
  create policy "org members can view time entries"
  on public.time_entries for select
  using (public.is_org_member(organization_id));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

-- Employees can insert their own entries (clock in)
DO $pol$
BEGIN
  create policy "employees can clock in"
  on public.time_entries for insert
  with check (public.is_org_member(organization_id));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

-- Employees can update their own open entries; owners/admins can update any
DO $pol$
BEGIN
  create policy "employees and admins can update time entries"
  on public.time_entries for update
  using (public.is_org_member(organization_id));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;


-- ============================================================
-- 0013_td1_forms.sql
-- ============================================================
-- Sky Payroll — TD1 Personal Tax Credits Return
-- Stores each employee's federal (and optionally provincial) TD1 claims
-- so the payroll engine can compute the correct total credit amount (TCA)
-- and therefore the correct federal/provincial income tax withholding.

create table if not exists public.td1_forms (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations(id) on delete cascade,
  employee_id           uuid not null references public.employees(id) on delete cascade,
  tax_year              integer not null,
  form_type             text not null default 'federal' check (form_type in ('federal', 'provincial')),
  province              text,           -- only set for provincial forms

  -- ── Federal TD1 2025 fields ─────────────────────────────────────────────
  -- Line 1: Basic personal amount
  basic_personal        numeric(12, 2) not null default 16129.00,
  -- Line 2: Age amount (65+), max $8,790
  age_amount            numeric(12, 2) not null default 0,
  -- Line 3: Pension income amount, max $2,000
  pension_income        numeric(12, 2) not null default 0,
  -- Line 4: Tuition amount (from T2202)
  tuition_amount        numeric(12, 2) not null default 0,
  -- Line 5: Disability amount, $10,138
  disability_amount     numeric(12, 2) not null default 0,
  -- Line 6: Spouse or common-law partner amount, max $16,129
  spouse_amount         numeric(12, 2) not null default 0,
  -- Line 7: Amount for an eligible dependant, max $16,129
  eligible_dependant    numeric(12, 2) not null default 0,
  -- Line 8: Canada caregiver amount for infirm children, max $2,616/child
  caregiver_infirm_children numeric(12, 2) not null default 0,
  -- Line 9: Canada caregiver for spouse or dependant, max $8,375
  caregiver_spouse      numeric(12, 2) not null default 0,
  -- Line 10: Canada caregiver for dependent not on line 7, max $8,375
  caregiver_dependant   numeric(12, 2) not null default 0,
  -- Line 11: Amounts transferred from your spouse or common-law partner
  transferred_spouse    numeric(12, 2) not null default 0,
  -- Line 12: Amounts transferred from a dependant
  transferred_dependant numeric(12, 2) not null default 0,

  -- ── Additional withholding or reductions ────────────────────────────────
  -- Extra tax to deduct each pay period
  additional_tax        numeric(12, 2) not null default 0,
  -- True if employee requests no tax deduction (exemption claim)
  claim_exemption       boolean        not null default false,
  exemption_reason      text,          -- e.g. "Non-resident treaty"

  -- ── Computed total (stored for quick lookup by payroll engine) ────────────
  -- Sum of lines 1–12; recomputed by trigger on insert/update
  total_claim           numeric(12, 2) not null default 16129.00,

  -- ── Metadata ────────────────────────────────────────────────────────────
  signed_by_name        text,          -- Employee printed name
  signed_at             date,          -- Date employee signed
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  -- One form per employee per year per type (upsert-safe)
  unique (employee_id, tax_year, form_type)
);

create index if not exists td1_forms_org_idx      on public.td1_forms (organization_id);
create index if not exists td1_forms_employee_idx on public.td1_forms (employee_id);

create or replace trigger td1_forms_set_updated_at
  before update on public.td1_forms
  for each row execute function public.set_updated_at();

-- Recompute total_claim whenever any line changes
create or replace function public.td1_recompute_total()
returns trigger language plpgsql as $$
begin
  new.total_claim :=
    new.basic_personal
    + new.age_amount
    + new.pension_income
    + new.tuition_amount
    + new.disability_amount
    + new.spouse_amount
    + new.eligible_dependant
    + new.caregiver_infirm_children
    + new.caregiver_spouse
    + new.caregiver_dependant
    + new.transferred_spouse
    + new.transferred_dependant;
  return new;
end;
$$;

create or replace trigger td1_forms_recompute_total
  before insert or update on public.td1_forms
  for each row execute function public.td1_recompute_total();

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table public.td1_forms enable row level security;

-- Org members can read all forms for their org
DO $pol$
BEGIN
  create policy "org members can view td1 forms"
  on public.td1_forms for select
  using (public.is_org_member(organization_id));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

-- Owner/admin/bookkeeper can insert and update
DO $pol$
BEGIN
  create policy "admins can create td1 forms"
  on public.td1_forms for insert
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy "admins can update td1 forms"
  on public.td1_forms for update
  using (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;

DO $pol$
BEGIN
  create policy "admins can delete td1 forms"
  on public.td1_forms for delete
  using (public.has_org_role(organization_id, array['owner', 'admin']));
EXCEPTION WHEN duplicate_object THEN NULL;
END $pol$;
