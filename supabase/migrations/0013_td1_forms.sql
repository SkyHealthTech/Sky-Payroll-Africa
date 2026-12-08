-- Sky Payroll — TD1 Personal Tax Credits Return
-- Stores each employee's federal (and optionally provincial) TD1 claims
-- so the payroll engine can compute the correct total credit amount (TCA)
-- and therefore the correct federal/provincial income tax withholding.

create table public.td1_forms (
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

create index td1_forms_org_idx      on public.td1_forms (organization_id);
create index td1_forms_employee_idx on public.td1_forms (employee_id);

create trigger td1_forms_set_updated_at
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

create trigger td1_forms_recompute_total
  before insert or update on public.td1_forms
  for each row execute function public.td1_recompute_total();

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table public.td1_forms enable row level security;

-- Org members can read all forms for their org
create policy "org members can view td1 forms"
  on public.td1_forms for select
  using (public.is_org_member(organization_id));

-- Owner/admin/bookkeeper can insert and update
create policy "admins can create td1 forms"
  on public.td1_forms for insert
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));

create policy "admins can update td1 forms"
  on public.td1_forms for update
  using (public.has_org_role(organization_id, array['owner', 'admin', 'bookkeeper']));

create policy "admins can delete td1 forms"
  on public.td1_forms for delete
  using (public.has_org_role(organization_id, array['owner', 'admin']));
