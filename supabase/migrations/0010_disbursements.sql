-- 0010_disbursements.sql
-- Sky Wire disbursement tracking: one batch per pay run, one row per employee.
-- In production these rows are updated via webhook from the payment processor.
-- For now the server action optimistically marks them completed on submit.

create table disbursement_batches (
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

create table disbursements (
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
create policy "org members see own disbursement_batches"
  on disbursement_batches for select
  using (public.is_org_member(organization_id));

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
