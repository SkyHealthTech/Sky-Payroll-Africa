import { requireCurrentOrg } from "../../../lib/dal";
import { createClient } from "../../../lib/supabase/server";
import { ClockWidget } from "./clock-widget";
import { LocalTime } from "./local-time";
import { fmtDuration } from "./time-utils";
import { CollapsibleSection } from "./collapsible-section";
import { AdjustButton } from "./adjust-modal";

export default async function TimePage({ searchParams }: { searchParams: Promise<{ employee?: string | string[] }> }) {
  const org = await requireCurrentOrg();
  const supabase = await createClient();
  const params = await searchParams;
  const employeeParam = Array.isArray(params.employee) ? params.employee[0] : params.employee;
  const employeeFilter = employeeParam || "";
  const canApprove = org.role === "owner" || org.role === "admin";

  // Current user's employee record (if any — owner may also be on payroll)
  const { data: { user } } = await supabase.auth.getUser();
  const { data: myEmployee } = await supabase
    .from("employees")
    .select("id, first_name, last_name, pay_type")
    .eq("organization_id", org.organizationId)
    .eq("user_id", user?.id)
    .maybeSingle();

  // Geofence settings for this org
  const { data: orgGeo } = await supabase
    .from("organizations")
    .select("geo_fence_enabled, geo_fence_radius_m")
    .eq("id", org.organizationId)
    .maybeSingle();

  // Open clock-in for this employee
  const { data: openEntry } = myEmployee
    ? await supabase
        .from("time_entries")
        .select("id, clocked_in_at, break_minutes")
        .eq("employee_id", myEmployee.id)
        .is("clocked_out_at", null)
        .maybeSingle()
    : { data: null };

  // Team: all time entries from past 30 days (admin view)
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const { data: teamEntries } = canApprove
    ? await supabase
        .from("time_entries")
        .select("id, employee_id, clocked_in_at, clocked_out_at, break_minutes, total_minutes, notes, approved_at, adjusted_minutes, adjustment_note, employees(first_name, last_name)")
        .eq("organization_id", org.organizationId)
        .gte("clocked_in_at", since)
        .order("clocked_in_at", { ascending: false })
        .limit(100)
    : { data: [] };

  const { data: employeeList } = await supabase
    .from("employees")
    .select("id, first_name, last_name")
    .eq("organization_id", org.organizationId)
    .order("first_name", { ascending: true });

  const visibleTeamEntries = employeeFilter
    ? (teamEntries ?? []).filter((e: any) => e.employee_id === employeeFilter)
    : (teamEntries ?? []);

  // Pending approvals = clocked out but not yet approved
  const pendingEntries = visibleTeamEntries.filter(
    (e: any) => e.clocked_out_at && !e.approved_at
  );
  const approvedEntries = visibleTeamEntries.filter(
    (e: any) => e.clocked_out_at && e.approved_at
  );
  const approvedMinutes = approvedEntries.reduce(
    (sum: number, e: any) => sum + Number(e.adjusted_minutes ?? e.total_minutes ?? 0),
    0
  );

  return (
    <div className="page">
      <h1>Time &amp; Attendance</h1>
      <p className="page-sub">Track team hours and approve timesheets.</p>

      <nav className="page-jump" aria-label="Time page sections">
        <a href="#clock">Clock in / out</a>
        {canApprove && <a href="#approvals">Approvals{pendingEntries.length > 0 ? <span className="jump-count">{pendingEntries.length}</span> : null}</a>}
        {canApprove && <a href="#team">Team log</a>}
      </nav>

      {/* Clock widget — collapsible for employers who primarily use this page for team oversight */}
      <form method="get" className="time-filter" aria-label="Filter team time log">
        <label htmlFor="employee-filter">Team log</label>
        <select id="employee-filter" name="employee" defaultValue={employeeFilter}>
          <option value="">All team members</option>
          {(employeeList ?? []).map((emp: any) => (
            <option key={emp.id} value={emp.id}>{emp.first_name} {emp.last_name}</option>
          ))}
        </select>
        <button type="submit" className="btn btn-secondary btn-sm">Filter</button>
        {employeeFilter && <a href="/dashboard/time" className="btn btn-ghost btn-sm">Clear</a>}
      </form>

      <div id="clock" className="time-section">
      {myEmployee ? (
        <CollapsibleSection
          label={openEntry ? "⏱ You're clocked in" : "Clock in / out"}
          defaultOpen={!!openEntry}
        >
          <ClockWidget
            employeeId={myEmployee.id}
            employeeName={`${myEmployee.first_name} ${myEmployee.last_name}`}
            openEntryId={openEntry?.id ?? null}
            openEntrySince={openEntry?.clocked_in_at ?? null}
            geoFenceEnabled={!!(orgGeo as any)?.geo_fence_enabled}
            geoFenceRadius={Number((orgGeo as any)?.geo_fence_radius_m ?? 200)}
          />
        </CollapsibleSection>
      ) : (
        <div className="panel" style={{ marginBottom: 24 }}>
          <div className="panel-body">
            <p style={{ color: "var(--ink-soft)", fontSize: "0.9rem" }}>
              Your account is not linked to an employee record. Ask an admin to link your profile, or use <strong>This is me</strong> on the Employees page.
            </p>
          </div>
        </div>
      )}
      </div>

      {/* Pending approvals */}
      {canApprove && pendingEntries.length > 0 && (
        <div id="approvals" className="panel time-section" style={{ marginTop: 24 }}>
          <div className="panel-head">
            <h3>Pending approvals</h3>
            <span style={{ fontSize: "0.82rem", padding: "2px 10px", borderRadius: 99, background: "var(--brand)", color: "#fff", fontWeight: 700 }}>
              {pendingEntries.length}
            </span>
          </div>
          <div className="panel-body" style={{ padding: 0 }}>
            <div className="table-scroll">
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--line)" }}>
                    {["Employee", "Clocked in", "Clocked out", "Duration / adjustment", "Action"].map((h) => (
                      <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontWeight: 600, color: "var(--ink-soft)", fontSize: "0.78rem", whiteSpace: "nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pendingEntries.map((e: any) => (
                    <tr key={e.id} style={{ borderBottom: "1px solid var(--line)" }}>
                      <td style={{ padding: "10px 16px", fontWeight: 600 }}>{e.employees?.first_name} {e.employees?.last_name}</td>
                      <td style={{ padding: "10px 16px", whiteSpace: "nowrap" }}><LocalTime iso={e.clocked_in_at} /></td>
                      <td style={{ padding: "10px 16px", whiteSpace: "nowrap" }}><LocalTime iso={e.clocked_out_at} /></td>
                      <td style={{ padding: "10px 16px", fontVariantNumeric: "tabular-nums" }}>
                        {fmtDuration(e.adjusted_minutes ?? e.total_minutes)}
                        {e.adjusted_minutes != null && <span className="adjust-tag">adjusted</span>}
                        {e.adjustment_note && <div className="adjust-reason">{e.adjustment_note}</div>}
                      </td>
                      <td style={{ padding: "10px 16px" }}>
                        <form action={`/api/time/approve`} method="POST" style={{ display: "inline" }}>
                          <input type="hidden" name="entry_id" value={e.id} />
                          <button type="submit" className="btn-primary" style={{ padding: "5px 14px", fontSize: "0.8rem" }}>Approve</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="panel-footnote">Approved hours are included in pay runs for hourly employees.</p>
        </div>
      )}

      {/* Full team time log */}
      {canApprove && (
        <div id="team" className="panel time-section" style={{ marginTop: 24 }}>
          <div className="panel-head">
            <h3>Team time log</h3>
            <span style={{ fontSize: "0.82rem", color: "var(--ink-faint)" }}>
              Last 30 days · <strong style={{ color: "var(--success)" }}>{fmtDuration(approvedMinutes)} approved</strong> across {approvedEntries.length} {approvedEntries.length === 1 ? "entry" : "entries"}
            </span>
          </div>
          {visibleTeamEntries.length === 0 ? (
            <div className="panel-body">
              <p className="empty-state">No time entries yet — staff can clock in from their Employee Portal.</p>
            </div>
          ) : (
            <div className="panel-body" style={{ padding: 0 }}>
              {/* Desktop table */}
              <div className="table-scroll time-table-desktop">
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--line)" }}>
                      {["Employee", "Clocked in", "Clocked out", "Break", "Duration", "Notes", "Status", ""].map((h) => (
                        <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontWeight: 600, color: "var(--ink-soft)", fontSize: "0.78rem", whiteSpace: "nowrap" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTeamEntries.map((e: any) => {
                      const displayMinutes = e.adjusted_minutes ?? e.total_minutes;
                      const isAdjusted = e.adjusted_minutes != null;
                      return (
                        <tr key={e.id} style={{ borderBottom: "1px solid var(--line)" }}>
                          <td style={{ padding: "10px 16px", fontWeight: 600 }}>{e.employees?.first_name} {e.employees?.last_name}</td>
                          <td style={{ padding: "10px 16px", whiteSpace: "nowrap" }}><LocalTime iso={e.clocked_in_at} /></td>
                          <td style={{ padding: "10px 16px", whiteSpace: "nowrap", color: e.clocked_out_at ? "inherit" : "var(--brand)" }}>
                            {e.clocked_out_at ? <LocalTime iso={e.clocked_out_at} /> : "⏱ Active"}
                          </td>
                          <td style={{ padding: "10px 16px" }}>{e.break_minutes ? `${e.break_minutes}m` : "—"}</td>
                          <td style={{ padding: "10px 16px", fontVariantNumeric: "tabular-nums" }}>
                            {fmtDuration(displayMinutes)}
                            {isAdjusted && (
                              <span className="adjust-tag" title={`Adjusted from ${fmtDuration(e.total_minutes)}`}>
                                ✎ adjusted
                              </span>
                            )}
                            {isAdjusted && e.adjustment_note && (
                              <div className="adjust-reason">{e.adjustment_note}</div>
                            )}
                          </td>
                          <td style={{ padding: "10px 16px", color: "var(--ink-soft)", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {e.notes || "—"}
                          </td>
                          <td style={{ padding: "10px 16px" }}>
                            {!e.clocked_out_at
                              ? <span style={{ color: "var(--brand)", fontWeight: 600 }}>Active</span>
                              : e.approved_at
                                ? <span style={{ color: "var(--success)", fontWeight: 600 }}>✓ Approved</span>
                                : <span style={{ color: "var(--ink-faint)" }}>Pending</span>}
                          </td>
                          <td style={{ padding: "10px 16px" }}>
                            {e.clocked_out_at && (
                              <AdjustButton
                                entryId={e.id}
                                employeeName={`${e.employees?.first_name ?? ""} ${e.employees?.last_name ?? ""}`.trim()}
                                currentMinutes={e.adjusted_minutes ?? null}
                                recordedMinutes={e.total_minutes ?? null}
                              />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {/* Mobile card list */}
              <div className="time-cards-mobile">
                {visibleTeamEntries.map((e: any) => {
                  const displayMinutes = e.adjusted_minutes ?? e.total_minutes;
                  const isAdjusted = e.adjusted_minutes != null;
                  const statusColor = !e.clocked_out_at ? "var(--brand)" : e.approved_at ? "var(--success)" : "var(--ink-faint)";
                  const statusLabel = !e.clocked_out_at ? "⏱ Active" : e.approved_at ? "✓ Approved" : "Pending";
                  return (
                    <div key={e.id} style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                        <span style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                          {e.employees?.first_name} {e.employees?.last_name}
                        </span>
                        <span style={{ fontSize: "0.78rem", fontWeight: 600, color: statusColor }}>{statusLabel}</span>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 12px", fontSize: "0.82rem", color: "var(--ink-soft)" }}>
                        <span>In: <LocalTime iso={e.clocked_in_at} /></span>
                        <span>Out: {e.clocked_out_at ? <LocalTime iso={e.clocked_out_at} /> : "—"}</span>
                        <span>Duration: <strong style={{ color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
                          {fmtDuration(displayMinutes)}{isAdjusted ? " ✎" : ""}
                        </strong></span>
                        {isAdjusted && e.adjustment_note && <span className="adjust-reason">Reason: {e.adjustment_note}</span>}
                        {e.break_minutes ? <span>Break: {e.break_minutes}m</span> : null}
                      </div>
                      {e.notes && <p style={{ fontSize: "0.8rem", color: "var(--ink-soft)", margin: "6px 0 0" }}>{e.notes}</p>}
                      {e.clocked_out_at && (
                        <div style={{ marginTop: 8 }}>
                          <AdjustButton
                            entryId={e.id}
                            employeeName={`${e.employees?.first_name ?? ""} ${e.employees?.last_name ?? ""}`.trim()}
                            currentMinutes={e.adjusted_minutes ?? null}
                            recordedMinutes={e.total_minutes ?? null}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
