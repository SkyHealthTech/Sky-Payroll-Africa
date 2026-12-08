# Nigeria — first market notes

Nigeria is the beachhead, not the whole of Africa. These notes are a starting
point for product and engineering decisions; they are not legal, tax or clinical
advice.

## Why Nigeria first

- Large private and public outpatient market, with clinics already buying
  practice-management software.
- Strong mobile-first behaviour, mobile money and bank-transfer rails.
- English is the working language for most clinical and billing software.
- A growing health-insurance market (NHIA, state schemes, private HMOs) that
  still runs on a lot of manual reconciliation.

## What “Nigeria billing” actually means

There is no single national claim format like Ontario’s MCEDT. Expect several
payer models:

1. **Self-pay / cash** — the patient pays at the desk or by transfer.
2. **Private HMOs and insurers** — pre-authorisation, tariff schedules,
   co-pay, claim batches, remittance advices and reconciliation.
3. **NHIA and state health-insurance schemes** — enrolment, eligibility,
   provider payment models and state-level rules.
4. **Employer / corporate schemes** — panels, caps and monthly invoicing.

Sky Claims Africa should model these as **payer adapters**, not as one
“Nigeria” switch. The first adapter should be chosen only after a signed pilot
clinic or HMO confirms its format.

## Product decisions to make before coding

- Which payer is the first integration: cash, a named HMO, a state scheme, or
  NHIA?
- Which tariff / benefit schedule will be loaded, and who owns updates?
- Is the clinic paid by fee-for-service, capitation, or a mix?
- Which identity do patients use: phone number, NHIA number, hospital number,
  or a combination?
- Which payments: cash, bank transfer, Paystack/Flutterwave/Monnify, USSD,
  or POS?
- Which languages ship first: English only, or English + Hausa/Yoruba/Igbo?
- Where does data live: Nigeria, another African region, or a cloud region
  acceptable under NDPA 2023?

## Compliance areas to review with Nigerian counsel

- **NDPA 2023** (Nigeria Data Protection Act) and NDPC registration/DPIA duties.
- **NHIA Act 2022** and state health-insurance laws.
- **CBN** rules for payments, if Sky Wire handles funds.
- **FIRS** and state tax rules for payroll and invoicing.
- **Medical and dental council / licensing** rules for clinical content.

Do not copy Canadian privacy language (PIPEDA/PHIPA) into patient-facing
Nigeria documents without review.

## Delivery approach

1. Copy the baseline (done).
2. Strip Canadian payer routes from the Africa runtime; keep them under a
   `canada` reference adapter.
3. Build a Nigeria `regions/ng` adapter with a fake payer first, then one real
   HMO/state scheme pilot.
4. Add NGN currency, Africa/Lagos timezone, English (Nigeria) locale.
5. Add low-bandwidth and mobile-money paths before scaling.
