-- Phase 3, first half: "here's what you owe CRA" tracking. No money moves
-- here — an org still remits manually through their own bank/CRA My
-- Business Account and just marks it done. Real automated remittance
-- (Phase 4) is a different, legally-gated piece of work.

create table public.remittances (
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

create index remittances_organization_id_idx on public.remittances(organization_id);

create trigger remittances_set_updated_at
  before update on public.remittances
  for each row execute function public.set_updated_at();

alter table public.remittances enable row level security;

-- Same shape as pay_runs: any member can view, owner/admin/bookkeeper can
-- manage. There's no client-side insert policy on purpose — rows are
-- upserted by approvePayRun() using the same privileges as any other pay
-- run write, so "insert" here just needs to allow what "update" allows.
create policy remittances_select on public.remittances
  for select using (public.is_org_member(organization_id));

create policy remittances_insert on public.remittances
  for insert with check (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));

create policy remittances_update on public.remittances
  for update using (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));

create trigger audit_remittances
  after insert or update or delete on public.remittances
  for each row execute function public.audit_row_change();
