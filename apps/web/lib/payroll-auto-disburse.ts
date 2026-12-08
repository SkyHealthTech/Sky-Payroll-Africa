/**
 * Auto-disbursement after ACSS employer debit confirms.
 *
 * Called from the Stripe billing webhook (payment_intent.succeeded)
 * once Stripe confirms the employer's ACSS PAD has settled.
 *
 * Flow:
 *  1. Fetch pay run + org + pay lines
 *  2. Call Sky Wire initiateBatch → Sky Wire calls Rotessa → EFT credits submitted automatically
 *  3. Email org owner a confirmation that payments are being processed (no manual step)
 *  4. Update pay_run → status "paid", payment_status "eft_sent"
 *
 * Fully automated: no EFT file download or bank portal upload required.
 * Rotessa (Rail C) submits the CPA EFT credits to the banking network on behalf of Sky Wire.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { initiateBatch } from "./skywire/client";
import { sendPayrollSentEmail } from "./email";
import { FieldEncryptionError } from "./crypto/field-encryption";
import { decryptBankColumnsStrict, type BankValues } from "./sensitive-fields";

// SKY_WIRE_PLATFORM_FEE kept for future analytics/reporting
const SKY_WIRE_PLATFORM_FEE = 8.50;
void SKY_WIRE_PLATFORM_FEE;

/**
 * Execute employee EFT disbursement after ACSS employer debit confirms.
 * Uses service-role Supabase client (passed from webhook handler).
 * Non-throwing: logs errors internally and updates pay_run to "eft_failed" on error.
 */
