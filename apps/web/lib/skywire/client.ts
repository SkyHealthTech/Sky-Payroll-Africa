/**
 * Sky Wire API client — production implementation.
 *
 * Sky Wire is Sky Health Technologies' registered PSP / MSB (FINTRAC RPAA).
 * This file calls the real Sky Wire REST API to initiate payroll disbursements.
 *
 * Configuration per organization (stored in organizations.skywire_api_key):
 *   endpoint: https://wire.skyhealthtech.ca (default)
 *   api_key:  sw_live_...  (generated in Sky Wire → Settings → API Keys)
 *
 * Swap this file only if switching to a different payment processor.
 * The rest of the app (disbursements.ts, etc.) never changes.
 */

export interface SkyWirePayment {
  employeeId: string;
  name: string;
  /** Net pay in CAD */
  amount: number;
  /**
   * CPA institution code — 3 digits (e.g. "003" = RBC).
   * Required unless stripeAccountId is provided (Stripe Connect rail).
   */
  institution: string;
  /**
   * 5-digit branch transit number.
   * Required unless stripeAccountId is provided.
   */
  transit: string;
  /**
   * Account number (up to 12 digits).
   * Required unless stripeAccountId is provided.
   */
  account: string;
  /**
   * Stripe Connect account ID (acct_xxx) for this employee.
   * When provided, Sky Wire pushes funds via stripe.transfers.create()
   * instead of queuing a CPA EFT item. The employee must have completed
   * Stripe Express onboarding (POST /api/v1/connect/onboard) first.
   * Employees without this field fall back to the CPA 005 EFT file.
   */
  stripeAccountId?: string | null;
}

export interface SkyWirePaymentResult {
  employeeId: string;
  paymentId: string;
  status: "processing";
}

export interface SkyWireBatchResult {
  batchId: string;
  internalBatchId: string;
  status: string;
  totalAmount: number;
  payments: SkyWirePaymentResult[];
}

export interface SkyWireDebitResult {
  debitId: string;
  status: "processing" | "requires_action" | "collected" | "failed";
  stripeStatus?: string;
  stripePiId?: string;
  /** Persist this on the organization record and pass back on future payroll runs. */
  stripeCustomerId?: string;
  stripeMandateId?: string;
  /** Present to Stripe.js when stripeStatus === 'requires_action' (microdeposit verification). */
  clientSecret?: string;
  /** Non-empty when Stripe failed — Sky Wire has fallen back to manual EFT. */
  stripeError?: string;
  fallback?: string;
  amount: number;
  scheduledDate: string;
}

export class SkyWireError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = "SkyWireError";
  }
}

/**
 * Initiate a payroll disbursement batch via Sky Wire.
 *
 * @param payments    List of employee payments to disburse.
 * @param apiKey      Sky Wire API key (sw_live_...) — from org settings.
 * @param endpoint    Sky Wire base URL (defaults to production).
 * @param reference   Optional idempotency key (e.g. "PAYROLL-2026-09-30").
 */
export async function initiateBatch(
  payments: SkyWirePayment[],
  apiKey: string,
  endpoint: string = "https://wire.skyhealthtech.ca",
  reference?: string,
): Promise<SkyWireBatchResult> {
  if (!apiKey || !apiKey.startsWith("sw_")) {
    throw new SkyWireError(
      "Invalid Sky Wire API key. Go to Sky Wire → Settings → API Keys to generate one, then paste it in Settings → Sky Wire here.",
    );
  }

  const url = `${endpoint.replace(/\/$/, "")}/api/v1/disbursements/batch`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        reference: reference ?? null,
        payments: payments.map((p) => ({
          employeeId: p.employeeId,
          name: p.name,
          amount: p.amount,
          institution: p.institution,
          transit: p.transit,
          account: p.account,
          ...(p.stripeAccountId ? { stripeAccountId: p.stripeAccountId } : {}),
        })),
      }),
    });
  } catch (err) {
    throw new SkyWireError(
      `Sky Wire network error: ${String(err)}. Check that wire.skyhealthtech.ca is reachable.`,
    );
  }

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new SkyWireError(
      `Sky Wire API error ${res.status}: ${(body as any)?.error ?? res.statusText}`,
      res.status,
      body,
    );
  }

  const data = body as SkyWireBatchResult;
  return {
    batchId: data.batchId,
    internalBatchId: data.internalBatchId,
    status: data.status ?? "processing",
    totalAmount: data.totalAmount ?? 0,
    payments: (data.payments ?? []).map((p) => ({
      employeeId: p.employeeId,
      paymentId: p.paymentId,
      status: "processing" as const,
    })),
  };
}

