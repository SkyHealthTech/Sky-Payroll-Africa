# Environment and secrets

This repository is a **fresh Sky Chamber Africa copy**. It is not connected to the
Canadian production environment. Use a separate Supabase project, a separate Pxxl
project and a separate domain. Never copy Canadian `.env` files, keys or payer
credentials into this repo.

## Files

| File | Purpose | Commit? |
|---|---|---|
| `.env.africa.example` | Safe placeholders for the Africa stack | Yes |
| `.env.local` | Your local values | **No** — gitignored |
| Pxxl project variables | Production/preview values | No — set in Pxxl |

Copy the example and fill it locally:

```bash
cp .env.africa.example .env.local
```

## Minimum variables

| Variable | Scope | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public | New Africa Supabase project, not Canada |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Safe anon key only |
| `SUPABASE_SERVICE_ROLE_KEY` | Server | Never expose to the browser |
| `NEXT_PUBLIC_APP_URL` | Public | The Africa domain, not `skyhealthtech.ca` |
| `SKY_CLAIMS_API_URL` | Server | Claims Africa URL |
| `SKY_CLAIMS_INTERNAL_SECRET` | Server | Long random value, shared only with Claims |
| `RESEND_API_KEY` | Server | Verify the Africa sending domain first |
| `PAYROLL_ENCRYPTION_KEY` | Server | Payroll only; back it up in a password manager |

## Rules

1. **One environment, one Supabase project.** Canada and Africa must not share a
   database, storage bucket or auth project.
2. **Never commit secrets.** `.env*` is gitignored except the example files.
3. **Do not reuse Canadian payer credentials.** Teleplan, MCEDT, EPiCS, GNB and
   CDAnet credentials are Canadian practice-specific and must not be copied.
4. **Pxxl variables are production variables.** Set them in the Pxxl dashboard;
   do not rely on a developer’s local `.env.local`.
5. **Rotate before go-live.** Generate new secrets for Africa; do not reuse the
   Canadian values.

## Pxxl notes

- Pxxl supports Next.js App Router projects. Set the build/start commands and
  Node version in the Pxxl project settings if detection is wrong.
- The current `vercel.json` cron entries are Canada/Vercel-specific. Replace them
  with the Pxxl scheduled-job equivalent before enabling payer polling.
- Do not commit `.next`, `node_modules` or build output.

## Canada baseline

The `docs/CANADA_BASELINE.md` file is the original README from the Canadian
repository. It explains the Canadian setup. It is reference only; following it
will point you at Canadian services and payer credentials.