export async function executeEmployeeDisbursement(
  payRunId: string,
  orgId: string,
  supabase: SupabaseClient,
): Promise<void> {
  // ── Guard: idempotency — skip if already disbursed ─────────────────────────
  const { data: payRun } = await supabase
    .from("pay_runs")
    .select("id, organization_id, status, period_start, period_end, payment_status")
    .eq("id", payRunId)
    .maybeSingle();

  if (!payRun || payRun.organization_id !== orgId) {
    console.error(`[auto-disburse] pay run ${payRunId} not found for org ${orgId}`);
    return;
  }

  // Don't re-run if employees were already paid
  if (payRun.payment_status === "eft_sent" || payRun.status === "paid") {
    console.info(`[auto-disburse] pay run ${payRunId} already paid (${payRun.payment_status}), skipping`);
    return;
  }

  // ── Check for existing disbursement batch (idempotency on retry) ───────────
  const { data: existingBatch } = await supabase
    .from("disbursement_batches")
    .select("id, status")
    .eq("pay_run_id", payRunId)
    .maybeSingle();

  if (existingBatch && (existingBatch.status === "completed" || existingBatch.status === "processing")) {
    console.info(`[auto-disburse] disbursement batch ${existingBatch.id} already ${existingBatch.status}, skipping`);
    return;
  }

  // ── Fetch org EFT + Sky Wire config ───────────────────────────────────────
  const { data: orgRow } = await supabase
    .from("organizations")
    .select("name, eft_institution, eft_transit, eft_account, eft_short_name, skywire_api_key, skywire_endpoint")
    .eq("id", orgId)
    .maybeSingle();

  const skyWireApiKey = (orgRow as any)?.skywire_api_key
    ?? process.env.SKYWIRE_API_KEY
    ?? "";
  const skyWireEndpoint = (orgRow as any)?.skywire_endpoint
    ?? process.env.SKYWIRE_ENDPOINT
    ?? "https://wire.skyhealthtech.ca";

  const orgName   = (orgRow as any)?.name ?? "Employer";

  // ── Fetch pay lines + employee bank details ────────────────────────────────
  const { data: lines, error: linesErr } = await supabase
    .from("pay_run_lines")
    .select("employee_id, net, employees ( first_name, last_name, eft_institution, eft_transit, eft_account )")
    .eq("pay_run_id", payRunId);

  if (linesErr || !lines || lines.length === 0) {
    console.error(`[auto-disburse] no pay lines for ${payRunId}:`, linesErr?.message);
    await supabase.from("pay_runs").update({ payment_status: "eft_failed" }).eq("id", payRunId);
    return;
  }

  type LineWithEmp = {
    employee_id: string;
    net: number;
    employees: {
      first_name: string;
      last_name: string;
      eft_institution: string | null;
      eft_transit: string | null;
      eft_account: string | null;
    } | null;
  };
  const typedLines = lines as unknown as LineWithEmp[];

  const payable = typedLines.filter(
    (l) => l.employees?.eft_institution && l.employees?.eft_transit && l.employees?.eft_account,
  );

  if (payable.length === 0) {
    console.error(`[auto-disburse] no employees with bank details for pay run ${payRunId}`);
    await supabase.from("pay_runs").update({ payment_status: "eft_failed" }).eq("id", payRunId);
    return;
  }

  // Decrypt employee bank details for the Sky Wire submission. The database
  // only holds ciphertext; a failure here aborts the batch rather than paying
  // the wrong account.
  const decrypted = new Map<string, BankValues>();
  const undecryptable: string[] = [];
  const invalid: string[] = [];
  for (const l of payable) {
    try {
      const bank = decryptBankColumnsStrict({
        eft_institution: l.employees!.eft_institution,
        eft_transit: l.employees!.eft_transit,
        eft_account: l.employees!.eft_account,
      });
      if (
        !bank.institution || !/^\d{3}$/.test(bank.institution) ||
        !bank.transit || !/^\d{5}$/.test(bank.transit) ||
        !bank.account || !/^\d{1,12}$/.test(bank.account)
      ) {
        invalid.push(l.employee_id);
        continue;
      }
      decrypted.set(l.employee_id, bank);
    } catch (error) {
      console.error(
        `[auto-disburse] could not decrypt bank details for employee ${l.employee_id}:`,
        error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
      );
      undecryptable.push(l.employee_id);
    }
  }

  if (undecryptable.length > 0 || invalid.length > 0) {
    await supabase.from("disbursement_batches").upsert({
      organization_id: orgId,
      pay_run_id: payRunId,
      status: "failed",
      total_amount: 0,
      employee_count: payable.length,
      error_message: undecryptable.length > 0
        ? "Banking details could not be decrypted (PAYROLL_ENCRYPTION_KEY misconfigured or rotated)."
        : "Banking details are invalid (institution 3 digits, transit 5 digits, account 1–12 digits).",
    }, { onConflict: "pay_run_id" });
    await supabase.from("pay_runs").update({ payment_status: "eft_failed" }).eq("id", payRunId);
    return;
  }

  const totalAmount = payable.reduce((s, l) => s + Number(l.net), 0);

  // ── Create / reset disbursement batch record ──────────────────────────────
  let batchId: string;
  if (existingBatch) {
    // Reset failed batch for retry
    await supabase.from("disbursement_batches").update({
      status: "processing",
      total_amount: totalAmount,
      employee_count: payable.length,
      error_message: null,
      skywire_batch_id: null,
      initiated_at: new Date().toISOString(),
    }).eq("id", existingBatch.id);
    batchId = existingBatch.id;
  } else {
    const { data: newBatch, error: batchErr } = await supabase
      .from("disbursement_batches")
      .insert({
        organization_id: orgId,
        pay_run_id: payRunId,
        status: "processing",
        total_amount: totalAmount,
        employee_count: payable.length,
      })
      .select("id")
      .single();

    if (batchErr || !newBatch) {
      console.error(`[auto-disburse] failed to create batch:`, batchErr?.message);
      await supabase.from("pay_runs").update({ payment_status: "eft_failed" }).eq("id", payRunId);
      return;
    }
    batchId = newBatch.id;
  }

  // ── Call Sky Wire initiateBatch (creates ledger records) ──────────────────
  let swResult;
  try {
    swResult = await initiateBatch(
      payable.map((l) => {
        const bank = decrypted.get(l.employee_id);
        return {
          employeeId:  l.employee_id,
          name:        `${l.employees!.first_name} ${l.employees!.last_name}`,
          amount:      Number(l.net),
          institution: bank?.institution ?? "",
          transit:     bank?.transit ?? "",
          account:     bank?.account ?? "",
          stripeAccountId: null,
        };
      }),
      skyWireApiKey,
      skyWireEndpoint,
      `PAYROLL-${payRun.period_start}-${payRunId.slice(0, 8)}`,
    );
  } catch (e) {
    // Log the failure kind only — provider error bodies can echo request
    // payloads, which contain plaintext bank account numbers.
    console.error(
      `[auto-disburse] Sky Wire batch failed for pay run ${payRunId} (${e instanceof Error ? e.name : "UnknownError"})`,
    );
    await supabase.from("disbursement_batches").update({
      status: "failed",
      error_message: "Sky Wire batch submission failed. Check server logs for the provider response.",
    }).eq("id", batchId);
    await supabase.from("pay_runs").update({ payment_status: "eft_failed" }).eq("id", payRunId);
    return;
  }

  // Write per-employee disbursement rows
  const disbursementRows = swResult.payments.map((p: { employeeId: string; paymentId: string }) => ({
    batch_id: batchId,
    employee_id: p.employeeId,
    amount: Number(payable.find((l) => l.employee_id === p.employeeId)?.net ?? 0),
    status: "processing" as const,
    skywire_payment_id: p.paymentId,
    completed_at: null,
  }));
  await supabase.from("disbursements").insert(disbursementRows);

  // Mark batch as processing
  await supabase.from("disbursement_batches").update({
    skywire_batch_id: swResult.batchId,
    status: "processing",
  }).eq("id", batchId);

  // ── Email confirmation to org owner ──────────────────────────────────────
  // Sky Wire (via Rotessa) has submitted the EFT credits to the banking network.
  // No manual step required — just let the owner know payments are en route.
  try {
    const { data: membership } = await supabase
      .from("memberships")
      .select("user_id")
      .eq("organization_id", orgId)
      .eq("role", "owner")
      .maybeSingle();

    if (membership?.user_id) {
      const { data: authUser } = await supabase.auth.admin.getUserById(membership.user_id);
      const ownerEmail = authUser?.user?.email;

      if (ownerEmail) {
        const { data: empRow } = await supabase
          .from("employees")
          .select("first_name, last_name")
          .eq("organization_id", orgId)
          .eq("user_id", membership.user_id)
          .maybeSingle();

        const ownerName = empRow
          ? `${(empRow as any).first_name} ${(empRow as any).last_name}`.trim()
          : ownerEmail.split("@")[0];

        const totalCents = Math.round(totalAmount * 100);

        await sendPayrollSentEmail({
          to: ownerEmail,
          ownerName,
          orgName,
          periodEnd: payRun.period_end,
          employeeCount: payable.length,
          totalAmountCents: totalCents,
        });

        console.info(`[auto-disburse] Payroll confirmation email sent to ${ownerEmail} for pay run ${payRunId}`);
      }
    }
  } catch (emailErr) {
    // Non-fatal — payments are already submitted; email is informational only
    console.error(`[auto-disburse] Confirmation email failed (non-blocking):`, emailErr);
  }

  // ── Finalize pay run ──────────────────────────────────────────────────────
  await supabase
    .from("pay_runs")
    .update({ status: "paid", payment_status: "eft_sent" })
    .eq("id", payRunId);

  console.info(`[auto-disburse] completed for pay run ${payRunId} — ${payable.length} employees, $${totalAmount.toFixed(2)} CAD submitted via Sky Wire`);
}
