import { redirect } from "next/navigation";
import Link from "next/link";
import { requireCurrentOrg } from "../../../lib/dal";
import { createClient } from "../../../lib/supabase/server";
import { PasswordChangeForm } from "./password-change-form";

export default async function ProfilePage() {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Try to find this user's employee record (may not exist for the owner)
  const { data: empRecord } = await supabase
    .from("employees")
    .select("id, first_name, last_name, email, province, pay_type")
    .eq("organization_id", org.organizationId)
    .eq("user_id", user.id)
    .maybeSingle();

  const memberSince = user.created_at
    ? new Date(user.created_at).toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" })
    : "—";

  const roleLabel: Record<string, string> = {
    owner: "Owner",
    admin: "Administrator",
    employee: "Employee",
    viewer: "Viewer",
  };

  return (
    <div className="page">
      <h1>My Profile</h1>
      <p className="page-sub">Account details and security for {user.email}</p>

      {/* Account info */}
      <div className="panel">
        <div className="panel-head">
          <h3>Account</h3>
        </div>
        <div className="panel-body">
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.92rem" }}>
            <tbody>
              {[
                ["Email", user.email ?? "—"],
                ["Role", roleLabel[org.role] ?? org.role],
                ["Organization", org.organizationName],
                ["Member since", memberSince],
                ["User ID", user.id],
              ].map(([label, value]) => (
                <tr key={label} style={{ borderBottom: "1px solid var(--line)" }}>
                  <td style={{ padding: "10px 0", width: 160, color: "var(--ink-soft)", fontWeight: 600, fontSize: "0.85rem" }}>
                    {label}
                  </td>
                  <td style={{ padding: "10px 0", fontFamily: label === "User ID" ? "monospace" : undefined, fontSize: label === "User ID" ? "0.78rem" : undefined }}>
                    {value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {empRecord && (
            <div style={{ marginTop: 16, padding: "12px 16px", borderRadius: 10, background: "rgba(200,145,47,0.07)", border: "1.5px solid rgba(200,145,47,0.22)", fontSize: "0.88rem" }}>
              <strong>Linked employee record:</strong>{" "}
              {empRecord.first_name} {empRecord.last_name} ·{" "}
              <Link href={`/dashboard/employees/${empRecord.id}`} style={{ color: "var(--brand)", textDecoration: "none", fontWeight: 600 }}>
                Edit →
              </Link>
            </div>
          )}

          {!empRecord && (
            <div style={{ marginTop: 16, padding: "12px 16px", borderRadius: 10, background: "var(--n50)", border: "1px solid var(--line)", fontSize: "0.88rem", color: "var(--ink-soft)" }}>
              Your account is not linked to an employee record. To clock in/out on the{" "}
              <Link href="/dashboard/time" style={{ color: "var(--brand)", textDecoration: "none", fontWeight: 600 }}>Time</Link>{" "}
              page, go to{" "}
              <Link href="/dashboard/employees" style={{ color: "var(--brand)", textDecoration: "none", fontWeight: 600 }}>Employees</Link>{" "}
              and use the "This is me" button on your own record.
            </div>
          )}
        </div>
      </div>

      {/* Change password */}
      <div className="panel">
        <div className="panel-head">
          <h3>Change password</h3>
        </div>
        <div className="panel-body">
          <PasswordChangeForm />
        </div>
      </div>

      {/* Quick links */}
      <div className="panel">
        <div className="panel-head">
          <h3>Quick links</h3>
        </div>
        <div className="panel-body" style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <Link href="/dashboard/settings" className="btn" style={{ width: "auto", paddingLeft: 20, paddingRight: 20, textDecoration: "none", lineHeight: "2.2" }}>
            Organization settings
          </Link>
          <Link href="/dashboard/settings#billing" className="btn" style={{ width: "auto", paddingLeft: 20, paddingRight: 20, textDecoration: "none", lineHeight: "2.2" }}>
            Billing &amp; subscription
          </Link>
        </div>
      </div>
    </div>
  );
}
