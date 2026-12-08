# Sky Payroll Africa

Nigeria-first payroll for clinics and small businesses, built on Sky Payroll.

> **Status: baseline copy, not production-ready.** This is a fresh-history copy of
> Sky Coin Payroll (Canada). The Canadian payer and compliance code is still in the tree for
> reference and is **not** wired for Nigeria. Do not use it with real patient data
> until the Nigeria adapter and a security/privacy review are complete.

## Why this repo exists

Sky Health Technologies is launching an Africa edition, starting with **Nigeria**.
The Canadian products remain the reference implementation; this repo is a clean
starting point so the Africa product can evolve without destabilising Canada.

## What is here

- The application source copied from the Canadian baseline.
- `regions/ng/` — Nigeria country scaffold (currency, timezone, payer notes).
- `docs/ENVIRONMENT.md` — environment and secrets rules.
- `docs/NIGERIA.md` — market, payer and compliance notes.
- `docs/CANADA_BASELINE.md` — the original Canadian README, for reference.

## What is not here yet

- A live Nigeria payer/HMO/NHIA integration.
- Nigerian tariff schedules, claim formats or remittance parsers.
- NGN pricing, tax or statutory payroll rules.
- A production Pxxl deployment and Africa domain.

## Getting started

```bash
npm install
cp .env.africa.example .env.local
npm run dev
```

Use a **new** Supabase project and a **new** Pxxl project. Do not point this app at
the Canadian database, domain or payer credentials.

## Deployment

Pxxl supports Next.js App Router. Configure the build/start commands and
environment variables in Pxxl, then point `payroll.skychamber.africa` at the project.
Remove or replace the Vercel-specific `vercel.json` cron entries before enabling
scheduled jobs.

## Ownership

Product: Sky Health Technologies. First market: Nigeria. Canadian baseline:
`Sky Coin Payroll (Canada)`. Keep the two products’ environments separate.