/**
 * Initiate a pull-debit from an employer's bank account into the Sky Wire holding account
 * via Stripe ACSS (Pre-Authorized Debit, Canadian). This is the "collect employer funds"
 * leg of the payroll flow.
 *
 * First run: Stripe creates an ACSS mandate and the PI may go to requires_action
 * (microdeposit verification). The returned clientSecret lets you redirect the employer
 * to Stripe's hosted verification page.
 *
 * Repeat runs: pass stripeCustomerId (returned from the first run and stored on the org)
 * so Sky Wire reuses the existing Stripe customer and mandate — no re-verification.
 *
 * @param employer            Employer name + bank routing details
 * @param amount              Total payroll amount in CAD
 * @param scheduledDate       ISO date (YYYY-MM-DD)
 * @param apiKey              Sky Wire API key (sw_live_...)
 * @param endpoint            Sky Wire base URL
 * @param reference           Idempotency key
 * @param stripeCustomerId    Cached Stripe cus_xxx from a previous run (optional)
 */
export async function initiateEmployerDebit(
  employer: {
    name: string;
    /** Org owner's email — passed to Stripe so it can send mandate + verification emails. */
    email?: string;
    institution: string;  // 3-digit CPA
    transit: string;      // 5-digit
    account: string;      // account number
  },
  amount: number,
  scheduledDate: string,
  apiKey: string,
  endpoint: string = "https://wire.skyhealthtech.ca",
  reference?: string,
  stripeCustomerId?: string | null,
): Promise<SkyWireDebitResult> {
  if (!apiKey || !apiKey.startsWith("sw_")) {
    throw new SkyWireError("Invalid Sky Wire API key.");
  }

  const url = `${endpoint.replace(/\/$/, "")}/api/v1/collections/debit`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        name: employer.name,
        ...(employer.email ? { email: employer.email } : {}),
        institution: employer.institution,
        transit: employer.transit,
        account: employer.account,
        amount,
        scheduledDate,
        reference: reference ?? null,
        ...(stripeCustomerId ? { stripeCustomerId } : {}),
      }),
    });
  } catch (err) {
    throw new SkyWireError(`Sky Wire network error: ${String(err)}`);
  }

  const body = await res.json().catch(() => ({}));
  const data = body as SkyWireDebitResult;

  // Sky Wire returns 200 even on Stripe failure (with status:'failed' + fallback message)
  // so we only throw on true HTTP errors.
  if (!res.ok) {
    throw new SkyWireError(
      `Sky Wire collection error ${res.status}: ${(body as any)?.error ?? res.statusText}`,
      res.status,
      body,
    );
  }

  return {
    debitId:          data.debitId,
    status:           data.status ?? "processing",
    stripeStatus:     data.stripeStatus,
    stripePiId:       data.stripePiId,
    stripeCustomerId: data.stripeCustomerId,
    stripeMandateId:  data.stripeMandateId,
    clientSecret:     data.clientSecret,
    stripeError:      data.stripeError,
    fallback:         data.fallback,
    amount:           data.amount ?? amount,
    scheduledDate:    data.scheduledDate ?? scheduledDate,
  };
}
