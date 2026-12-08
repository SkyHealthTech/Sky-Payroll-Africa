import { redirect } from "next/navigation";
import Link from "next/link";
import { verifySession, getCurrentOrg } from "../../../lib/dal";
import { createClient } from "../../../lib/supabase/server";
import { Td1FormClient } from "../../dashboard/employees/[id]/td1/td1-form-client";

const CURRENT_YEAR = new Date().getFullYear();

const FEDERAL_BPA: Record<number, number> = {
  2026: 16129,
  2025: 16129,
  2024: 15705,
  2023: 15000,
};

/**
 * Employee-facing TD1 page — rendered inside the /employee shell.
 * Employees can read and submit their own federal tax credits return.
 * Does NOT redirect into the admin /dashboard shell.
 */
export default async function EmployeeTd1Page() {
  const session = await verifySession();
  const org = await getCurrentOrg();
  if (!org) redirect("/login");

  const supabase = await createClient();

  const { data: myEmployee } = await supabase
    .from("employees")
    .select("id, first_name, last_name, province")
    .eq("organization_id", org.organizationId)
    .eq("user_id", session.userId)
    .maybeSingle();

  if (!myEmployee) {
    return (
      <div className="page">
        <h1>TD1 Form</h1>
        <div className="panel">
          <div className="panel-body">
            <p style={{ color: "var(--ink-soft)" }}>
              Your account isn&apos;t linked yet. Ask your employer for a new invite link.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Load any existing federal TD1 for this employee
  const { data: existing } = await supabase
    .from("td1_forms")
    .select("*")
    .eq("employee_id", myEmployee.id)
    .eq("tax_year", CURRENT_YEAR)
    .eq("form_type", "federal")
    .maybeSingle();

  const defaultBpa = FEDERAL_BPA[CURRENT_YEAR] ?? 16129;

  return (
    <div className="page">
      <p className="page-sub">
        <Link href="/employee">← Home</Link>
      </p>
      <h1>TD1 — Personal Tax Credits Return</h1>
      <p className="page-sub" style={{ maxWidth: 620 }}>
        This form tells your employer how much federal income tax to deduct from your paycheque.
        Complete it accurately — you can update it any time your personal tax credits change.
      </p>

      <div style={{
        display: "flex", alignItems: "center", gap: 12, marginBottom: 24,
        padding: "10px 16px", borderRadius: "var(--radius)",
        border: "1px solid var(--line)", background: "var(--paper-sunken)",
        fontSize: "0.85rem", color: "var(--ink-soft)",
      }}>
        <span>📋</span>
        <span>
          Federal TD1 {CURRENT_YEAR} for {myEmployee.first_name} {myEmployee.last_name}.
          {" "}Download the official blank form at{" "}
          <a
            href="https://www.canada.ca/en/revenue-agency/services/forms-publications/td1-personal-tax-credits-returns/td1-forms-pay-received-on-january-1-later.html"
            target="_blank" rel="noopener noreferrer"
            style={{ color: "var(--brand-strong)" }}
          >
            canada.ca/td1
          </a>.
        </span>
      </div>

      {/* canEdit=true — employees fill out their own TD1 */}
      <Td1FormClient
        employeeId={myEmployee.id}
        employeeName={`${myEmployee.first_name} ${myEmployee.last_name}`}
        taxYear={CURRENT_YEAR}
        existing={existing}
        defaultBpa={defaultBpa}
        canEdit={true}
      />
    </div>
  );
}
