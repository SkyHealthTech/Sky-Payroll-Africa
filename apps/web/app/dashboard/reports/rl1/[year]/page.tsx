import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCurrentOrg } from "../../../../../lib/dal";
import { createClient } from "../../../../../lib/supabase/server";
import { decryptFieldOrNull, maskSin } from "../../../../../lib/crypto/field-encryption";

export default async function RL1YearPage({ params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  const taxYear = parseInt(year, 10);
  if (isNaN(taxYear) || taxYear < 2020 || taxYear > 2099) notFound();

  const org = await requireCurrentOrg();
  const supabase = await createClient();

  // Pull lines for Quebec employees only — QPP (stored as cpp_base/cpp2) + EI + Quebec tax + QPIP
  const { data: lines } = await supabase
    .from("pay_run_lines")
    .select(
      `employee_id, gross, vacation_accrued, cpp_base, cpp2, ei, provincial_tax, qpip,
       employees ( first_name, last_name, sin, province ),
       pay_runs!inner ( period_start, status, organization_id )`,
    )
    .eq("pay_runs.organization_id", org.organizationId)
    .in("pay_runs.status", ["approved", "paid"])
    .gte("pay_runs.period_start", `${taxYear}-01-01`)
    .lte("pay_runs.period_start", `${taxYear}-12-31`);

  // Aggregate by employee — QC only
  type RL1Row = {
    name: string;
    sinMasked: string;
    boxA: number; // Employment income (gross + vacation)
    boxB: number; // QPP contributions (cpp_base + cpp2)
    boxC: number; // EI premiums
    boxE: number; // Quebec income tax
    boxG: number; // QPIP premiums
  };

  const empMap = new Map<string, RL1Row>();

  for (const l of lines ?? []) {
    const emp = Array.isArray(l.employees) ? l.employees[0] : l.employees;
    if (!emp) continue;
    // Only Quebec employees get RL-1 (not T4 supplemented)
    if ((emp.province ?? "").toUpperCase() !== "QC") continue;

    const existing = empMap.get(l.employee_id) ?? {
      name: `${emp.last_name}, ${emp.first_name}`,
      // Decrypt only in server memory and keep just the masked form.
      sinMasked: maskSin(decryptFieldOrNull(emp.sin)),
      boxA: 0,
      boxB: 0,
      boxC: 0,
      boxE: 0,
      boxG: 0,
    };
    existing.boxA += Number(l.gross ?? 0) + Number(l.vacation_accrued ?? 0);
    existing.boxB += Number(l.cpp_base ?? 0) + Number(l.cpp2 ?? 0);
    existing.boxC += Number(l.ei ?? 0);
    existing.boxE += Number(l.provincial_tax ?? 0);
    existing.boxG += Number((l as Record<string, unknown>).qpip ?? 0);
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
      <h1>Relevé 1 (RL-1) — {taxYear}</h1>
      <p className="page-sub">{org.organizationName} · Québec employees · Approved &amp; paid pay runs only</p>

      <div className="panel">
        <div className="panel-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3>Employés — {rows.length} RL-1{rows.length !== 1 ? "s" : ""}</h3>
          {rows.length > 0 && (
            <span style={{ fontSize: "0.78rem", color: "var(--ink-faint)" }}>
              Dû à Revenu Québec et aux employés avant le 28 fév. {taxYear + 1}
            </span>
          )}
        </div>
        <div className="panel-body">
          {rows.length === 0 ? (
            <p className="empty-state">
              No Quebec employees with approved pay runs for {taxYear}. RL-1 slips are only generated for employees with province set to QC.
            </p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Employé</th>
                    <th>NAS</th>
                    <th className="num">Case A — Revenus</th>
                    <th className="num">Case B — RRQ</th>
                    <th className="num">Case C — AE</th>
                    <th className="num">Case E — Impôt QC</th>
                    <th className="num">Case G — RQAP</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([empId, r]) => (
                    <tr key={empId}>
                      <td className="row-name">{r.name}</td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}>{r.sinMasked}</td>
                      <td className="num">{money(r.boxA)}</td>
                      <td className="num">{money(r.boxB)}</td>
                      <td className="num">{money(r.boxC)}</td>
                      <td className="num">{money(r.boxE)}</td>
                      <td className="num">{r.boxG === 0
                        ? <span style={{ color: "var(--ink-faint)", fontSize: "0.8rem" }}>—</span>
                        : money(r.boxG)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rows.length > 0 && (
            <p className="panel-footnote">
              NAS (numéros d&apos;assurance sociale) are masked for security. The full NAS appears on the downloaded RL-1 PDF.
              File RL-1s with Revenu Québec via{" "}
              <a href="https://www.revenuquebec.ca/en/businesses/source-deductions-and-employer-contributions/filing-the-rl-1-slip/" target="_blank" rel="noopener noreferrer">
                Revenu Québec RL-1 filing
              </a>.
              Case G (RQAP) shows — if no QPIP amounts have been recorded — run migration 0025 and ensure the payroll calculator is populating QPIP for Quebec employees.
            </p>
          )}
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>Boîtes RL-1 — Référence</h3></div>
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[
            {
              box: "Case A",
              label: "Revenus d'emploi",
              desc: "Gross employment income + vacation pay",
              note: "Equivalent to T4 Box 14",
              color: "#1d4ed8",
            },
            {
              box: "Case B",
              label: "Cotisations au RRQ",
              desc: "Quebec Pension Plan (QPP) contributions — replaces CPP for QC employees",
              note: "Uses cpp_base + cpp2 columns (same DB field, QPP in QC)",
              color: "#0369a1",
            },
            {
              box: "Case C",
              label: "Cotisations à l'assurance-emploi",
              desc: "Employment Insurance premiums withheld",
              note: "Same as T4 Box 18",
              color: "var(--brand)",
            },
            {
              box: "Case E",
              label: "Impôt du Québec retenu",
              desc: "Quebec provincial income tax withheld",
              note: "Uses provincial_tax column (QC employees only)",
              color: "#0f766e",
            },
            {
              box: "Case G",
              label: "Cotisations au RQAP",
              desc: "Quebec Parental Insurance Plan (QPIP) premiums — QC-specific",
              note: "Requires migration 0025 (qpip column). Shows — until populated.",
              color: "var(--gold-strong)",
            },
          ].map((item) => (
            <div key={item.box} style={{
              display: "flex", justifyContent: "space-between", alignItems: "flex-start",
              padding: "12px 16px", background: "var(--paper-sunken)",
              borderRadius: "var(--radius)", border: "1px solid var(--line)"
            }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.82rem", color: item.color }}>{item.box}</div>
                <div style={{ fontWeight: 600, fontSize: "0.95rem" }}>{item.label}</div>
                <div style={{ fontSize: "0.78rem", color: "var(--ink-faint)", marginTop: 2, lineHeight: 1.4 }}>{item.desc}</div>
                <div style={{ fontSize: "0.75rem", color: "var(--ink-faint)", marginTop: 3, fontStyle: "italic" }}>{item.note}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>Liste de vérification — Filing checklist</h3></div>
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            "Give each Quebec employee their RL-1 copy before February 28.",
            "File the RL-1 Summary (Sommaire 1) with Revenu Québec by February 28 — file online if you have more than 5 employees.",
            "Also file a T4 for each Quebec employee with CRA (they receive both a T4 and an RL-1).",
            "Verify Case A = gross + vacation pay. Verify Case B matches your RRQ remittances.",
            "Employer QPP matching = Case B amount. Employer EI = Case C × 1.4.",
            "Verify RQAP (Case G) if applicable — QPIP applies to all Quebec workers regardless of immigration status.",
            "Reconcile Revenu Québec remittances (TPZ-1015 form) against the totals above before filing.",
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
