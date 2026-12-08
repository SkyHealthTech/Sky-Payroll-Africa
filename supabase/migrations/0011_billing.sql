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
