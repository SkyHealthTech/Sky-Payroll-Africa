import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCurrentOrg } from "../../../../../lib/dal";
import { createClient } from "../../../../../lib/supabase/server";
import { Td1FormClient } from "./td1-form-client";

const CURRENT_YEAR = new Date().getFullYear();

/** Federal TD1 default basic personal amount by year */
const FEDERAL_BPA: Record<number, number> = {
  2025: 16129,
  2024: 15705,
  2023: 15000,
};

export default async function Td1Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: employee } = await supabase
    .from("employees")
    .select("id, organization_id, first_name, last_name, province")
    .eq("id", id)
    .maybeSingle();

  if (!employee || employee.organization_id !== org.organizationId) {
    notFound();
  }

  // Load existing federal TD1 for current year if it exists
  const { data: existing } = await supabase
    .from("td1_forms")
    .select("*")
    .eq("employee_id", id)
    .eq("tax_year", CURRENT_YEAR)
    .eq("form_type", "federal")
    .maybeSingle();

  const defaultBpa = FEDERAL_BPA[CURRENT_YEAR] ?? 16129;
  const canEdit = org.role === "owner" || org.role === "admin" || org.role === "bookkeeper";

  return (
    <div className="page">
      <p className="page-sub">
        <Link href={`/dashboard/employees/${id}`}>← {employee.first_name} {employee.last_name}</Link>
      </p>
      <h1>TD1 — Personal Tax Credits Return</h1>
      <p className="page-sub" style={{ maxWidth: 620 }}>
        The TD1 tells you how much federal income tax to deduct from each pay cheque.
        The employee completes this form; you enter the values here. CRA requires a new TD1 when
        an employee's credits change, or when they start work.
      </p>

      {/* Year selector + print hint */}
      <div style={{
        display: "flex", alignItems: "center", gap: 12, marginBottom: 24,
        padding: "10px 16px", borderRadius: "var(--radius)",
        border: "1px solid var(--line)", background: "var(--paper-sunken)",
        fontSize: "0.85rem", color: "var(--ink-soft)",
      }}>
        <span>📋</span>
        <span>
          Showing <strong>Federal TD1 {CURRENT_YEAR}</strong> for {employee.first_name} {employee.last_name}.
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

      <Td1FormClient
        employeeId={id}
        employeeName={`${employee.first_name} ${employee.last_name}`}
        taxYear={CURRENT_YEAR}
        existing={existing}
        defaultBpa={defaultBpa}
        canEdit={canEdit}
      />
    </div>
  );
}
