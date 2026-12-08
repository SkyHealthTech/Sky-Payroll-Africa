import { redirect } from "next/navigation";
import { verifySession, getCurrentOrg } from "../../../lib/dal";
import { createClient } from "../../../lib/supabase/server";
import { ClockWidget } from "../../dashboard/time/clock-widget";
import { LocalTime } from "../../dashboard/time/local-time";
import { fmtDuration } from "../../dashboard/time/time-utils";

export default async function EmployeeTimePage() {
  const session = await verifySession();
  const org = await getCurrentOrg();
  if (!org) redirect("/login");

  const supabase = await createClient();

  const { data: myEmployee } = await supabase
    .from("employees")
    .select("id, first_name, last_name, pay_type")
    .eq("organization_id", org.organizationId)
    .eq("user_id", session.userId)
    .maybeSingle();

  const { data: orgGeo } = await supabase
    .from("organizations")
    .select("geo_fence_enabled, geo_fence_radius_m")
    .eq("id", org.organizationId)
    .maybeSingle();

  const { data: openEntry } = myEmployee
    ? await supabase
        .from("time_entries")
        .select("id, clocked_in_at, break_minutes")
        .eq("employee_id", myEmployee.id)
        .is("clocked_out_at", null)
        .maybeSingle()
    : { data: null };

  // All entries for past 60 days
  const since = new Date(Date.now() - 60 * 86400000).toISOString();
  const { data: myEntries } = myEmployee
    ? await supabase
        .from("time_entries")
        .select("id, clocked_in_at, clocked_out_at, break_minutes, total_minutes, adjusted_minutes, adjustment_note, notes, approved_at")
        .eq("employee_id", myEmployee.id)
        .gte("clocked_in_at", since)
        .order("clocked_in_at", { ascending: false })
        .limit(60)
    : { data: [] };

  const approvedEntries = (myEntries ?? []).filter((e: any) => e.clocked_out_at && e.approved_at);
  const approvedMinutes = approvedEntries.reduce(
    (sum: number, e: any) => sum + Number(e.adjusted_minutes ?? e.total_minutes ?? 0),
    0
  );
  const pendingEntries = (myEntries ?? []).filter((e: any) => e.clocked_out_at && !e.approved_at);

  if (!myEmployee) {
    return (
      <div className="page">
        <h1>Time &amp; Attendance</h1>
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
      <h1>Time &amp; Attendance</h1>
      <p className="page-sub">Clock in and out, and review your hours.</p>

      <ClockWidget
        employeeId={myEmployee.id}
        employeeName={`${myEmployee.first_name} ${myEmployee.last_name}`}
        openEntryId={openEntry?.id ?? null}
        openEntrySince={openEntry?.clocked_in_at ?? null}
        geoFenceEnabled={!!(orgGeo as any)?.geo_fence_enabled}
        geoFenceRadius={Number((orgGeo as any)?.geo_fence_radius_m ?? 200)}
      />

      <div className="panel" style={{ marginTop: 24 }}>
        <div className="panel-head">
          <h3>My hours</h3>
          <span style={{ fontSize: "0.82rem", color: "var(--ink-faint)" }}>
            Last 60 days · <strong style={{ color: "var(--success)" }}>{fmtDuration(approvedMinutes)} approved</strong>
            {pendingEntries.length > 0 ? ` · ${pendingEntries.length} pending` : ""}
          </span>
        </div>
        {(myEntries?.length ?? 0) === 0 ? (
          <div className="panel-body">
            <p className="empty-state">No entries yet — clock in above to get started.</p>
          </div>
        ) : (
          <div className="panel-body" style={{ padding: 0 }}>
            <div className="table-scroll">
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--line)" }}>
                    {["Clocked in", "Clocked out", "Break", "Duration", "Notes", "Status"].map((h) => (
                      <th key={h} style={{ padding: "9px 16px", textAlign: "left", fontWeight: 600, color: "var(--ink-soft)", fontSize: "0.78rem", whiteSpace: "nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {myEntries?.map((e: any) => (
                    <tr key={e.id} style={{ borderBottom: "1px solid var(--line)" }}>
                      <td style={{ padding: "9px 16px", whiteSpace: "nowrap" }}><LocalTime iso={e.clocked_in_at} /></td>
                      <td style={{ padding: "9px 16px", whiteSpace: "nowrap", color: e.clocked_out_at ? "inherit" : "var(--brand)" }}>
                        {e.clocked_out_at ? <LocalTime iso={e.clocked_out_at} /> : "⏱ Active"}
                      </td>
                      <td style={{ padding: "9px 16px" }}>{e.break_minutes ? `${e.break_minutes}m` : "—"}</td>
                      <td style={{ padding: "9px 16px", fontVariantNumeric: "tabular-nums" }}>
                        {fmtDuration(e.adjusted_minutes ?? e.total_minutes)}
                        {e.adjusted_minutes != null && <span className="adjust-tag">adjusted</span>}
                        {e.adjusted_minutes != null && e.adjustment_note && (
                          <div className="adjust-reason">{e.adjustment_note}</div>
                        )}
                      </td>
                      <td style={{ padding: "9px 16px", color: "var(--ink-soft)", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {e.notes || "—"}
                      </td>
                      <td style={{ padding: "9px 16px" }}>
                        {e.approved_at
                          ? <span style={{ color: "var(--success)", fontWeight: 600, whiteSpace: "nowrap" }}>✓ Approved</span>
                          : <span style={{ color: "var(--ink-faint)" }}>Pending</span>}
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
