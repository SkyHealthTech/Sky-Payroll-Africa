"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "../supabase/server";
import { requireCurrentOrg, verifySession } from "../dal";

type RemitterType = "regular" | "threshold_1" | "threshold_2";

interface RemittancePeriod {
  start: string; // ISO date, inclusive
  end: string; // ISO date, inclusive
  dueDate: string; // ISO date
}

function toISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return toISO(d);
}

function isWeekend(iso: string): boolean {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

/**
 * A due date that lands on a weekend moves to the next business day, same
 * as CRA does for essentially all its deadlines. This does NOT account for
 * CRA-recognized public holidays (Sky Coin Payroll doesn't track those
 * yet) -- a holiday inside this window would push the real deadline a day
 * or more later than what's computed here.
 */
function rollForwardIfWeekend(iso: string): string {
  let result = iso;
  while (isWeekend(result)) result = addDays(result, 1);
  return result;
}

/** Advances by N working days (Mon-Fri), for threshold_2's "3rd working day after" rule. Same holiday caveat as rollForwardIfWeekend. */
function addWorkingDays(iso: string, days: number): string {
  let result = iso;
  let remaining = days;
  while (remaining > 0) {
    result = addDays(result, 1);
    if (!isWeekend(result)) remaining -= 1;
  }
  return result;
}

/** First day of the month a given date falls in, as an ISO date string. */
function monthStart(dateIso: string): string {
  return `${dateIso.slice(0, 7)}-01`;
}

/** Last day of the month a given (first-of-month) date falls in. */
function monthEnd(monthStartIso: string): string {
  const d = new Date(`${monthStartIso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return toISO(d);
}

/**
 * Which CRA remittance period a pay date falls into, and when that period
 * is due, based on the organization's CRA-assigned remitter type. Assumes
 * the pay date is the pay run's period_end -- see the caveat on
 * upsertRemittanceForPayRun below.
 *
 * Rules per https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/remitting-source-deductions/how-when-remit-due-dates.html:
 * - regular: whole calendar month, due the 15th of the next month.
 * - threshold_1: 1st-15th (due the 25th, same month) or 16th-end (due the
 *   10th of the next month).
 * - threshold_2: four ~weekly periods (1-7, 8-14, 15-21, 22-end), each due
 *   the 3rd working day after it ends.
 */
function remittancePeriodFor(payDateIso: string, remitterType: RemitterType): RemittancePeriod {
  const mStart = monthStart(payDateIso);
  const mEnd = monthEnd(mStart);
  const dayOfMonth = Number(payDateIso.slice(8, 10));
  const yearMonth = mStart.slice(0, 8); // "YYYY-MM-"

  if (remitterType === "threshold_2") {
    if (dayOfMonth <= 7) {
      const end = `${yearMonth}07`;
      return { start: `${yearMonth}01`, end, dueDate: addWorkingDays(end, 3) };
    }
    if (dayOfMonth <= 14) {
      const end = `${yearMonth}14`;
      return { start: `${yearMonth}08`, end, dueDate: addWorkingDays(end, 3) };
    }
    if (dayOfMonth <= 21) {
      const end = `${yearMonth}21`;
      return { start: `${yearMonth}15`, end, dueDate: addWorkingDays(end, 3) };
    }
    return { start: `${yearMonth}22`, end: mEnd, dueDate: addWorkingDays(mEnd, 3) };
  }

  if (remitterType === "threshold_1") {
    if (dayOfMonth <= 15) {
      return { start: `${yearMonth}01`, end: `${yearMonth}15`, dueDate: rollForwardIfWeekend(`${yearMonth}25`) };
    }
    const nextMonthStart = addDays(mEnd, 1);
    return {
      start: `${yearMonth}16`,
      end: mEnd,
      dueDate: rollForwardIfWeekend(`${nextMonthStart.slice(0, 8)}10`),
    };
  }

  // regular
  const nextMonthStart = addDays(mEnd, 1);
  return { start: mStart, end: mEnd, dueDate: rollForwardIfWeekend(`${nextMonthStart.slice(0, 8)}15`) };
}

/**
 * Recomputes and upserts the remittance owed for the CRA remittance period
 * a pay run's period falls in, from every approved/paid pay run in that
 * organization whose period lands in the same window -- not just the one
 * just approved, since more than one pay run can land in the same
 * remittance period (regular or accelerated). Called right after a pay
 * run is approved; safe to call more than once for the same period
 * (upsert).
 *
 * Assumes the pay date is the pay run's period_end -- there's no separate
 * "date actually paid" field yet, which is a reasonable simplification
 * for a first version but worth revisiting if an org's real pay date
 * regularly falls in a different month (or CRA period) than period_end.
 */
export async function upsertRemittanceForPayRun(payRunId: string): Promise<void> {
  const supabase = await createClient();

  const { data: payRun } = await supabase
    .from("pay_runs")
    .select("organization_id, period_end, organizations ( remitter_type )")
    .eq("id", payRunId)
    .maybeSingle();
  if (!payRun) return;

  const orgRow = Array.isArray(payRun.organizations) ? payRun.organizations[0] : payRun.organizations;
  const remitterType = (orgRow?.remitter_type ?? "regular") as RemitterType;

  const period = remittancePeriodFor(payRun.period_end, remitterType);
  const periodMonth = monthStart(payRun.period_end);

  const { data: runsInPeriod } = await supabase
    .from("pay_runs")
    .select("id")
    .eq("organization_id", payRun.organization_id)
    .in("status", ["approved", "paid"])
    .gte("period_end", period.start)
    .lte("period_end", period.end);

  const runIds = (runsInPeriod ?? []).map((r) => r.id);
  let amountOwed = 0;

  // Breakdown accumulators — stored individually so the UI can show the
  // PD7A-style split and so year-end reconciliation doesn't need to re-derive
  // them from pay_run_lines.
  let empCpp   = 0;
  let empCpp2  = 0;
  let erCpp    = 0;
  let erCpp2   = 0;
  let empEi    = 0;
  let erEi     = 0;
  let incomeTax = 0;

  if (runIds.length > 0) {
    const { data: lines } = await supabase
      .from("pay_run_lines")
      .select("cpp_base, cpp2, ei, federal_tax, provincial_tax, employer_cpp, employer_cpp2, employer_ei")
      .in("pay_run_id", runIds);

    for (const l of lines ?? []) {
      empCpp    += Number(l.cpp_base);
      empCpp2   += Number(l.cpp2);
      erCpp     += Number(l.employer_cpp);
      erCpp2    += Number(l.employer_cpp2);
      empEi     += Number(l.ei);
      erEi      += Number(l.employer_ei);
      incomeTax += Number(l.federal_tax) + Number(l.provincial_tax);
    }

    amountOwed = empCpp + empCpp2 + erCpp + erCpp2 + empEi + erEi + incomeTax;
  }

  await supabase.from("remittances").upsert(
    {
      organization_id: payRun.organization_id,
      period_month: periodMonth,
      period_start: period.start,
      period_end: period.end,
      amount_owed: Math.round(amountOwed * 100) / 100,
      due_date: period.dueDate,
      employee_cpp:  Math.round(empCpp   * 100) / 100,
      employee_cpp2: Math.round(empCpp2  * 100) / 100,
      employer_cpp:  Math.round(erCpp    * 100) / 100,
      employer_cpp2: Math.round(erCpp2   * 100) / 100,
      employee_ei:   Math.round(empEi    * 100) / 100,
      employer_ei:   Math.round(erEi     * 100) / 100,
      income_tax:    Math.round(incomeTax * 100) / 100,
    },
    { onConflict: "organization_id,period_start,period_end" },
  );

  revalidatePath("/dashboard/remittances");
}

export async function markRemittanceStatus(remittanceId: string, status: "owed" | "remitted") {
  const org = await requireCurrentOrg();
  const session = await verifySession();
  const supabase = await createClient();

  await supabase
    .from("remittances")
    .update({
      status,
      remitted_at: status === "remitted" ? new Date().toISOString() : null,
      remitted_by: status === "remitted" ? session.userId : null,
    })
    .eq("id", remittanceId)
    .eq("organization_id", org.organizationId);

  revalidatePath("/dashboard/remittances");
}
