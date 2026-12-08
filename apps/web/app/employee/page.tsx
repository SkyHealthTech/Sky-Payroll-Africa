import { redirect } from "next/navigation";
import Link from "next/link";
import { verifySession, getCurrentOrg } from "../../lib/dal";
import { createClient } from "../../lib/supabase/server";
import { ClockWidget } from "../dashboard/time/clock-widget";
import { LocalTime } from "../dashboard/time/local-time";

function money(n: number) {
  return Number(n).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}
function fmt(iso: string) {
  return new Date(iso).toLocaleString("en-CA", {
    month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
  });
}
function fmtDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-CA", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}
function fmtMins(m: number | null) {
  if (!m) return "—";
  const h = Math.floor(m / 60), min = m % 60;
  return h > 0 ? `${h}h ${min}m` : `${min}m`;
}

export default async function EmployeePage() {
  const session = await verifySession();
  const org = await getCurrentOrg();
  if (!org) redirect("/login");

  const supabase = await createClient();

  // My employee record
  const { data: myEmployee } = await supabase
    .from("employees")
    .select("id, first_name, last_name, pay_type, hourly_rate, annual_salary")
    .eq("organization_id", org.organizationId)
    .eq("user_id", session.userId)
    .maybeSingle();

  // Geofence settings
  const { data: orgGeo } = await supabase
    .from("organizations")
    .select("geo_fence_enabled, geo_fence_radius_m")
    .eq("id", org.organizationId)
    .maybeSingle();

  // Open clock-in entry
  const { data: openEntry } = myEmployee
    ? await supabase
        .from("time_entries")
        .select("id, clocked_in_at, break_minutes")
        .eq("employee_id", myEmployee.id)
        .is("clocked_out_at", null)
        .maybeSingle()
    : { data: null };

  // Recent time entries (last 14 days)
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const { data: myEntries } = myEmployee
    ? await supabase
        .from("time_entries")
        .select("id, clocked_in_at, clocked_out_at, break_minutes, total_minutes, adjusted_minutes, adjustment_note, notes, approved_at")
        .eq("employee_id", myEmployee.id)
        .gte("clocked_in_at", since)
        .order("clocked_in_at", { ascending: false })
        .limit(10)
    : { data: [] };

  // Recent paystubs
  const { data: recentStubs } = myEmployee
    ? await supabase
        .from("pay_run_lines")
        .select("id, gross, net, hours, pay_run_id, pay_runs(period_start, period_end, status)")
        .eq("employee_id", myEmployee.id)
        .order("pay_run_id", { ascending: false })
        .limit(6)
    : { data: [] };

  const approvedStubs = (recentStubs ?? []).filter(
    (s: any) => s.pay_runs?.status === "approved" || s.pay_runs?.status === "paid"
  );

  if (!myEmployee) {
    return (
      <div className="page">
        <h1>Employee Portal</h1>
        <div className="panel">
          <div className="panel-body">
            <p style={{ color: "var(--ink-soft)", fontSize: "0.95rem" }}>
              Your account has been set up but hasn&apos;t been linked to an employee record yet.
              Please ask your employer to send you a fresh invite link.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const payLabel = myEmployee.pay_type === "salary"
    ? `${money(Number(myEmployee.annual_salary))}/yr`
    : `${money(Number(myEmployee.hourly_rate))}/hr`;

  return (
    <div className="page">
      <h1>Welcome, {myEmployee.first_name}</h1>
      <p className="page-sub">{org.organizationName} · {myEmployee.pay_type === "salary" ? "Salaried" : "Hourly"} · {payLabel}</p>

      {/* Clock widget */}
      <ClockWidget
        employeeId={myEmployee.id}
        employeeName={`${myEmployee.first_name} ${myEmployee.last_name}`}
        openEntryId={openEntry?.id ?? null}
        openEntrySince={openEntry?.clocked_in_at ?? null}
        geoFenceEnabled={!!(orgGeo as any)?.geo_fence_enabled}
        geoFenceRadius={Number((orgGeo as any)?.geo_fence_radius_m ?? 200)}
      />

      {/* Recent hours */}
      {(myEntries?.length ?? 0) > 0 && (
        <div className="panel" style={{ marginTop: 24 }}>
          <div className="panel-head">
            <h3>Recent hours</h3>
            <Link href="/employee/time" style={{ fontSize: "0.82rem", color: "var(--brand)", textDecoration: "none", fontWeight: 600 }}>
              View all →
            </Link>
          </div>
          <div className="panel-body" style={{ padding: 0 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--line)" }}>
                  {["Clocked in", "Clocked out", "Duration", "Status"].map((h) => (
                    <th key={h} style={{ padding: "9px 16px", textAlign: "left", fontWeight: 600, color: "var(--ink-soft)", fontSize: "0.78rem" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {myEntries?.map((e: any) => (
                  <tr key={e.id} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: "9px 16px" }}><LocalTime iso={e.clocked_in_at} /></td>
                    <td style={{ padding: "9px 16px", color: e.clocked_out_at ? "inherit" : "var(--brand)" }}>
                      {e.clocked_out_at ? <LocalTime iso={e.clocked_out_at} /> : "⏱ Active"}
                    </td>
                    <td style={{ padding: "9px 16px", fontVariantNumeric: "tabular-nums" }}>
                      {fmtMins(e.adjusted_minutes ?? e.total_minutes)}
                      {e.adjusted_minutes != null && <span className="adjust-tag">adjusted</span>}
                      {e.adjusted_minutes != null && e.adjustment_note && (
                        <div className="adjust-reason">{e.adjustment_note}</div>
                      )}
                    </td>
                    <td style={{ padding: "9px 16px" }}>
                      {e.approved_at
                        ? <span style={{ color: "var(--success)", fontWeight: 600 }}>✓ Approved</span>
                        : <span style={{ color: "var(--ink-faint)" }}>Pending</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Quick links row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, marginTop: 24 }}>
        {/* Paystubs */}
        <div className="panel" style={{ margin: 0 }}>
          <div className="panel-head"><h3>Paystubs</h3></div>
          <div className="panel-body">
            {approvedStubs.length === 0 ? (
              <p style={{ color: "var(--ink-soft)", fontSize: "0.88rem", margin: 0 }}>No pay runs processed yet.</p>
            ) : (
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                {approvedStubs.slice(0, 4).map((s: any) => (
                  <li key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.88rem" }}>
                    <span style={{ color: "var(--ink-soft)" }}>
                      {s.pay_runs?.period_start ? fmtDate(s.pay_runs.period_start) : "—"}
                    </span>
                    <span style={{ fontWeight: 700, marginRight: 10 }}>{money(Number(s.net))}</span>
                    <a
                      href={`/dashboard/payroll/${s.pay_run_id}/stub/${myEmployee.id}`}
                      target="_blank"
                      className="icon-btn"
                      style={{ flexShrink: 0 }}
                    >
                      PDF
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {approvedStubs.length > 0 && (
              <Link href="/employee/paystubs" style={{ display: "block", marginTop: 12, fontSize: "0.82rem", color: "var(--brand)", textDecoration: "none", fontWeight: 600 }}>
                All paystubs →
              </Link>
            )}
          </div>
        </div>

        {/* TD1 */}
        <div className="panel" style={{ margin: 0 }}>
          <div className="panel-head"><h3>TD1 Form</h3></div>
          <div className="panel-body">
            <p style={{ color: "var(--ink-soft)", fontSize: "0.88rem", marginTop: 0 }}>
              Your federal and provincial personal tax credits declaration. Keep this up to date so your employer withholds the right amount.
            </p>
            <Link
              href="/employee/td1"
              className="btn-ghost btn-sm"
              style={{ textDecoration: "none", display: "inline-block" }}
            >
              View / Update TD1 →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
