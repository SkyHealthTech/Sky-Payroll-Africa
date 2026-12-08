# Nigeria region scaffold

This folder is the boundary for Nigeria-specific behaviour in Sky Payroll Africa.

Nothing here is wired into the app yet. The goal is to keep Nigerian payer,
currency, locale and compliance rules out of the Canadian code path.

## Planned contents

- `payer/` — adapters for self-pay, private HMOs, state schemes and NHIA.
- `tariff/` — benefit/tariff schedules with effective dates and owners.
- `payments/` — Paystack/Flutterwave/Monnify/bank-transfer adapters.
- `locale/` — English (Nigeria), then Hausa/Yoruba/Igbo if prioritised.
- `compliance/` — NDPA 2023, NHIA and CBN notes, with counsel review.

## Rules

- Do not copy Canadian payer credentials or claim formats here.
- Do not invent Nigerian fee codes or tariffs; load a signed schedule.
- Every adapter gets a contract test and a named owner.
- A country is not “supported” until a pilot clinic has submitted and reconciled
  a real claim end to end.
