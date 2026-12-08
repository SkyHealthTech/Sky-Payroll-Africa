import { requireCurrentOrg } from "../../../lib/dal";
import { createClient } from "../../../lib/supabase/server";
import { markRemittanceStatus } from "../../../lib/actions/remittances";
import { REMITTER_TYPES } from "../../../lib/remitter-types";
import { decryptFieldOrNull } from "../../../lib/crypto/field-encryption";

function money(n: number) {
  return Number(n).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

/**
 * "August 2026" for a full-month period (regular remitters), or
 * "Aug 1 – 15, 2026" for a sub-month period (accelerated remitters).
 */
function periodLabel(startIso: string, endIso: string) {
  const start = new Date(`${startIso}T00:00:00Z`);
  const end   = new Date(`${endIso}T00:00:00Z`);
  const daysInMonth = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  const isFullMonth =
    start.getUTCDate() === 1 &&
    end.getUTCDate() === daysInMonth &&
    start.getUTCMonth() === end.getUTCMonth();

  if (isFullMonth) {
    return start.toLocaleDateString("en-CA", { month: "long", year: "numeric", timeZone: "UTC" });
  }

  const s = start.toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "UTC" });
  const e = end.toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `${s} – ${e}`;
}

interface RemittanceRow {
  id: string;
  period_start: string;
  period_end: string;
  amount_owed: number;
  due_date: string;
  status: string;
  remitted_at: string | null;
  employee_cpp: number;
  employee_cpp2: number;
  employer_cpp: number;
  employer_cpp2: number;
  employee_ei: number;
  employer_ei: number;
  income_tax: number;
}

