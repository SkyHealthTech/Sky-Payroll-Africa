"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "../supabase/server";
import { requireCurrentOrg } from "../dal";

export interface OverrideFormState {
  error?: string;
  success?: boolean;
}

/**
 * Saves manual deduction overrides for a single pay_run_line.
 * Only works while the parent pay run is still a draft.
 *
 * Expects FormData keys:
 *   line_id           — pay_run_lines.id
 *   pay_run_id        — for the revalidatePath + ownership check
 *   cpp_override      — numeric or empty string (= clear override)
 *   cpp2_override     — numeric or empty string
 *   ei_override       — numeric or empty string
 *   federal_tax_override   — numeric or empty string
 *   provincial_tax_override — numeric or empty string
 *   extra_deductions  — numeric (default 0)
 *   extra_deductions_note — string
 */
export async function saveDeductionOverrides(
  _prevState: OverrideFormState,
  formData: FormData,
): Promise<OverrideFormState> {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const lineId    = String(formData.get("line_id") ?? "");
  const payRunId  = String(formData.get("pay_run_id") ?? "");

  if (!lineId || !payRunId) return { error: "Missing line or pay run ID." };

  // Verify the pay run is still a draft and belongs to this org
  const { data: payRun } = await supabase
    .from("pay_runs")
    .select("id, organization_id, status")
    .eq("id", payRunId)
    .maybeSingle();

  if (!payRun || payRun.organization_id !== org.organizationId) {
    return { error: "Pay run not found." };
  }
  if (payRun.status !== "draft") {
    return { error: "This pay run is locked and can no longer be edited." };
  }

  // Parse override values — empty string means "clear the override" (null)
  function parseOverride(key: string): number | null {
    const raw = String(formData.get(key) ?? "").trim();
    if (raw === "") return null;
    const n = parseFloat(raw);
    return isNaN(n) ? null : Math.max(0, n);
  }

  const extraDeductions = Math.max(0, parseFloat(String(formData.get("extra_deductions") ?? "0")) || 0);
  const extraNote       = String(formData.get("extra_deductions_note") ?? "").trim() || null;

  const cppOverride    = parseOverride("cpp_override");
  const cpp2Override   = parseOverride("cpp2_override");
  const eiOverride     = parseOverride("ei_override");
  const fedOverride    = parseOverride("federal_tax_override");
  const provOverride   = parseOverride("provincial_tax_override");

  // Re-fetch the current line to compute new totals
  const { data: line } = await supabase
    .from("pay_run_lines")
    .select("id, pay_run_id, gross, cpp_base, cpp2, ei, federal_tax, provincial_tax, vacation_accrued")
    .eq("id", lineId)
    .maybeSingle();

  if (!line || line.pay_run_id !== payRunId) {
    return { error: "Pay run line not found." };
  }

  // Effective deduction = override if set, else calculated
  const effectiveCpp   = cppOverride   ?? Number(line.cpp_base);
  const effectiveCpp2  = cpp2Override  ?? Number(line.cpp2);
  const effectiveEi    = eiOverride    ?? Number(line.ei);
  const effectiveFed   = fedOverride   ?? Number(line.federal_tax);
  const effectiveProv  = provOverride  ?? Number(line.provincial_tax);

  const totalDeductions = effectiveCpp + effectiveCpp2 + effectiveEi + effectiveFed + effectiveProv + extraDeductions;
  const net = Number(line.gross) - totalDeductions;

  const { error } = await supabase
    .from("pay_run_lines")
    .update({
      cpp_override:             cppOverride,
      cpp2_override:            cpp2Override,
      ei_override:              eiOverride,
      federal_tax_override:     fedOverride,
      provincial_tax_override:  provOverride,
      extra_deductions:         extraDeductions,
      extra_deductions_note:    extraNote,
      // Re-stamp totals so the approval step and stub PDF always reflect reality
      total_deductions:         totalDeductions,
      net:                      net,
    })
    .eq("id", lineId);

  if (error) return { error: error.message };

  revalidatePath(`/dashboard/payroll/${payRunId}`);
  return { success: true };
}

/**
 * Clears all overrides for a single line back to the calculated values.
 */
export async function clearDeductionOverrides(lineId: string, payRunId: string): Promise<{ error?: string }> {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: payRun } = await supabase
    .from("pay_runs")
    .select("id, organization_id, status")
    .eq("id", payRunId)
    .maybeSingle();

  if (!payRun || payRun.organization_id !== org.organizationId) return { error: "Pay run not found." };
  if (payRun.status !== "draft") return { error: "Pay run is locked." };

  // Restore original calculated totals
  const { data: line } = await supabase
    .from("pay_run_lines")
    .select("gross, cpp_base, cpp2, ei, federal_tax, provincial_tax")
    .eq("id", lineId)
    .maybeSingle();

  if (!line) return { error: "Line not found." };

  const totalDeductions = Number(line.cpp_base) + Number(line.cpp2) + Number(line.ei) + Number(line.federal_tax) + Number(line.provincial_tax);
  const net = Number(line.gross) - totalDeductions;

  const { error } = await supabase
    .from("pay_run_lines")
    .update({
      cpp_override:             null,
      cpp2_override:            null,
      ei_override:              null,
      federal_tax_override:     null,
      provincial_tax_override:  null,
      extra_deductions:         0,
      extra_deductions_note:    null,
      total_deductions:         totalDeductions,
      net,
    })
    .eq("id", lineId);

  if (error) return { error: error.message };

  revalidatePath(`/dashboard/payroll/${payRunId}`);
  return {};
}
