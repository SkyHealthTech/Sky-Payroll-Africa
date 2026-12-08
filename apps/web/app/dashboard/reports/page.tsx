import Link from "next/link";
import { requireCurrentOrg } from "../../../lib/dal";
import { createClient } from "../../../lib/supabase/server";
import { YearPicker } from "./year-picker";
import { MonthPicker } from "./month-picker";

function money(n: number) {
  return Number(n).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

interface YtdRow {
  id: string;
  name: string;
  province: string;
  gross: number;
  vacation: number;
  cpp: number;
  ei: number;
  tax: number;
  net: number;
  runCount: number;
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  // Determine requested year — default to current year, fall back to oldest run year if no data
  const params = await searchParams;
  const currentYear = new Date().getFullYear();
  const year = Number(params.year ?? currentYear);
  const rawMonth = Number(params.month ?? 0);
  const month = rawMonth >= 1 && rawMonth <= 12 ? rawMonth : null;
  const monthLabel = month
    ? new Date(year, month - 1, 1).toLocaleDateString("en-CA", { month: "long", year: "numeric" })
    : null;

  // ── Step 1: Get qualifying pay run IDs for this org + year + status ──
  // Two-step approach is more reliable than filtering on embedded resources.
  const { data: runs } = await supabase
    .from("pay_runs")
    .select("id")
    .eq("organization_id", org.organizationId)
    .in("status", ["approved", "paid"])
    .gte("period_start", month ? `${year}-${String(month).padStart(2, "0")}-01` : `${year}-01-01`)
    .lte("period_end", month ? `${year}-${String(month).padStart(2, "0")}-${new Date(year, month, 0).getDate()}` : `${year}-12-31`);

  const runIds = (runs ?? []).map((r) => r.id);

  // ── Step 2: Pull pay run lines for those run IDs ──
  const { data: lines } = runIds.length
    ? await supabase
        .from("pay_run_lines")
        .select("employee_id, gross, vacation_pay, cpp, cpp2, ei, fed_tax, prov_tax, net, pay_run_id")
        .in("pay_run_id", runIds)
    : { data: [] };

  // Pull employees for name lookup
  const { data: employees } = await supabase
    .from("employees")
    .select("id, first_name, last_name, province")
    .eq("organization_id", org.organizationId);

  const empMap = new Map(
    (employees ?? []).map((e) => [
      e.id,
      { name: `${e.first_name} ${e.last_name}`, province: e.province },
    ])
  );

  // Aggregate by employee
  const totals = new Map<string, YtdRow>();
  for (const line of lines ?? []) {
    const emp = empMap.get(line.employee_id);
    if (!emp) continue;
    const existing = totals.get(line.employee_id) ?? {
      id: line.employee_id,
      name: emp.name,
      province: emp.province,
      gross: 0, vacation: 0, cpp: 0, ei: 0, tax: 0, net: 0, runCount: 0,
    };
    existing.gross    += Number(line.gross);
    existing.vacation += Number(line.vacation_pay ?? 0);
    existing.cpp      += Number(line.cpp ?? 0) + Number(line.cpp2 ?? 0);
    existing.ei       += Number(line.ei ?? 0);
    existing.tax      += Number(line.fed_tax ?? 0) + Number(line.prov_tax ?? 0);
    existing.net      += Number(line.net);
    existing.runCount += 1;
    totals.set(line.employee_id, existing);
  }

  const rows = [...totals.values()].sort((a, b) => a.name.localeCompare(b.name));

  const grandGross    = rows.reduce((s, r) => s + r.gross, 0);
  const grandVacation = rows.reduce((s, r) => s + r.vacation, 0);
  const grandCpp      = rows.reduce((s, r) => s + r.cpp, 0);
  const grandEi       = rows.reduce((s, r) => s + r.ei, 0);
  const grandTax      = rows.reduce((s, r) => s + r.tax, 0);
  const grandNet      = rows.reduce((s, r) => s + r.net, 0);

  return (
    <div className="page">
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 4 }}>
        <div>
          <h1 style={{ margin: 0 }}>Year-to-date report</h1>
          <p className="page-sub" style={{ margin: "4px 0 0" }}>
            {org.organizationName} · Jan 1 – Dec 31, {year} · Approved &amp; paid pay runs only
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <MonthPicker currentMonth={month} currentYear={year} />
          <YearPicker currentYear={year} />
        </div>
      </div>

      <div className="panel">
        <div className="panel-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3>Employee totals — {year}</h3>
          <span style={{ fontSize: "0.78rem", color: "var(--ink-faint)", fontWeight: 500 }}>
            {rows.length} employee{rows.length !== 1 ? "s" : ""}
          </span>
        </div>
        <div className="panel-body">
          {rows.length === 0 ? (
            <p className="empty-state">
              No approved pay runs yet this year — totals will appear here once you approve a pay run.
            </p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Prov.</th>
                    <th className="num">Gross</th>
                    <th className="num">Vacation</th>
                    <th className="num">CPP/QPP</th>
                    <th className="num">EI</th>
                    <th className="num">Income tax</th>
                    <th className="num">Net pay</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div className="row-name">{r.name}</div>
                        <div className="row-sub">{r.runCount} pay run{r.runCount !== 1 ? "s" : ""}</div>
                      </td>
                      <td>{r.province}</td>
                      <td className="num">{money(r.gross)}</td>
                      <td className="num">{money(r.vacation)}</td>
                      <td className="num">{money(r.cpp)}</td>
                      <td className="num">{money(r.ei)}</td>
                      <td className="num">{money(r.tax)}</td>
                      <td className="num" style={{ fontWeight: 600 }}>{money(r.net)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ borderTop: "2px solid var(--brand-strong)", background: "var(--paper-sunken)" }}>
                    <td colSpan={2} style={{ fontWeight: 700, padding: "12px 8px" }}>Total</td>
                    <td className="num" style={{ fontWeight: 600 }}>{money(grandGross)}</td>
                    <td className="num" style={{ fontWeight: 600 }}>{money(grandVacation)}</td>
                    <td className="num" style={{ fontWeight: 600 }}>{money(grandCpp)}</td>
                    <td className="num" style={{ fontWeight: 600 }}>{money(grandEi)}</td>
                    <td className="num" style={{ fontWeight: 600 }}>{money(grandTax)}</td>
                    <td className="num" style={{ fontWeight: 700 }}>{money(grandNet)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
        <p className="panel-footnote">
          CPP/QPP includes both CPP and CPP2 (or QPP/QPP2) contributions withheld from employees.
          Income tax is federal + provincial combined. These figures come from approved pay runs only —
          draft or voided runs are excluded. Use this table as a starting point for T4 slips;
          always reconcile against CRA&apos;s records before filing.
        </p>
      </div>

      <div className="panel">
        <div className="panel-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3>T4 slips</h3>
          <Link href={`/dashboard/reports/t4/${year}`} className="icon-btn">
            Open T4 page →
          </Link>
        </div>
        <div className="panel-body">
          <p style={{ fontSize: "0.9rem", marginBottom: 0 }}>
            Download individual T4 PDFs for each employee and see the full filing checklist on the{" "}
            <Link href={`/dashboard/reports/t4/${year}`} style={{ color: "var(--brand-strong)", fontWeight: 600 }}>
              T4 — {year} page
            </Link>.
            T4s are due to employees and CRA by Feb 28, {year + 1}.
          </p>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3>RL-1 slips (Québec)</h3>
          <Link href={`/dashboard/reports/rl1/${year}`} className="icon-btn">
            Open RL-1 page →
          </Link>
        </div>
        <div className="panel-body">
          <p style={{ fontSize: "0.9rem", marginBottom: 0, lineHeight: 1.6 }}>
            Relevé 1 (RL-1) slips are required for all Quebec employees in addition to the federal T4.
            Sky Payroll generates RL-1 boxes A (revenus), B (RRQ/QPP), C (AE/EI), E (impôt QC), and G (RQAP/QPIP)
            for employees with province set to <strong>QC</strong>.{" "}
            <Link href={`/dashboard/reports/rl1/${year}`} style={{ color: "var(--brand-strong)", fontWeight: 600 }}>
              View RL-1 — {year}
            </Link>.
            RL-1s are due to employees and Revenu Québec by Feb 28, {year + 1}.
          </p>
        </div>
      </div>

      <div className="panel" style={{ border: "1.5px solid rgba(180,83,9,0.22)", background: "rgba(180,83,9,0.03)" }}>
        <div className="panel-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ color: "var(--gold-strong)" }}>🇨🇦 File T4s with CRA</h3>
          <Link href="/dashboard/reports/cra-filing" className="btn-primary btn-sm"
            style={{ background: "linear-gradient(135deg, var(--gold-strong), var(--gold))", textDecoration: "none", color: "#fff", paddingLeft: 16, paddingRight: 16, fontSize: "0.82rem" }}>
            Open CRA Filing →
          </Link>
        </div>
        <div className="panel-body">
          <p style={{ fontSize: "0.9rem", marginBottom: 0, lineHeight: 1.6 }}>
            Generate the official CRA T4 XML for <strong>{year - 1}</strong> and file electronically via
            CRA Internet File Transfer or My Business Account. Sky Payroll produces a schema-compliant XML
            you can upload directly — no manual data entry at the CRA portal. Once CRA opens a
            machine-to-machine API, filing will be fully automatic.
          </p>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>T4 box reference</h3>
        </div>
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[
            { box: "Box 14", label: "Employment income", value: grandGross + grandVacation, note: "Gross earnings + vacation pay" },
            { box: "Box 16", label: "Employee's CPP contributions", value: grandCpp / 2, note: "Half of CPP/QPP total (employee share)" },
            { box: "Box 18", label: "Employee's EI premiums", value: grandEi, note: "EI withheld from employees" },
            { box: "Box 22", label: "Income tax deducted", value: grandTax, note: "Federal + provincial combined" },
          ].map((item) => (
            <div key={item.box} style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "12px 16px", background: "var(--paper-sunken)",
              borderRadius: "var(--radius)", border: "1px solid var(--line)"
            }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.82rem", color: "var(--brand-strong)" }}>{item.box}</div>
                <div style={{ fontWeight: 600, fontSize: "0.95rem" }}>{item.label}</div>
                <div style={{ fontSize: "0.78rem", color: "var(--ink-faint)", marginTop: 2 }}>{item.note}</div>
              </div>
              <div style={{ fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: "1.1rem", color: "var(--brand-strong)" }}>
                {money(item.value)}
              </div>
            </div>
          ))}
          <p style={{ fontSize: "0.78rem", color: "var(--ink-faint)", marginTop: 4, lineHeight: 1.5 }}>
            T4 slips are due to CRA and your employees by the last day of February following the tax year.
            Employer CPP matching (Box 16A) equals the employee CPP share. EI employer premium = employee EI × 1.4 factor.
            These are estimates to help you prepare — always confirm using CRA&apos;s official tools.
          </p>
        </div>
      </div>
    </div>
  );
}