export default async function RemittancesPage() {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: remittancesRaw } = await supabase
    .from("remittances")
    .select(
      "id, period_start, period_end, amount_owed, due_date, status, remitted_at, employee_cpp, employee_cpp2, employer_cpp, employer_cpp2, employee_ei, employer_ei, income_tax",
    )
    .eq("organization_id", org.organizationId)
    .order("period_start", { ascending: false });

  // Fetch CRA account number for display
  const { data: orgRow } = await supabase
    .from("organizations")
    .select("cra_payroll_account")
    .eq("id", org.organizationId)
    .maybeSingle();

  const remittances = (remittancesRaw ?? []) as RemittanceRow[];
  const today = new Date().toISOString().slice(0, 10);
  const remitterLabel = REMITTER_TYPES.find((t) => t.value === org.remitterType)?.label ?? "Regular";
  const craAccount = (orgRow as { cra_payroll_account?: string | null } | null)?.cra_payroll_account;
  const craAccountDisplay = craAccount ? (decryptFieldOrNull(craAccount) ?? "Unavailable") : null;

  const totalOwed     = remittances.filter((r) => r.status === "owed").reduce((s, r) => s + Number(r.amount_owed), 0);
  const totalOverdue  = remittances.filter((r) => r.status === "owed" && r.due_date < today).reduce((s, r) => s + Number(r.amount_owed), 0);

  return (
    <div className="page">
      <h1>CRA remittances</h1>
      <p className="page-sub">
        {org.organizationName} · Tracked as a <strong>{remitterLabel}</strong> remitter ·{" "}
        <a href="/dashboard/settings">Change in Settings</a>
      </p>

      {/* Summary cards */}
      {remittances.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 24 }}>
          {[
            { label: "Outstanding", value: money(totalOwed), alert: totalOwed > 0 },
            { label: "Overdue", value: money(totalOverdue), alert: totalOverdue > 0 },
            { label: "CRA account", value: craAccountDisplay ?? "Not set", alert: !craAccountDisplay },
          ].map((card) => (
            <div key={card.label} style={{
              padding: "14px 18px",
              background: card.alert ? "var(--paper-sunken)" : "var(--paper-sunken)",
              border: `1px solid ${card.alert && Number(card.value.replace(/[^0-9.]/g, "")) > 0 ? "var(--brand-strong)" : "var(--line)"}`,
              borderRadius: "var(--radius)",
            }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--ink-faint)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>{card.label}</div>
              <div style={{ fontSize: "1.1rem", fontWeight: 700, fontFamily: card.label === "CRA account" ? "var(--font-mono)" : undefined, color: card.alert && card.label !== "CRA account" ? "var(--brand-strong)" : "var(--ink)" }}>{card.value}</div>
            </div>
          ))}
        </div>
      )}

      <div className="panel">
        <div className="panel-head">
          <h3>By period</h3>
        </div>
        <div className="panel-body">
          {remittances.length === 0 ? (
            <p className="empty-state">
              Nothing to remit yet — this fills in automatically once you approve a pay run.
            </p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Period</th>
                    <th className="num">Employee CPP</th>
                    <th className="num">Employer CPP</th>
                    <th className="num">Employee EI</th>
                    <th className="num">Employer EI</th>
                    <th className="num">Income tax</th>
                    <th className="num">Total owed</th>
                    <th>Due</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {remittances.map((r) => {
                    const overdue = r.status === "owed" && r.due_date < today;
                    const empCpp  = Number(r.employee_cpp ?? 0) + Number(r.employee_cpp2 ?? 0);
                    const erCpp   = Number(r.employer_cpp ?? 0) + Number(r.employer_cpp2 ?? 0);
                    return (
                      <tr key={r.id}>
                        <td className="row-name">{periodLabel(r.period_start, r.period_end)}</td>
                        <td className="num">{money(empCpp)}</td>
                        <td className="num">{money(erCpp)}</td>
                        <td className="num">{money(r.employee_ei)}</td>
                        <td className="num">{money(r.employer_ei)}</td>
                        <td className="num">{money(r.income_tax)}</td>
                        <td className="num" style={{ fontWeight: 700 }}>{money(r.amount_owed)}</td>
                        <td>
                          <span style={{ color: overdue ? "var(--error, var(--critical))" : undefined }}>
                            {r.due_date}
                          </span>
                        </td>
                        <td>
                          <span className={`pill ${r.status === "remitted" ? "pill-active" : overdue ? "pill-inactive" : "pill-active"}`}>
                            {r.status === "remitted" ? "Remitted" : overdue ? "Overdue" : "Owed"}
                          </span>
                        </td>
                        <td className="row-actions" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <a
                            href={`/dashboard/remittances/${r.id}/pd7a`}
                            target="_blank"
                            className="icon-btn"
                          >
                            PD7A
                          </a>
                          <form
                            action={async () => {
                              "use server";
                              await markRemittanceStatus(r.id, r.status === "remitted" ? "owed" : "remitted");
                            }}
                          >
                            <button type="submit" className="icon-btn">
                              {r.status === "remitted" ? "Undo" : "Mark remitted"}
                            </button>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="panel-footnote">
          Employee CPP/EI = withheld from employees. Employer CPP/EI = your matching contribution. Income tax = federal + provincial combined.
          CPP2 contributions are included in the CPP columns. Due dates don&apos;t account for CRA-recognized public holidays — check
          CRA&apos;s published calendar if a date falls near a holiday. Remit through your bank or{" "}
          <a href="https://www.canada.ca/en/revenue-agency/services/e-services/cra-login-services.html" target="_blank" rel="noopener noreferrer">
            CRA My Business Account
          </a>, then mark it done here.
        </p>
      </div>

      {/* How to remit */}
      <div className="panel">
        <div className="panel-head"><h3>How to remit to CRA</h3></div>
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            {
              step: "1",
              title: "Click \"PD7A\" on any period above",
              body: "Downloads a remittance summary PDF with your CRA account number, the period, and a breakdown by component — exactly what you need to fill out the bank or CRA form.",
            },
            {
              step: "2",
              title: "Pay through your bank or CRA My Business Account",
              body: "At your bank: use \"Pay CRA — payroll source deductions\" (or similar). Enter your CRA payroll account number (format 123456789 RP0001) and the total amount owed. Online: log in to CRA My Business Account → Remittances → Make a payment.",
            },
            {
              step: "3",
              title: "Mark it as remitted here",
              body: "Hit \"Mark remitted\" on the row once the payment has cleared. This keeps your records in sync and clears the outstanding balance on the summary cards above.",
            },
            {
              step: "⚠",
              title: "Late remittances attract penalties",
              body: "CRA charges 3–10% of the outstanding amount per day (graduated) for late remittances, plus interest. Regular remitters owe by the 15th of the month after the pay period ends.",
            },
          ].map((item) => (
            <div key={item.step} style={{
              display: "flex", gap: 14, alignItems: "flex-start",
              padding: "12px 16px", background: "var(--paper-sunken)",
              borderRadius: "var(--radius)", border: "1px solid var(--line)"
            }}>
              <span style={{
                fontWeight: 800, color: "var(--brand-strong)", minWidth: 24,
                fontSize: item.step === "⚠" ? "1rem" : "0.9rem"
              }}>{item.step}</span>
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.92rem", marginBottom: 4 }}>{item.title}</div>
                <div style={{ fontSize: "0.85rem", color: "var(--ink-soft)", lineHeight: 1.5 }}>{item.body}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
