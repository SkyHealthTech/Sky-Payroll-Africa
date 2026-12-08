import { redirect } from "next/navigation";
import { verifySession, getCurrentOrg } from "../../../lib/dal";
import { createClient } from "../../../lib/supabase/server";

function money(n: number) {
  return Number(n).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}
function fmtDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-CA", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}

export default async function EmployeePaystubsPage() {
  const session = await verifySession();
  const org = await getCurrentOrg();
  if (!org) redirect("/login");

  const supabase = await createClient();

  const { data: myEmployee } = await supabase
    .from("employees")
    .select("id, first_name, last_name")
    .eq("organization_id", org.organizationId)
    .eq("user_id", session.userId)
    .maybeSingle();

  const { data: stubs } = myEmployee
    ? await supabase
        .from("pay_run_lines")
        .select("id, gross, net, hours, total_deductions, pay_run_id, pay_runs(period_start, period_end, status, approved_at)")
        .eq("employee_id", myEmployee.id)
        .order("pay_run_id", { ascending: false })
    : { data: [] };

  const approvedStubs = (stubs ?? []).filter(
    (s: any) => s.pay_runs?.status === "approved" || s.pay_runs?.status === "paid"
  );

  if (!myEmployee) {
    return (
      <div className="page">
        <h1>Paystubs</h1>
        <div className="panel">
          <div className="panel-body">
            <p style={{ color: "var(--ink-soft)" }}>Your account isn&apos;t linked yet. Ask your employer for a new invite link.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <h1>Paystubs</h1>
      <p className="page-sub">All approved pay stubs for {myEmployee.first_name} {myEmployee.last_name}.</p>

      <div className="panel">
        {approvedStubs.length === 0 ? (
          <div className="panel-body">
            <p className="empty-state">No approved pay runs yet — your first paystub will appear here after your employer processes payroll.</p>
          </div>
        ) : (
          <div className="panel-body" style={{ padding: 0 }}>
            <div className="table-scroll">
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--line)" }}>
                    {["Pay period", "Gross", "Deductions", "Net pay", ""].map((h) => (
                      <th key={h} style={{ padding: "10px 18px", textAlign: h === "" ? "right" : "left", fontWeight: 600, color: "var(--ink-soft)", fontSize: "0.78rem" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {approvedStubs.map((s: any) => (
                    <tr key={s.id} style={{ borderBottom: "1px solid var(--line)" }}>
                      <td style={{ padding: "12px 18px" }}>
                        {s.pay_runs?.period_start ? fmtDate(s.pay_runs.period_start) : "—"}
                        {s.pay_runs?.period_end && s.pay_runs.period_end !== s.pay_runs.period_start
                          ? ` – ${fmtDate(s.pay_runs.period_end)}`
                          : ""}
                      </td>
                      <td style={{ padding: "12px 18px", fontVariantNumeric: "tabular-nums" }}>{money(Number(s.gross))}</td>
                      <td style={{ padding: "12px 18px", fontVariantNumeric: "tabular-nums", color: "var(--ink-soft)" }}>
                        {money(Number(s.total_deductions ?? 0))}
                      </td>
                      <td style={{ padding: "12px 18px", fontVariantNumeric: "tabular-nums", fontWeight: 700 }}>
                        {money(Number(s.net))}
                      </td>
                      <td style={{ padding: "12px 18px", textAlign: "right" }}>
                        <a
                          href={`/dashboard/payroll/${s.pay_run_id}/stub/${myEmployee.id}`}
                          target="_blank"
                          className="icon-btn"
                        >
                          Download PDF
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
