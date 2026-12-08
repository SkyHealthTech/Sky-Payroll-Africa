"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { calcPeriod, employeePeriodGross } from "@skycoin/payroll-calc";
import type { PayFrequency, ProvinceCode, TaxTableVersion, YtdBeforePeriod } from "@skycoin/payroll-calc";
import { createClient } from "../supabase/server";
import { requireCurrentOrg, verifySession } from "../dal";
import { upsertRemittanceForPayRun } from "./remittances";

export interface PayRunFormState {
  error?: string;
}

/**
 * Starts a new pay run for the organization's current pay period. If a
 * draft is already in progress, sends the user back to it instead of
 * creating a second one — a pay run should be finished (or explicitly
 * restarted) before another begins.
 */
export async function createPayRun(_prevState: PayRunFormState, formData: FormData): Promise<PayRunFormState> {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: existingDraft } = await supabase
    .from("pay_runs")
    .select("id")
    .eq("organization_id", org.organizationId)
    .eq("status", "draft")
    .maybeSingle();

  if (existingDraft) {
    redirect(`/dashboard/payroll/${existingDraft.id}`);
  }

  const periodStart = String(formData.get("period_start") ?? "");
  const periodEnd = String(formData.get("period_end") ?? "");

  if (!periodStart || !periodEnd) {
    return { error: "Pick both a start and end date for the pay period." };
  }
  if (periodEnd < periodStart) {
    return { error: "The period end date can't be before the start date." };
  }

  const session = await verifySession();
  const { data, error } = await supabase
    .from("pay_runs")
    .insert({
      organization_id: org.organizationId,
      period_start: periodStart,
      period_end: periodEnd,
      frequency: org.payFrequency,
      created_by: session.userId,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: error?.message ?? "Couldn't start the pay run." };
  }

  revalidatePath("/dashboard/payroll");
  redirect(`/dashboard/payroll/${data.id}`);
}

/**
 * Prices every active employee for this pay run and (re)writes
 * pay_run_lines. Safe to call more than once while the run is still a
 * draft — each call replaces the previous lines outright, which is how a
 * mistake in submitted hours gets fixed before approval. Once the run
 * leaves draft, the database's own immutability trigger refuses further
 * writes here regardless of what the app does.
 */
