-- Migration 0016: Referral program
-- Adds referral_code + referred_by to organizations, plus a referrals tracking table.

-- ── Organizations additions ───────────────────────────────────────────────────

alter table public.organizations
  add column if not exists referral_code  text unique,
  add column if not exists referred_by    uuid references public.organizations(id);

create unique index if not exists organizations_referral_code_idx
  on public.organizations (referral_code)
  where referral_code is not null;

-- ── Referrals table ────────────────────────────────────────────────────────────

create table if not exists public.referrals (
  id                    uuid primary key default gen_random_uuid(),
  referrer_org_id       uuid not null references public.organizations(id) on delete cascade,
  referred_org_id       uuid not null references public.organizations(id) on delete cascade,
  referral_code         text not null,
  status                text not null default 'pending'  -- pending | credited
      check (status in ('pending', 'credited')),
  credited_at           timestamptz,
  created_at            timestamptz not null default now(),
  unique (referred_org_id)   -- one referral record per referred org
);

-- ── RLS ───────────────────────────────────────────────────────────────────────

alter table public.referrals enable row level security;

-- Owners can see their own referrals (as referrer)
create policy "referrals_select_own" on public.referrals
  for select using (
    public.has_org_role(referrer_org_id, array['owner'])
  );

-- Service role has full access (for API routes + webhook)
