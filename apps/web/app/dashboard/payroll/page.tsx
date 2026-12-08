import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCurrentOrg } from "../../../lib/dal";
import { createClient } from "../../../lib/supabase/server";
import { suggestNextPeriod } from "../../../lib/payroll-dates";
import { NewRunForm } from "./new-run-form";

function money(n: number) {
  return Number(n).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

export default async function PayrollPage() {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: draft } = await supabase
    .from("pay_runs")
    .select("id")
    .eq("organization_id", org.organizationId)
    .eq("status", "draft")
    .maybeSingle();

  if (draft) {
    redirect(`/dashboard/payroll/${draft.id}`);
  }

  const { data: pastRuns } = await supabase
    .from("pay_runs")
    .select("id, period_start, period_end, status, approved_at")
    .eq("organization_id", org.organizationId)
    .order("period_start", { ascending: false })
    .limit(25);

  const totalsByRun = new Map<string, number>();
  if (pastRuns && pastRuns.length > 0) {
    const { data: lines } = await supabase
      .from("pay_run_lines")
      .select("pay_run_id, net")
      .in(
        "pay_run_id",
        pastRuns.map((r) => r.id),
      );
    for (const line of lines ?? []) {
      totalsByRun.set(line.pay_run_id, (totalsByRun.get(line.pay_run_id) ?? 0) + Number(line.net));
    }
  }

  const { start, end } = suggestNextPeriod(org.payFrequency, pastRuns?.[0]?.period_end ?? null);

  return (
    <div className="page">
      <h1>Payroll</h1>
      <p className="page-sub">Run payroll for {org.organizationName}.</p>

      <div className="panel">
        <div className="panel-head">
          <h3>Start a pay run</h3>
        </div>
        <div className="panel-body">
          <NewRunForm defaultStart={start} defaultEnd={end} />
        </div>
        <p className="panel-footnote">
          Dates are a suggestion based on your {org.payFrequency} schedule — change them if this period is different.
        </p>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>Past pay runs</h3>
        </div>
        <div className="panel-body">
          {!pastRuns || pastRuns.length === 0 ? (
            <p className="empty-state">No pay runs yet — the one you start above will be the first.</p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Status</th>
                    <th className="num">Total net pay</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {pastRuns.map((run) => (
                    <tr key={run.id}>
                      <td>
                        {run.period_start} – {run.period_end}
                      </td>
                      <td>
                        <span className={`pill ${run.status === "void" ? "pill-inactive" : "pill-active"}`}>
                          {run.status}
                        </span>
                      </td>
                      <td className="num">{money(totalsByRun.get(run.id) ?? 0)}</td>
                      <td className="row-actions">
                        <Link href={`/dashboard/payroll/${run.id}`} className="kpi-link">
                          View →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
