# Sky Coin Payroll

DIY Canadian payroll. *Give to Caesar. Give to Paul.*
A [Sky Health Tech](https://skyhealthtech.ca) product.

This is the **Phase 0** backend scaffold: a multi-tenant Supabase database
(with Row Level Security and an append-only audit log), a tested Canadian
payroll calculation engine, and a Next.js app wired to both. It's the
foundation the rest of the product gets built on — not the finished app.

## What's in here

```
packages/payroll-calc/   Pure-function payroll tax engine (CPP/QPP, EI,
                          federal + all 13 provincial/territorial tax
                          tables). Fully unit-tested, no I/O, no hardcoded
                          tax year — rates are passed in as data.
supabase/migrations/     The database, in order. Multi-tenant schema,
                          2026 tax table seed data, Row Level Security
                          policies, and audit logging.
apps/web/                The Next.js app: auth, org onboarding, employee
                          list, and a live paycheck preview proving the
                          database tax rates + calc engine work together
                          end to end.
scripts/                 Regenerates the tax table SQL seed from the
                          calc engine's fixture, so the database and the
                          tests can never drift apart.
```

## One-time setup

You'll need a free [Supabase](https://supabase.com) account and a
[Vercel](https://vercel.com) account (for hosting later). Both have
generous free tiers — no cost to get started.

### 1. Create the Supabase project

1. Go to [supabase.com](https://supabase.com) → **New project**.
2. Pick a name (e.g. "sky-coin-payroll") and a database password — save
   that password somewhere safe, you won't see it again.
3. Once the project finishes provisioning, go to **Project Settings → API**.
   You'll need three values from this page in a minute:
   - **Project URL**
   - **anon public** key
   - **service_role** key (keep this one secret — never share it)

### 2. Run the database migrations

In the Supabase dashboard, open **SQL Editor**, and run each file in
`supabase/migrations/` **in order** — paste the contents of one file,
click Run, then move to the next:

1. `0001_init.sql` — creates all the tables (organizations, employees,
   pay runs, etc).
2. `0002_seed_2026_tax_tables.sql` — loads the 2026 CRA/Revenu Québec tax
   rates.
3. `0003_rls.sql` — turns on Row Level Security so one company's payroll
   data is never visible to another.
4. `0004_audit_log.sql` — turns on audit logging and locks finalized pay
   runs against edits.

Run them in that exact order — later files depend on tables and
functions the earlier ones create.

### 3. Configure the app locally

```bash
npm install
cp apps/web/.env.local.example apps/web/.env.local
```

Open `apps/web/.env.local` and paste in the three values from step 1
(Project URL, anon key, service_role key).

### 4. Run it

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Sign up, create an
organization, add an employee, and try the paycheck preview on the
dashboard — that preview is pulling live tax rates out of your Supabase
database and running them through the calc engine.

### 5. Run the tests

```bash
npm test
```

This runs the payroll-calc engine's test suite (15 tests, regression-
checked against known-good paycheck values for Ontario and Quebec). Every
push should pass this before it ships — see `.github/workflows/ci.yml`.

## Deploying to Vercel

1. Push this repository to GitHub (see below).
2. In Vercel, **Add New → Project**, import the GitHub repo.
3. When Vercel asks for the root directory, set it to `apps/web`
   (this is a monorepo — the Next.js app doesn't live at the repo root).
4. Add the same three environment variables from step 1 above
   (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`) in Vercel's Project Settings →
   Environment Variables.
5. Deploy.

## Pushing this to GitHub

This repo is initialized locally with an initial commit but has not been
pushed anywhere yet. To push it:

```bash
git remote add origin https://github.com/<your-username>/sky-coin-payroll.git
git branch -M main
git push -u origin main
```

## Regenerating the tax table seed

If you ever change `packages/payroll-calc/src/fixtures/tax-table-2026.mjs`
(e.g. to add the 2027 tax year), regenerate the SQL seed file instead of
hand-editing it:

```bash
npm run seed:generate
```

This writes a new `supabase/migrations/000X_seed_<year>_tax_tables.sql`
you can run in the Supabase SQL Editor the same way as the others.

## What Phase 0 deliberately does *not* do yet

This scaffold proves the foundation works — real tax math, real
multi-tenant isolation, a real audit trail — but it is not the finished
product. Not yet built: running a full payroll (only the calc engine
itself is wired up, via the preview), pay stub generation/PDF, direct
deposit or any money movement, T4 generation or CRA filing, and the full
marketing site (that lives separately for now — the interactive
prototype you saw first). Those are the next phases on the roadmap.

## A note on security

`SUPABASE_SERVICE_ROLE_KEY` bypasses every Row Level Security rule in
the database. It's only ever used server-side (in `lib/supabase/admin.ts`,
which refuses to load in browser code). Never put it in a
`NEXT_PUBLIC_*` variable, never commit it, and never share it — anyone
with that key has unrestricted read/write access to every organization's
payroll data.

### Sensitive data at rest (encrypted fields)

Social Insurance Numbers, employee and employer bank details (institution,
transit, account), employer-debit bank snapshots, and the CRA payroll account
number are **encrypted in the app with AES-256-GCM** before they are written;
the database stores `v1:<iv>:<tag>:<ciphertext>` only. Set
`PAYROLL_ENCRYPTION_KEY` (32 bytes, base64 or hex) in every environment —
production writes fail closed without it. Full SINs and bank account numbers are
only decrypted for owner/admin (plus an employee's own T4/ROE); bookkeepers and
employees see masked values.

- Setup, threat model, and covered columns: [`docs/field-encryption.md`](docs/field-encryption.md)
- Backfill existing plaintext rows: `node apps/web/scripts/backfill-field-encryption.mjs` (dry run) then `--apply`
- Key rotation: `--reencrypt --apply` with the old key in `PAYROLL_ENCRYPTION_KEY_PREVIOUS`
- Migration: `supabase/migrations/0026_field_encryption.sql`

Still plaintext (documented in `docs/field-encryption.md`): employee names,
emails and addresses, pay/TD1 amounts, organization identity fields, and the
`skywire_api_key` integration credential.
