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
create policy organizations_select on public.organizations
  for select using (public.is_org_member(id));

create policy organizations_update on public.organizations
  for update using (public.has_org_role(id, array['owner', 'admin']));

-- memberships: see your own row, or every row if you're owner/admin.
-- Only owner/admin can add or remove members.
create policy memberships_select on public.memberships
  for select using (
    user_id = auth.uid() or public.has_org_role(organization_id, array['owner', 'admin'])
  );

create policy memberships_insert on public.memberships
  for insert with check (public.has_org_role(organization_id, array['owner', 'admin']));

create policy memberships_update on public.memberships
  for update using (public.has_org_role(organization_id, array['owner', 'admin']));

create policy memberships_delete on public.memberships
  for delete using (public.has_org_role(organization_id, array['owner', 'admin']));

-- employees: any member can view; owner/admin/bookkeeper can manage.
create policy employees_select on public.employees
  for select using (public.is_org_member(organization_id));

create policy employees_insert on public.employees
  for insert with check (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));

create policy employees_update on public.employees
  for update using (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));

create policy employees_delete on public.employees
  for delete using (public.has_org_role(organization_id, array['owner', 'admin']));

-- pay_schedules: same shape as employees.
create policy pay_schedules_select on public.pay_schedules
  for select using (public.is_org_member(organization_id));

create policy pay_schedules_insert on public.pay_schedules
  for insert with check (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));

create policy pay_schedules_update on public.pay_schedules
  for update using (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));

create policy pay_schedules_delete on public.pay_schedules
  for delete using (public.has_org_role(organization_id, array['owner', 'admin']));

-- pay_runs: same shape.
create policy pay_runs_select on public.pay_runs
  for select using (public.is_org_member(organization_id));

create policy pay_runs_insert on public.pay_runs
  for insert with check (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));

create policy pay_runs_update on public.pay_runs
  for update using (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));

create policy pay_runs_delete on public.pay_runs
  for delete using (public.has_org_role(organization_id, array['owner', 'admin']));

-- pay_run_lines: scoped via the parent pay run's organization.
-- (Lifecycle immutability — no edits once the run leaves 'draft' — is
-- enforced by a trigger in 0004_audit_log.sql, not by these policies.)
create policy pay_run_lines_select on public.pay_run_lines
  for select using (
    exists (
      select 1 from public.pay_runs pr
      where pr.id = pay_run_lines.pay_run_id and public.is_org_member(pr.organization_id)
    )
  );

create policy pay_run_lines_insert on public.pay_run_lines
  for insert with check (
    exists (
      select 1 from public.pay_runs pr
      where pr.id = pay_run_lines.pay_run_id
        and public.has_org_role(pr.organization_id, array['owner', 'admin', 'bookkeeper'])
    )
  );

create policy pay_run_lines_update on public.pay_run_lines
  for update using (
    exists (
      select 1 from public.pay_runs pr
      where pr.id = pay_run_lines.pay_run_id
        and public.has_org_role(pr.organization_id, array['owner', 'admin', 'bookkeeper'])
    )
  );

create policy pay_run_lines_delete on public.pay_run_lines
  for delete using (
    exists (
      select 1 from public.pay_runs pr
      where pr.id = pay_run_lines.pay_run_id
        and public.has_org_role(pr.organization_id, array['owner', 'admin'])
    )
  );

-- tax_table_versions: shared reference data. Any authenticated user can
-- read it; nobody writes to it through the client (migrations/seed only,
-- which run as the service role and bypass RLS).
create policy tax_table_versions_select on public.tax_table_versions
  for select using (auth.uid() is not null);
