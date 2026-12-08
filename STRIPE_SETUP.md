# Sky Payroll — Stripe Setup Guide

Everything you need to activate billing, including annual plans, Vercel renaming, and how employees clock in.

---

## 1. Run the database migration ✅ (already done in Step 1)

If you haven't yet, run `0011_billing.sql` in Supabase → SQL Editor.

---

## 2. Create products in Stripe — Monthly AND Annual

Go to **stripe.com → Dashboard → Product catalogue → + Add product**.

You need to create **6 price objects** total — one monthly and one annual for each tier.

### Starter ($7.50/month · $75/year)
Create one product called **"Sky Payroll Starter"**, then add two prices:

| Price | Amount | Billing |
|-------|--------|---------|
| Monthly | $7.50 CAD | Recurring · Monthly |
| Annual  | $75.00 CAD | Recurring · Yearly |

Copy both Price IDs (they look like `price_1AbCdE...`).

### Growth ($24/month · $240/year)
Create one product called **"Sky Payroll Growth"**, two prices:

| Price | Amount | Billing |
|-------|--------|---------|
| Monthly | $24.00 CAD | Recurring · Monthly |
| Annual  | $240.00 CAD | Recurring · Yearly |

### Scale ($49/month · $490/year)
Create one product called **"Sky Payroll Scale"**, two prices:

| Price | Amount | Billing |
|-------|--------|---------|
| Monthly | $49.00 CAD | Recurring · Monthly |
| Annual  | $490.00 CAD | Recurring · Yearly |

**Annual prices save customers ~17%** — this is shown as a badge in the billing UI when they toggle to Annual.

---

## 3. Add all 6 Price IDs + Stripe vars to Vercel

In **Vercel → your Sky Payroll project → Settings → Environment Variables**, add:

```
STRIPE_SECRET_KEY              = sk_live_...
STRIPE_WEBHOOK_SECRET          = whsec_...          (from Step 4)

STRIPE_PRICE_STARTER           = price_...          (Starter · monthly)
STRIPE_PRICE_STARTER_ANNUAL    = price_...          (Starter · yearly)

STRIPE_PRICE_GROWTH            = price_...          (Growth · monthly)
STRIPE_PRICE_GROWTH_ANNUAL     = price_...          (Growth · yearly)

STRIPE_PRICE_SCALE             = price_...          (Scale · monthly)
STRIPE_PRICE_SCALE_ANNUAL      = price_...          (Scale · yearly)
```

Copy the same vars into `apps/web/.env.local` for local development.

---

## 4. Set up the Stripe webhook ✅ (already done in Step 4)

Your webhook should already be pointing at `/api/billing/webhook` with these 4 events:
- `checkout.session.completed`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.payment_failed`

---

## About the "local testing" step — plain language

The `stripe listen` command in the original guide is **optional** and only for developers testing on their own computer. Here's what it does in plain terms:

> When Stripe processes a payment, it sends a notification (called a webhook) to your server. But if your server is running on your laptop (`localhost`), Stripe can't reach it from the internet. The Stripe CLI acts like a tunnel — it catches Stripe's notification and forwards it to your laptop.

**You don't need this at all for production.** Your webhook is already pointing at your Vercel URL, which Stripe can reach directly. The local testing step only matters if you're a developer running the app on your own machine and want to test the full payment flow without deploying first.

For your purposes: **skip it entirely** and just test with the SKYTEAM coupon on your live Vercel deployment.

---

## 5. Rename the Vercel project from "web" to "sky-payroll"

The project is likely called "web" because Vercel read the `package.json` name when it was first imported. We've already updated `package.json` to `"name": "sky-payroll"` — but Vercel won't auto-rename from that. You need to rename it manually:

1. Go to **vercel.com** and sign in
2. Click on the project that's currently named **"web"**
3. Click **Settings** (top nav)
4. Under **General**, find the **Project Name** field
5. Clear it and type `sky-payroll`
6. Click **Save**

That's it. Your custom domain (e.g. `payroll.skyhealthtech.ca`) stays exactly the same — renaming only affects the internal Vercel project name and the default `.vercel.app` preview URL.

> **If the Save button is greyed out:** make sure you're logged in as the project **Owner** (not just a team member). Only the owner can rename a project.

> **If the name is already taken** on Vercel: try `skyhealthtech-payroll` or `sky-payroll-app`.

---

## 6. How employees clock in and out

Employees need their own Sky Payroll account linked to their employee record. Here's the full flow:

### Step 1 — Employee signs up
Send each employee to:
```
https://payroll.skyhealthtech.ca/signup
```
They create an account with their name and email. They'll be asked to join an organization — they enter your organization's invite code (or you can add them manually, see below).

### Step 2 — Admin links their account to their employee record
Once the employee has signed up:
1. Go to **Dashboard → Employees**
2. Click the employee's name
3. You'll see a **"Link Sky Payroll account"** section — enter the employee's email address
4. Click **Link account** — the system looks them up and connects their login to their employee record

### Step 3 — Employee clocks in
The employee logs into Sky Payroll at their device (phone, tablet, shared office computer) and goes to:
```
Dashboard → Time
```
They see a big **▶ Clock in** button. Clicking it starts their shift timer. At the end of their shift they click **🛑 Clock out** and optionally enter break minutes.

### Step 4 — Admin approves
Admins see a **Pending approvals** table on the same Time page. Click **Approve** to sign off on each entry. Approved entries can later be attached to a pay run for hourly employees.

> **Tip:** for a shared office tablet, the employee just logs into their Sky Payroll account on the tablet, clocks in/out, and the next person logs in with their own account. Each person's time is tracked separately.

---

## 7. Test the full billing flow

1. Log in as the org owner → **Settings → Billing**
2. Toggle Monthly / Annual to confirm the pricing display changes
3. Click **Select** on any plan
4. Enter coupon code `SKYTEAM` at checkout (100% off, created in the Stripe dashboard)
5. Complete checkout — you're redirected back to Settings
6. Confirm the plan badge updates
7. Check Supabase → `organizations` table: `plan`, `plan_status`, and `stripe_subscription_id` should all be populated

---

## Pricing quick reference

| Tier    | Monthly (CAD) | Annual (CAD) | Employees     |
|---------|---------------|--------------|---------------|
| Starter | $7.50/mo      | $75/yr       | Up to 5       |
| Growth  | $24.00/mo     | $240/yr      | Up to 20      |
| Scale   | $49.00/mo     | $490/yr      | Unlimited     |
