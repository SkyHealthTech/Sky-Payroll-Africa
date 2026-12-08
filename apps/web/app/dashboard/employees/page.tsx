import Link from "next/link";
import { requireCurrentOrg } from "../../../lib/dal";
import { createClient } from "../../../lib/supabase/server";
import { setEmployeeStatus } from "../../../lib/actions/employees";
import { canManageSensitiveFields } from "../../../lib/sensitive-access";
import { EmployeeForm } from "./employee-form";
import { InviteButton } from "./invite-button";
import { DeleteButton } from "./delete-button";
import { LinkMeButton } from "./link-me-button";

export default async function EmployeesPage() {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  const myUserId = user?.id ?? null;
  const canLink = org.role === "owner" || org.role === "admin";
  const canEditSensitive = canManageSensitiveFields(org.role);

  const { data: employees } = await supabase
    .from("employees")
    .select("id, first_name, last_name, email, province, pay_type, hourly_rate, annual_salary, status, user_id")
    .eq("organization_id", org.organizationId)
    .order("created_at", { ascending: true });

  return (
    <div className="page">
      <h1>Employees</h1>
      <p className="page-sub">Everyone on the payroll.</p>

      <div className="panel">
        <div className="panel-head">
          <h3>Team ({employees?.length ?? 0})</h3>
        </div>
        <div className="panel-body">
          {!employees || employees.length === 0 ? (
            <p className="empty-state">No one on payroll yet — add your first employee below.</p>
          ) : (
            <>
              {/* ── Desktop table (≥ 640 px) ── */}
              <div className="table-scroll emp-table-desktop">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Province</th>
                      <th>Pay type</th>
                      <th className="num">Rate</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((e) => (
                      <tr key={e.id}>
                        <td>
                          <div className="row-name">
                            {e.first_name} {e.last_name}
                          </div>
                          <div className="row-sub">{e.email}</div>
                        </td>
                        <td>{e.province}</td>
                        <td>{e.pay_type === "salary" ? "Salary" : "Hourly"}</td>
                        <td className="num">
                          {e.pay_type === "salary"
                            ? `$${Number(e.annual_salary).toLocaleString()}/yr`
                            : `$${Number(e.hourly_rate).toFixed(2)}/hr`}
                        </td>
                        <td>
                          <span className={`pill ${e.status === "active" ? "pill-active" : "pill-inactive"}`}>
                            {e.status}
                          </span>
                        </td>
                        <td className="row-actions">
                          <Link href={`/dashboard/employees/${e.id}`} className="icon-btn">
                            Edit
                          </Link>
                          <InviteButton
                            employeeId={e.id}
                            employeeName={`${e.first_name} ${e.last_name}`}
                            employeeEmail={e.email ?? ""}
                          />
                          {canLink && !e.user_id && (
                            <LinkMeButton employeeId={e.id} />
                          )}
                          {e.user_id === myUserId && myUserId && (
                            <span style={{ fontSize: "0.75rem", color: "var(--success, var(--success))", fontWeight: 600 }}>✓ You</span>
                          )}
                          <form
                            action={async () => {
                              "use server";
                              await setEmployeeStatus(e.id, e.status === "active" ? "inactive" : "active");
                            }}
                          >
                            <button type="submit" className="icon-btn">
                              {e.status === "active" ? "Deactivate" : "Reactivate"}
                            </button>
                          </form>
                          <DeleteButton employeeId={e.id} employeeName={`${e.first_name} ${e.last_name}`} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* ── Mobile cards (< 640 px) ── */}
              <div className="emp-cards-mobile">
                {employees.map((e) => (
                  <div key={e.id} className="emp-card">
                    {/* Top row: name + status pill */}
                    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                      <div>
                        <div className="row-name" style={{ fontSize: "1rem" }}>
                          {e.first_name} {e.last_name}
                        </div>
                        {e.email && (
                          <div className="row-sub" style={{ marginTop: 2 }}>{e.email}</div>
                        )}
                      </div>
                      <span className={`pill ${e.status === "active" ? "pill-active" : "pill-inactive"}`} style={{ flexShrink: 0 }}>
                        {e.status}
                      </span>
                    </div>

                    {/* Meta row: province · pay */}
                    <div style={{ fontSize: "0.82rem", color: "var(--ink-soft)", marginBottom: 12 }}>
                      {e.province} · {e.pay_type === "salary" ? "Salary" : "Hourly"} ·{" "}
                      <strong style={{ color: "var(--ink-body)" }}>
                        {e.pay_type === "salary"
                          ? `$${Number(e.annual_salary).toLocaleString()}/yr`
                          : `$${Number(e.hourly_rate).toFixed(2)}/hr`}
                      </strong>
                    </div>

                    {/* Action row — all buttons visible */}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                      <Link href={`/dashboard/employees/${e.id}`} className="icon-btn">
                        Edit
                      </Link>
                      <InviteButton
                        employeeId={e.id}
                        employeeName={`${e.first_name} ${e.last_name}`}
                        employeeEmail={e.email ?? ""}
                      />
                      {canLink && !e.user_id && (
                        <LinkMeButton employeeId={e.id} />
                      )}
                      {e.user_id === myUserId && myUserId && (
                        <span style={{ fontSize: "0.75rem", color: "var(--success, var(--success))", fontWeight: 600 }}>✓ You</span>
                      )}
                      <form
                        action={async () => {
                          "use server";
                          await setEmployeeStatus(e.id, e.status === "active" ? "inactive" : "active");
                        }}
                      >
                        <button type="submit" className="icon-btn">
                          {e.status === "active" ? "Deactivate" : "Reactivate"}
                        </button>
                      </form>
                      <DeleteButton employeeId={e.id} employeeName={`${e.first_name} ${e.last_name}`} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>Add employee</h3>
        </div>
        <div className="panel-body">
          <EmployeeForm canEditSensitive={canEditSensitive} />
        </div>
      </div>
    </div>
  );
}
