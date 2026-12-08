"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "../supabase/server";
import { requireCurrentOrg } from "../dal";
import { initiateEmployerDebit } from "../skywire/client";
import { FieldEncryptionError, encryptField } from "../crypto/field-encryption";
import { decryptBankColumnsStrict, type BankValues } from "../sensitive-fields";

export interface SendPayrollResult {
  error?: string;
  /** Set when some employees were skipped (missing bank details) but others succeeded */
  warning?: string;
  batchId?: string;
  /** true = payment is scheduled for a future date (not yet disbursed) */
  scheduled?: boolean;
  paymentDate?: string;
  /** true = employer's own bank details are missing in Settings → Sky Wire debit step will be skipped */
  orgBankMissing?: boolean;
  /** true = EFT method chosen — pay run is ready, employer must download + upload EFT file */
  eftReady?: boolean;
  /** Sky Wire platform fee charged for this run (only when method === 'skywire') */
  platformFee?: number;
  /**
   * true = Stripe ACSS mandate requires microdeposit verification before the employer debit
   * can be collected. Employee EFT will fire automatically once verified.
   */
  requiresVerification?: boolean;
  /** Stripe client secret — pass to Stripe.js to redirect the employer to the verification page */
  verificationClientSecret?: string;
  /**
   * true = employer ACSS debit is in progress (collecting).
   * Employee EFT file will be auto-generated and emailed once Stripe confirms.
   */
  collecting?: boolean;
}

/**
 * Schedule a future payroll payment date + collect from employer bank.
 * Called separately from disbursement (which fires on the payment date).
 */
export async function schedulePayroll(
  payRunId: string,
  paymentDate: string,
): Promise<{ error?: string; ok?: boolean }> {
  const org = await requireCurrentOrg();
  if (org.role !== "owner" && org.role !== "admin") {
    return { error: "Only an owner or admin can schedule payroll." };
  }

  const supabase = await createClient();
  const { data: payRun } = await supabase
    .from("pay_runs")
    .select("id, organization_id, status")
    .eq("id", payRunId)
    .maybeSingle();

  if (!payRun || payRun.organization_id !== org.organizationId) return { error: "Pay run not found." };
  if (payRun.status === "draft") return { error: "Approve the pay run first." };

  await supabase
    .from("pay_runs")
    .update({ payment_date: paymentDate, payment_status: "scheduled" })
    .eq("id", payRunId);

  revalidatePath(`/dashboard/payroll/${payRunId}`);
  return { ok: true };
}

/**
 * 1-click payroll disbursement via Sky Wire.
 *
 * Reads the approved pay run lines + employee bank details, fires a batch
 * to Sky Wire, and records the results in disbursement_batches /
 * disbursements so the operator can track each payment.
 *
 * Idempotent: if a batch already exists for this pay run, returns an error
 * rather than double-paying.
 */
// SKY_WIRE_PLATFORM_FEE kept for future analytics/reporting (not charged directly in decoupled flow)
const SKY_WIRE_PLATFORM_FEE = 8.50;
void SKY_WIRE_PLATFORM_FEE;

