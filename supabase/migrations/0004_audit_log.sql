-- Append-only audit trail for anything that touches money, plus a hard
-- guarantee that a pay run's line items can't be edited or deleted once
-- the run has left draft status. Both are enforced at the database level
-- so they hold regardless of which application code path made the change.

create table public.audit_log (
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

create index audit_log_organization_id_idx on public.audit_log(organization_id);
create index audit_log_table_record_idx on public.audit_log(table_name, record_id);

-- Nobody edits or deletes an audit row — not even the app, ever.
alter table public.audit_log enable row level security;

create policy audit_log_select on public.audit_log
  for select using (public.is_org_member(organization_id));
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

create trigger audit_organizations
  after insert or update or delete on public.organizations
  for each row execute function public.audit_row_change();

create trigger audit_memberships
  after insert or update or delete on public.memberships
  for each row execute function public.audit_row_change();

create trigger audit_employees
  after insert or update or delete on public.employees
  for each row execute function public.audit_row_change();

create trigger audit_pay_runs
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

create trigger audit_pay_run_lines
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

create trigger pay_run_lines_immutable
  before update or delete on public.pay_run_lines
  for each row execute function public.prevent_pay_run_line_mutation();