export async function calculateLines(
  payRunId: string,
  _prevState: PayRunFormState,
  formData: FormData,
): Promise<PayRunFormState> {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: payRun, error: payRunError } = await supabase
    .from("pay_runs")
    .select("id, organization_id, period_start, period_end, frequency, status")
    .eq("id", payRunId)
    .maybeSingle();

  if (payRunError || !payRun || payRun.organization_id !== org.organizationId) {
    return { error: "Pay run not found." };
  }
  if (payRun.status !== "draft") {
    return { error: "This pay run is already locked in and can't be recalculated." };
  }

  const { data: employees, error: employeesError } = await supabase
    .from("employees")
    .select("id, first_name, last_name, province, pay_type, hourly_rate, hours_per_period, annual_salary")
    .eq("organization_id", org.organizationId)
    .eq("status", "active");

  if (employeesError) {
    return { error: employeesError.message };
  }
  if (!employees || employees.length === 0) {
    return { error: "No active employees to pay — add one first." };
  }

  const year = payRun.period_start.slice(0, 4);
  const { data: taxTableRow, error: taxTableError } = await supabase
    .from("tax_table_versions")
    .select("id, data")
    .eq("year", year)
    .eq("jurisdiction_scope", "CA")
    .maybeSingle();

  if (taxTableError || !taxTableRow) {
    return { error: `No ${year} tax table has been loaded yet — that has to be seeded before payroll can run.` };
  }
  const taxTable = taxTableRow.data as TaxTableVersion;

  // Year-to-date figures, computed from every OTHER approved/paid run this
  // calendar year — never from draft runs, which don't represent money that
  // actually moved yet.
  const { data: priorRuns } = await supabase
    .from("pay_runs")
    .select("id")
    .eq("organization_id", org.organizationId)
    .neq("id", payRunId)
    .in("status", ["approved", "paid"])
    .gte("period_start", `${year}-01-01`)
    .lte("period_start", `${year}-12-31`);

  const priorRunIds = (priorRuns ?? []).map((r) => r.id);
  const ytdByEmployee = new Map<string, YtdBeforePeriod>();

  if (priorRunIds.length > 0) {
    const { data: priorLines } = await supabase
      .from("pay_run_lines")
      .select("employee_id, gross, cpp_base, cpp2, ei")
      .in("pay_run_id", priorRunIds);

    for (const line of priorLines ?? []) {
      const existing = ytdByEmployee.get(line.employee_id) ?? { gross: 0, cppBase: 0, cpp2: 0, ei: 0 };
      ytdByEmployee.set(line.employee_id, {
        gross: existing.gross + Number(line.gross),
        cppBase: existing.cppBase + Number(line.cpp_base),
        cpp2: existing.cpp2 + Number(line.cpp2),
        ei: existing.ei + Number(line.ei),
      });
    }
  }

  const frequency = payRun.frequency as PayFrequency;
  const rows = employees.map((emp) => {
    const hours =
      emp.pay_type === "hourly"
        ? parseFloat(String(formData.get(`hours_${emp.id}`) ?? emp.hours_per_period)) || 0
        : 0;
    const overtimeHours =
      emp.pay_type === "hourly"
        ? parseFloat(String(formData.get(`ot_hours_${emp.id}`) ?? "0")) || 0
        : 0;

    const { gross, overtimeGross } = employeePeriodGross({
      payType: emp.pay_type as "hourly" | "salary",
      annualSalary: Number(emp.annual_salary),
      hourlyRate: Number(emp.hourly_rate),
      hours,
      overtimeHours,
      frequency,
    });

    const ytdBefore = ytdByEmployee.get(emp.id) ?? { gross: 0, cppBase: 0, cpp2: 0, ei: 0 };

    const result = calcPeriod({
      periodGross: gross,
      province: emp.province as ProvinceCode,
      frequency,
      ytdBefore,
      taxTable,
    });

    return {
      pay_run_id: payRunId,
      employee_id: emp.id,
      tax_table_version_id: taxTableRow.id,
      hours,
      overtime_hours: overtimeHours,
      overtime_gross: overtimeGross,
      gross: result.gross,
      cpp_base: result.cppBase,
      cpp2: result.cpp2,
      ei: result.ei,
      federal_tax: result.fedTax,
      provincial_tax: result.provTax,
      total_deductions: result.totalDeductions,
      net: result.net,
      employer_cpp: result.employerCpp,
      employer_cpp2: result.employerCpp2,
      employer_ei: result.employerEi,
      vacation_accrued: result.gross * (org.vacationRate / 100),
    };
  });

  // Replace outright rather than upsert — dropping an employee who went
  // inactive between calculations should drop their line too.
  const { error: deleteError } = await supabase.from("pay_run_lines").delete().eq("pay_run_id", payRunId);
  if (deleteError) {
    return { error: deleteError.message };
  }

  const { error: insertError } = await supabase.from("pay_run_lines").insert(rows);
  if (insertError) {
    return { error: insertError.message };
  }

  revalidatePath(`/dashboard/payroll/${payRunId}`);
  return {};
}

/**
 * Permanently deletes a draft pay run. Only drafts can be removed — once
 * a run is approved the immutability guarantee makes deletion meaningless
 * (and dangerous). Use this to cancel a run that was started with wrong
 * dates or the wrong employees.
 */
export async function deletePayRun(payRunId: string): Promise<{ error?: string }> {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: payRun } = await supabase
    .from("pay_runs")
    .select("id, organization_id, status")
    .eq("id", payRunId)
    .maybeSingle();

  if (!payRun || payRun.organization_id !== org.organizationId) {
    return { error: "Pay run not found." };
  }
  if (payRun.status !== "draft") {
    return { error: "Only draft pay runs can be deleted." };
  }

  // Lines first — FK constraint
  await supabase.from("pay_run_lines").delete().eq("pay_run_id", payRunId);

  const { error } = await supabase
    .from("pay_runs")
    .delete()
    .eq("id", payRunId)
    .eq("organization_id", org.organizationId)
    .eq("status", "draft");

  if (error) return { error: error.message };

  revalidatePath("/dashboard/payroll");
  redirect("/dashboard/payroll");
}

/**
 * Locks the pay run in. From this point the database's immutability
 * trigger refuses any edit to its lines — this is what makes a pay stub
 * trustworthy after the fact.
 */
export async function approvePayRun(payRunId: string): Promise<{ error?: string }> {
  const org = await requireCurrentOrg();
  const session = await verifySession();
  const supabase = await createClient();

  const { data: lines } = await supabase.from("pay_run_lines").select("id").eq("pay_run_id", payRunId).limit(1);

  if (!lines || lines.length === 0) {
    return { error: "Calculate the pay run before approving it." };
  }

  const { error } = await supabase
    .from("pay_runs")
    .update({ status: "approved", approved_by: session.userId, approved_at: new Date().toISOString() })
    .eq("id", payRunId)
    .eq("organization_id", org.organizationId)
    .eq("status", "draft");

  if (error) {
    return { error: error.message };
  }

  await upsertRemittanceForPayRun(payRunId);

  revalidatePath(`/dashboard/payroll/${payRunId}`);
  revalidatePath("/dashboard/payroll");
  return {};
}