export async function sendPayroll(
  payRunId: string,
  opts?: { paymentDate?: string; method?: "skywire" | "eft" },
): Promise<SendPayrollResult> {
  const method = opts?.method ?? "skywire";
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  if (org.role !== "owner" && org.role !== "admin") {
    return { error: "Only an owner or admin can send payroll." };
  }

  const today = new Date().toISOString().slice(0, 10);
  const effectivePaymentDate = opts?.paymentDate ?? today;

  // Pay run must be approved (not draft, not void)
  const { data: payRun } = await supabase
    .from("pay_runs")
    .select("id, organization_id, status, period_start, period_end, payment_date, payment_status")
    .eq("id", payRunId)
    .maybeSingle();

  if (!payRun || payRun.organization_id !== org.organizationId) {
    return { error: "Pay run not found." };
  }
  if (payRun.status === "draft") {
    return { error: "Approve the pay run before sending it." };
  }
  if (payRun.status === "void") {
    return { error: "This pay run is void and cannot be disbursed." };
  }

  // Save payment date to pay run
  if (effectivePaymentDate !== (payRun as any).payment_date) {
    await supabase
      .from("pay_runs")
      .update({ payment_date: effectivePaymentDate })
      .eq("id", payRunId);
  }

  // If payment date is in the future, schedule it instead of sending now
  if (effectivePaymentDate > today) {
    await supabase
      .from("pay_runs")
      .update({ payment_date: effectivePaymentDate, payment_status: "scheduled" })
      .eq("id", payRunId);
    revalidatePath(`/dashboard/payroll/${payRunId}`);
    return {
      scheduled: true,
      paymentDate: effectivePaymentDate,
      warning: `Payroll is scheduled for ${effectivePaymentDate}. Funds will be collected from the employer and released to employees on that date.`,
    };
  }

  // ── EFT method: skip Sky Wire batch, prepare pay run for EFT file download ─
  if (method === "eft") {
    // Mark pay run as paid with eft_pending payment status.
    // The employer downloads the CPA 005 EFT file and uploads it to their bank.
    await supabase
      .from("pay_runs")
      .update({
        status: "paid",
        payment_date: effectivePaymentDate,
        payment_status: "eft_pending",
      })
      .eq("id", payRunId);
    revalidatePath(`/dashboard/payroll/${payRunId}`);
    revalidatePath("/dashboard/payroll");
    return { eftReady: true };
  }

  // Idempotency guard: check employer_debits status to prevent double-send
  const { data: existingDebit } = await supabase
    .from("employer_debits")
    .select("id, status")
    .eq("pay_run_id", payRunId)
    .maybeSingle();

  if (existingDebit) {
    if (existingDebit.status === "collected") {
      return { error: "Employer debit already collected — employee EFT is being processed." };
    }
    if (existingDebit.status === "processing") {
      return {
        collecting: true,
        requiresVerification: payRun.payment_status === "requires_verification",
      };
    }
    // "failed" → allow retry below
  }

  // Sky Wire credentials — server-side env vars, same key for all orgs.
  // Set SKYWIRE_API_KEY in Vercel environment variables (never expose to client).
  const skyWireApiKey = process.env.SKYWIRE_API_KEY ?? "";
  const skyWireEndpoint = process.env.SKYWIRE_ENDPOINT ?? "https://wire.skyhealthtech.ca";

  if (!skyWireApiKey) {
    return {
      error:
        "Sky Wire is not configured on this server. Add SKYWIRE_API_KEY to your environment variables.",
    };
  }

  // Pull total payroll amount from employer's bank account into holding.
  // Requires org to have bank details saved. Organizations use eft_ prefix per migration 0007.
  const { data: orgDetails } = await supabase
    .from("organizations")
    .select("name, eft_institution, eft_transit, eft_account, skywire_api_key, skywire_endpoint, stripe_customer_id")
    .eq("id", org.organizationId)
    .maybeSingle();

  // Get the org owner's email so Stripe can send mandate + verification emails.
  // supabase.auth.getUser() reads from the session cookie — always the current user.
  const { data: { user: currentUser } } = await supabase.auth.getUser();
  const orgOwnerEmail = currentUser?.email ?? undefined;

  const hasOrgBank = orgDetails?.eft_institution && orgDetails?.eft_transit && orgDetails?.eft_account;

  // Decrypt the employer account for the Sky Wire debit. The action is
  // owner/admin-only, but the DB stores ciphertext; a failure fails closed
  // (no debit, no plaintext fallback).
  let orgBank: BankValues | null = null;
  let employerDebitSnapshot: {
    bank_institution: string;
    bank_transit: string;
    bank_account: string;
  } | null = null;

  if (hasOrgBank) {
    try {
      orgBank = decryptBankColumnsStrict({
        eft_institution: orgDetails!.eft_institution!,
        eft_transit: orgDetails!.eft_transit!,
        eft_account: orgDetails!.eft_account!,
      });
    } catch (error) {
      console.error(
        "[disbursements] could not decrypt employer bank details:",
        error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
      );
      return {
        error:
          "Your saved banking details could not be decrypted. Ask an administrator to check " +
          "PAYROLL_ENCRYPTION_KEY, then re-enter them in Settings → Direct deposit.",
      };
    }

    if (
      !orgBank.institution || !/^\d{3}$/.test(orgBank.institution) ||
      !orgBank.transit || !/^\d{5}$/.test(orgBank.transit) ||
      !orgBank.account || !/^\d{1,12}$/.test(orgBank.account)
    ) {
      return {
        error:
          "Your saved banking details are invalid (institution 3 digits, transit 5 digits, " +
          "account 1–12 digits). Re-enter them in Settings → Direct deposit.",
      };
    }

    // employer_debits stores a snapshot of the employer account for the debit
    // attempt — encrypt it exactly like the source columns, never plaintext.
    try {
      employerDebitSnapshot = {
        bank_institution: encryptField(orgBank.institution) ?? "",
        bank_transit: encryptField(orgBank.transit) ?? "",
        bank_account: encryptField(orgBank.account) ?? "",
      };
    } catch (error) {
      console.error(
        "[disbursements] could not encrypt employer debit snapshot:",
        error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
      );
      return {
        error:
          "Banking details could not be encrypted (PAYROLL_ENCRYPTION_KEY missing or invalid). " +
          "Nothing was sent.",
      };
    }
  }

  // Track whether Stripe needs microdeposit verification for the employer debit
  let debitRequiresVerification = false;
  let debitVerificationClientSecret: string | undefined;

  // The employer debit amount is the sum of net pay on this run. pay_runs has no
  // total column, so compute it from the lines (this is what the missing
  // `totalAmount` was meant to be).
  const { data: runLines } = await supabase
    .from("pay_run_lines")
    .select("net")
    .eq("pay_run_id", payRunId);
  const totalAmount = (runLines ?? []).reduce(
    (sum: number, line: { net: number | string | null }) => sum + Number(line.net ?? 0),
    0,
  );
  if (totalAmount <= 0) {
    return { error: "This pay run has no net pay to disburse." };
  }

  if (orgBank && employerDebitSnapshot && skyWireApiKey) {
    try {
      const debitRef = `EMPLOYER-DEBIT-${payRun.period_start}-${payRunId.slice(0, 8)}`;
      // Pass the cached Stripe customer ID (if any) so Sky Wire reuses the existing mandate.
      // On first run this will be null; Sky Wire creates the customer and returns the ID.
      const debitResult = await initiateEmployerDebit(
        {
          name: orgDetails!.name ?? "Employer",
          email: orgOwnerEmail,
          institution: orgBank.institution!,
          transit: orgBank.transit!,
          account: orgBank.account!,
        },
        totalAmount,
        effectivePaymentDate,
        skyWireApiKey,
        orgDetails?.skywire_endpoint ?? skyWireEndpoint,
        debitRef,
        orgDetails?.stripe_customer_id ?? null,   // ← reuse existing Stripe customer if available
      );

      // Persist the Stripe customer ID for future payroll runs
      if (debitResult.stripeCustomerId && debitResult.stripeCustomerId !== orgDetails?.stripe_customer_id) {
        await supabase
          .from("organizations")
          .update({ stripe_customer_id: debitResult.stripeCustomerId })
          .eq("id", org.organizationId);
      }

      // Record the debit attempt (employer_debits table uses bank_ column names per migration 0018)
      await supabase.from("employer_debits").upsert({
        organization_id: org.organizationId,
        pay_run_id: payRunId,
        amount: totalAmount,
        ...employerDebitSnapshot,
        status: debitResult.status === "failed" ? "failed" : "processing",
        skywire_debit_id: debitResult.debitId,
        // Store the Stripe PI ID so the webhook can look up this record
        // when the ACSS debit settles (payment_intent.succeeded / .payment_failed)
        stripe_pi_id: debitResult.stripePiId ?? null,
        scheduled_date: effectivePaymentDate,
      }, { onConflict: "pay_run_id" });

      await supabase
        .from("pay_runs")
        .update({
          payment_status: debitResult.status === "requires_action" ? "requires_verification"
                        : debitResult.status === "failed"          ? "debit_failed"
                        : "collecting",
        })
        .eq("id", payRunId);

      // If Stripe requires microdeposit verification, capture it to surface to the caller.
      // We continue with the employee batch so ledger entries are created, but we will
      // surface the verification requirement in the UI so the employer completes it.
      if (debitResult.status === "requires_action") {
        debitRequiresVerification = true;
        debitVerificationClientSecret = debitResult.clientSecret;
        console.info(
          `Employer bank verification required (microdeposits). ` +
          `Stripe PI: ${debitResult.stripePiId}. ` +
          `Employer must verify at Sky Wire → Settings → Bank Verification.`
        );
      }

    } catch (debitErr) {
      // Non-fatal — log and continue. Employer can submit CPA EFT file manually.
      // Provider error bodies can echo the request (plaintext bank details), so
      // log only the error type.
      console.warn(
        "Employer debit failed (non-blocking):",
        debitErr instanceof Error ? debitErr.name : "UnknownError",
      );
    }
  }

  // ── Employer debit initiated — employee EFT fires from Stripe webhook ────────
  // Once Stripe fires payment_intent.succeeded, executeEmployeeDisbursement()
  // in lib/payroll-auto-disburse.ts will:
  //   - call Sky Wire initiateBatch
  //   - build the CPA 005 EFT file
  //   - email it to the org owner
  //   - set pay_run.payment_status = "eft_sent"

  revalidatePath(`/dashboard/payroll/${payRunId}`);
  revalidatePath("/dashboard/payroll");

  if (debitRequiresVerification) {
    return {
      requiresVerification: true,
      verificationClientSecret: debitVerificationClientSecret,
      orgBankMissing: !hasOrgBank,
    };
  }

  return {
    collecting: true,
    orgBankMissing: !hasOrgBank,
  };
}
