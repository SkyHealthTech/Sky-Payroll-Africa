import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCurrentOrg } from "../../../../../lib/dal";
import { createClient } from "../../../../../lib/supabase/server";
import { decryptFieldOrNull, maskSin } from "../../../../../lib/crypto/field-encryption";

export default async function T4YearPage({ params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  const taxYear = parseInt(year, 10);
  if (isNaN(taxYear) || taxYear < 2020 || taxYear > 2099) notFound();

  const org = await requireCurrentOrg();
  const supabase = await createClient();
  const canDownloadT4 = org.role === "owner" || org.role === "admin";

  // Find every employee who has at least one approved run in this year
  const { data: lines } = await supabase
    .from("pay_run_lines")
    .select(
      "employee_id, gross, vacation_accrued, cpp_base, cpp2, ei, federal_tax, provincial_tax, employees ( first_name, last_name, sin ), pay_runs!inner ( period_start, status, organization_id )",
    )
    .eq("pay_runs.organization_id", org.organizationId)
    .in("pay_runs.status", ["approved", "paid"])
    .gte("pay_runs.period_start", `${taxYear}-01-01`)
    .lte("pay_runs.period_start", `${taxYear}-12-31`);

  // Aggregate by employee
  const empMap = new Map<
    string,
    { name: string; sinMasked: string; gross: number; vacation: number; cpp: number; cpp2: number; ei: number; tax: number }
  >();

  for (const l of lines ?? []) {
    const emp = Array.isArray(l.employees) ? l.employees[0] : l.employees;
    if (!emp) continue;
    const existing = empMap.get(l.employee_id) ?? {
      name: `${emp.last_name}, ${emp.first_name}`,
      // Decrypt only in server memory and keep just the masked form.
      sinMasked: maskSin(decryptFieldOrNull(emp.sin)),
      gross: 0, vacation: 0, cpp: 0, cpp2: 0, ei: 0, tax: 0,
    };
    existing.gross    += Number(l.gross ?? 0);
    existing.vacation += Number(l.vacation_accrued ?? 0);
    existing.cpp      += Number(l.cpp_base ?? 0);
    existing.cpp2     += Number(l.cpp2 ?? 0);
    existing.ei       += Number(l.ei ?? 0);
    existing.tax      += Number(l.federal_tax ?? 0) + Number(l.provincial_tax ?? 0);
    empMap.set(l.employee_id, existing);
  }

  const rows = [...empMap.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));

  function money(n: number) {
    return `$${n.toFixed(2)}`;
  }

  return (
    <div className="page">
      <p className="page-sub">
        <Link href="/dashboard/reports">← Reports</Link>
      </p>
      <h1>T4 Slips — {taxYear}</h1>
      <p className="page-sub">{org.organizationName} · Approved &amp; paid pay runs only</p>

      <div className="panel">
        <div className="panel-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3>Employees — {rows.length} T4{rows.length !== 1 ? "s" : ""}</h3>
          {rows.length > 0 && (
            <span style={{ fontSize: "0.78rem", color: "var(--ink-faint)" }}>
              Due to CRA &amp; employees by Feb 28, {taxYear + 1}
            </span>
          )}
        </div>
        <div className="panel-body">
          {rows.length === 0 ? (
            <p className="empty-state">No approved pay runs for {taxYear} yet.</p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>SIN</th>
                    <th className="num">Box 14 — Income</th>
                    <th className="num">Box 16 — CPP</th>
                    <th className="num">Box 18 — EI</th>
                    <th className="num">Box 22 — Tax</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([empId, r]) => (
                    <tr key={empId}>
                      <td className="row-name">{r.name}</td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}>{r.sinMasked}</td>
                      <td className="num">{money(r.gross + r.vacation)}</td>
                      <td className="num">{money(r.cpp + r.cpp2)}</td>
                      <td className="num">{money(r.ei)}</td>
                      <td className="num">{money(r.tax)}</td>
                      <td className="row-actions">
                        {canDownloadT4 ? (
                          <a
                            href={`/dashboard/reports/t4/${taxYear}/${empId}`}
                            target="_blank"
                            className="icon-btn"
                          >
                            Download T4
                          </a>
                        ) : (
                          <span style={{ fontSize: "0.78rem", color: "var(--ink-faint)" }}>
                            Owner/admin only
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rows.length > 0 && (
            <p className="panel-footnote">
              SINs are masked in this view for security. The full SIN appears on the downloaded T4 PDF.
              For CRA filing, import these figures into{" "}
              <a href="https://www.canada.ca/en/revenue-agency/services/e-services/filing-information-returns-electronically-t4-t5-other-types-returns/t4-web-forms.html" target="_blank" rel="noopener noreferrer">
                CRA T4 Web Forms
              </a>{" "}
              or your EFILE-certified software.
            </p>
          )}
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>Filing checklist</h3></div>
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            "Download a T4 PDF for each employee and give them a copy before Feb 28.",
            "File a T4 Summary (RL-1 in QC) with CRA by Feb 28 — file online via CRA My Business Account if you have more than 5 employees.",
            "Verify Box 14 = gross + vacation pay. Verify Box 16 + 16A match your remittances.",
            "Employer CPP match = Box 16 amount. Employer EI = Box 18 × 1.4.",
            "Reconcile CRA remittances (PD7A) with the totals above before filing.",
          ].map((item, i) => (
            <div key={i} style={{
              display: "flex", gap: 12, alignItems: "flex-start",
              padding: "10px 14px", background: "var(--paper-sunken)",
              borderRadius: "var(--radius)", border: "1px solid var(--line)"
            }}>
              <span style={{ fontWeight: 700, color: "var(--brand-strong)", minWidth: 20 }}>{i + 1}.</span>
              <span style={{ fontSize: "0.88rem" }}>{item}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
