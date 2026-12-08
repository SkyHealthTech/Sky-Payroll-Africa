-- 0019_disbursement_rls_write.sql
-- Migration 0010 only added SELECT policies for disbursement_batches and
-- disbursements. The sendPayroll server action also needs INSERT and UPDATE.
-- Uses has_org_role() helper from 0003_rls.sql.

-- disbursement_batches: INSERT
create policy "org admins insert disbursement_batches"
  on disbursement_batches for insert
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

-- disbursement_batches: UPDATE (status transitions, completed_at, skywire_batch_id, etc.)
create policy "org admins update disbursement_batches"
  on disbursement_batches for update
  using (public.has_org_role(organization_id, array['owner', 'admin']));

-- disbursements: INSERT (per-employee rows written by the same server action)
create policy "org admins insert disbursements"
  on disbursements for insert
  with check (
    exists (
      select 1
      from   disbursement_batches db
      where  db.id = disbursements.batch_id
        and  public.has_org_role(db.organization_id, array['owner', 'admin'])
    )
  );

-- employer_debits: SELECT + INSERT + UPDATE
-- (table created in 0018 with no write policies)
alter table employer_debits enable row level security;

create policy "org members select employer_debits"
  on employer_debits for select
  using (public.is_org_member(organization_id));

create policy "org admins insert employer_debits"
  on employer_debits for insert
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

create policy "org admins update employer_debits"
  on employer_debits for update
  using (public.has_org_role(organization_id, array['owner', 'admin']));
