-- Sky Payroll — Employee invite links
-- Owners/admins can generate a signed token that employees use to
-- create their own login and join the organization as a member.
-- The token is single-use and expires after 7 days.

create table public.organization_invites (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id     uuid references public.employees(id) on delete cascade,
  token           text not null unique default encode(gen_random_bytes(24), 'hex'),
  role            text not null default 'employee'
                  check (role in ('owner', 'admin', 'bookkeeper', 'employee')),
  created_by      uuid not null references auth.users(id),
  expires_at      timestamptz not null default now() + interval '7 days',
  used_at         timestamptz,
  used_by         uuid references auth.users(id),
  created_at      timestamptz not null default now()
);

create index org_invites_token_idx on public.organization_invites (token);
create index org_invites_org_idx   on public.organization_invites (organization_id, employee_id);

-- RLS
alter table public.organization_invites enable row level security;

-- Public read — the join page needs to display invite details before the user is logged in.
create policy "public can read invites by token"
  on public.organization_invites for select
  using (true);

-- Only org owners/admins may create invites.
create policy "owners and admins can create invites"
  on public.organization_invites for insert
  with check (
    exists (
      select 1 from public.memberships m
      where m.organization_id = organization_invites.organization_id
        and m.user_id = auth.uid()
        and m.role in ('owner', 'admin')
    )
  );

-- Only org owners/admins may delete (revoke) invites.
create policy "owners and admins can delete invites"
  on public.organization_invites for delete
  using (
    exists (
      select 1 from public.memberships m
      where m.organization_id = organization_invites.organization_id
        and m.user_id = auth.uid()
        and m.role in ('owner', 'admin')
    )
  );

-- Any authenticated user may redeem (update used_at/used_by) an unused, non-expired invite.
create policy "authenticated users can redeem invites"
  on public.organization_invites for update
  using  (used_at is null and expires_at > now())
  with check (used_by = auth.uid());
