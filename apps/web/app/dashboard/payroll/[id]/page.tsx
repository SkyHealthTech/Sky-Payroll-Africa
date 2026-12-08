import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCurrentOrg } from "../../../../lib/dal";
import { createClient } from "../../../../lib/supabase/server";
import { approvePayRun, deletePayRun } from "../../../../lib/actions/payroll";
import { HoursForm } from "./hours-form";
import { SendPayrollForm } from "./send-payroll-form";
import { DeleteDraftButton } from "./delete-draft-button";
import { DeductionOverrideForm } from "./deduction-override-form";

function money(n: number) {
  return Number(n).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

interface LineRow {
  id: string;
  employee_id: string;
  hours: number;
  overtime_hours: number;
  overtime_gross: number;
  gross: number;
  cpp_base: number;
  cpp2: number;
  ei: number;
  federal_tax: number;
  provincial_tax: number;
  total_deductions: number;
  net: number;
  employer_cpp: number;
  employer_cpp2: number;
  employer_ei: number;
  vacation_accrued: number;
  cpp_override:             number | null;
  cpp2_override:            number | null;
  ei_override:              number | null;
  federal_tax_override:     number | null;
  provincial_tax_override:  number | null;
  extra_deductions:         number;
  extra_deductions_note:    string | null;
  employees: { first_name: string; last_name: string; pay_type: "hourly" | "salary" } | null;
}

export default async function PayRunDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: payRun } = await supabase
    .from("pay_runs")
    .select("id, organization_id, period_start, period_end, status, approved_at, payment_date, payment_status")
    .eq("id", id)
    .maybeSingle();

  if (!payRun || payRun.organization_id !== org.organizationId) {
    notFound();
  }

  const { data: lines } = await supabase
    .from("pay_run_lines")
    .select(
      "id, employee_id, hours, overtime_hours, overtime_gross, gross, cpp_base, cpp2, ei, federal_tax, provincial_tax, total_deductions, net, employer_cpp, employer_cpp2, employer_ei, vacation_accrued, cpp_override, cpp2_override, ei_override, federal_tax_override, provincial_tax_override, extra_deductions, extra_deductions_note, employees ( first_name, last_name, pay_type )",
    )
    .eq("pay_run_id", payRun.id)
    .order("employee_id");

  const typedLines = (lines ?? []) as unknown as LineRow[];
  const hasLines = typedLines.length > 0;
  const isDraft = payRun.status === "draft";

  const { data: employees } = await supabase
    .from("employees")
    .select("id, first_name, last_name, pay_type, hourly_rate, hours_per_period, annual_salary, eft_institution, eft_transit, eft_account")
    .eq("organization_id", org.organizationId)
    .eq("status", "active")
    .order("first_name", { ascending: true });

  // Pre-flight: check if employer bank details are configured
  const { data: orgDetails } = await supabase
    .from("organizations")
    .select("eft_institution, eft_transit, eft_account")
    .eq("id", org.organizationId)
    .maybeSingle();
  const orgBankMissing = !orgDetails?.eft_institution || !orgDetails?.eft_transit || !orgDetails?.eft_account;
  const employeeById = new Map((employees ?? []).map((e: any) => [e.id, e]));
  const missingEft = typedLines
    .map((line: any) => employeeById.get(line.employee_id))
    .filter((e: any) => e && (!e.eft_institution || !e.eft_transit || !e.eft_account))
    .map((e: any) => `${e.first_name} ${e.last_name}`);

  // Pull approved time-clock entries for the pay period and aggregate into hours per employee
  // Use UTC-8 offset (westernmost Canadian timezone) so that a 11:59pm
  // shift on the last day of the period is always captured regardless of
  // the local timezone. "2026-09-30T23:59:59-08:00" = "2026-10-01T07:59:59Z".
  const periodStart = payRun.period_start + "T00:00:00-08:00";
  const periodEnd   = payRun.period_end   + "T23:59:59-08:00";

  const { data: timeEntries } = await supabase
    .from("time_entries")
    .select("employee_id, total_minutes, adjusted_minutes")
    .eq("organization_id", org.organizationId)
    .not("clocked_out_at", "is", null)
    .not("approved_at", "is", null)
    .gte("clocked_in_at", periodStart)
    .lte("clocked_in_at", periodEnd);

  const timeclockHours: Record<string, number> = {};
  for (const entry of timeEntries ?? []) {
    // Use admin-adjusted minutes when set; fall back to recorded total
    const mins = Number((entry as any).adjusted_minutes ?? entry.total_minutes) || 0;
    timeclockHours[entry.employee_id] = (timeclockHours[entry.employee_id] ?? 0) + mins / 60;
  }
  // Round to 2 decimal places
  for (const k of Object.keys(timeclockHours)) {
    timeclockHours[k] = Math.round(timeclockHours[k] * 100) / 100;
  }

  const totals = typedLines.reduce(
    (acc, l) => {
      const eCpp  = l.cpp_override !== null ? Number(l.cpp_override) : Number(l.cpp_base) + Number(l.cpp2);
      const eEi   = l.ei_override  !== null ? Number(l.ei_override)  : Number(l.ei);
      const eFed  = l.federal_tax_override   !== null ? Number(l.federal_tax_override)   : Number(l.federal_tax);
      const eProv = l.provincial_tax_override !== null ? Number(l.provincial_tax_override) : Number(l.provincial_tax);
      return {
        gross: acc.gross + Number(l.gross),
        deductions: acc.deductions + Number(l.total_deductions),
        net: acc.net + Number(l.net),
        employerCpp: acc.employerCpp + Number(l.employer_cpp) + Number(l.employer_cpp2),
        employerEi: acc.employerEi + Number(l.employer_ei),
        vacation: acc.vacation + Number(l.vacation_accrued),
        // CRA remittance totals
        employeeCpp: acc.employeeCpp + eCpp,
        employeeEi:  acc.employeeEi  + eEi,
        employeeTax: acc.employeeTax + eFed + eProv,
      };
    },
    { gross: 0, deductions: 0, net: 0, employerCpp: 0, employerEi: 0, vacation: 0, employeeCpp: 0, employeeEi: 0, employeeTax: 0 },
  );

  return (
    <div className="page">
      <p className="page-sub">
        <Link href="/dashboard/payroll">← Payroll</Link>
      </p>
      <h1>
        Pay run: {payRun.period_start} – {payRun.period_end}
      </h1>
      <p className="page-sub">
        <span className={`pill ${payRun.status === "void" ? "pill-inactive" : "pill-active"}`}>{payRun.status}</span>
        {payRun.status !== "draft" && payRun.approved_at && (
          <> · Locked in on {new Date(payRun.approved_at).toLocaleDateString("en-CA")}</>
        )}
        {(payRun as any).payment_status && (
          <>
            {" "}·{" "}
            <span className={`pill ${(payRun as any).payment_status === "disbursed" ? "pill-active" : ""}`}>
              {(payRun as any).payment_status}
            </span>
            {(payRun as any).payment_date && (payRun as any).payment_status === "scheduled" && (
              <> for {(payRun as any).payment_date}</>
            )}
          </>
        )}
        {isDraft && (
          <DeleteDraftButton
            action={async () => {
              "use server";
              await deletePayRun(payRun.id);
            }}
          />
        )}
      </p>

      {hasLines && (
        <div className="panel">
          <div className="panel-head">
            <h3>Calculated pay</h3>
          </div>
          <div className="panel-body">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th className="num">Hours</th>
                    <th className="num">Gross</th>
                    <th className="num">CPP/QPP</th>
                    <th className="num">EI</th>
                    <th className="num">Fed tax</th>
                    <th className="num">Prov tax</th>
                    <th className="num">Net pay</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {typedLines.map((l) => {
                    const effectiveCpp = l.cpp_override !== null ? Number(l.cpp_override) : Number(l.cpp_base) + Number(l.cpp2);
                    const effectiveEi  = l.ei_override  !== null ? Number(l.ei_override)  : Number(l.ei);
                    const effectiveFed = l.federal_tax_override  !== null ? Number(l.federal_tax_override)  : Number(l.federal_tax);
                    const effectiveProv = l.provincial_tax_override !== null ? Number(l.provincial_tax_override) : Number(l.provincial_tax);
                    const empName = l.employees ? `${l.employees.first_name} ${l.employees.last_name}` : "—";
                    return (
                      <tr key={l.id}>
                        <td className="row-name">{empName}</td>
                        <td className="num">
                          {l.employees?.pay_type === "salary" ? "—" : (
                            <div>
                              <div>{Number(l.hours).toFixed(2)}</div>
                              {Number(l.overtime_hours) > 0 && (
                                <div style={{ fontSize: "0.72rem", color: "var(--gold-strong)", fontWeight: 600, marginTop: 2 }}>
                                  +{Number(l.overtime_hours).toFixed(2)} OT
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="num">
                          <div>{money(l.gross)}</div>
                          {Number(l.overtime_gross) > 0 && (
                            <div style={{ fontSize: "0.72rem", color: "var(--gold-strong)", marginTop: 2 }}>
                              incl. {money(Number(l.overtime_gross))} OT
                            </div>
                          )}
                        </td>
                        <td className="num">
                          <div>−{money(effectiveCpp)}</div>
                          {l.cpp_override !== null && <div style={{ fontSize: "0.68rem", color: "var(--gold-strong)" }}>overridden</div>}
                        </td>
                        <td className="num">
                          <div>−{money(effectiveEi)}</div>
                          {l.ei_override !== null && <div style={{ fontSize: "0.68rem", color: "var(--gold-strong)" }}>overridden</div>}
                        </td>
                        <td className="num">
                          <div>−{money(effectiveFed)}</div>
                          {l.federal_tax_override !== null && <div style={{ fontSize: "0.68rem", color: "var(--gold-strong)" }}>overridden</div>}
                        </td>
                        <td className="num">
                          <div>−{money(effectiveProv)}</div>
                          {l.provincial_tax_override !== null && <div style={{ fontSize: "0.68rem", color: "var(--gold-strong)" }}>overridden</div>}
                        </td>
                        <td className="num">
                          <div>{money(l.net)}</div>
                          {Number(l.extra_deductions) > 0 && (
                            <div style={{ fontSize: "0.68rem", color: "var(--ink-faint)" }}>
                              {l.extra_deductions_note ?? "Extra deductions"}: −{money(Number(l.extra_deductions))}
                            </div>
                          )}
                        </td>
                        <td className="row-actions" style={{ whiteSpace: "nowrap" }}>
                          {isDraft && (
                            <DeductionOverrideForm
                              line={{
                                id: l.id,
                                gross: Number(l.gross),
                                cpp_base: Number(l.cpp_base),
                                cpp2: Number(l.cpp2),
                                ei: Number(l.ei),
                                federal_tax: Number(l.federal_tax),
                                provincial_tax: Number(l.provincial_tax),
                                total_deductions: Number(l.total_deductions),
                                net: Number(l.net),
                                cpp_override: l.cpp_override,
                                cpp2_override: l.cpp2_override,
                                ei_override: l.ei_override,
                                federal_tax_override: l.federal_tax_override,
                                provincial_tax_override: l.provincial_tax_override,
                                extra_deductions: Number(l.extra_deductions ?? 0),
                                extra_deductions_note: l.extra_deductions_note ?? null,
                              }}
                              payRunId={payRun.id}
                              employeeName={empName}
                            />
                          )}
                          {!isDraft && (
                            <a href={`/dashboard/payroll/${payRun.id}/stub/${l.employee_id}`} target="_blank" className="icon-btn">
                              Pay stub
                            </a>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="row-name">Total</td>
                    <td></td>
                    <td className="num">{money(totals.gross)}</td>
                    <td className="num" colSpan={4}></td>
                    <td className="num">{money(totals.net)}</td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <p className="panel-footnote">
              Employer also owes {money(totals.employerCpp)} in matching CPP/QPP, {money(totals.employerEi)} in
              matching EI, and {money(totals.vacation)} in accrued vacation pay for this period — total employer cost
              of {money(totals.gross + totals.employerCpp + totals.employerEi + totals.vacation)}.
            </p>

            {isDraft ? (
              <form
                action={async () => {
                  "use server";
                  await approvePayRun(payRun.id);
                }}
                style={{ marginTop: 16 }}
              >
                <button type="submit" className="btn-primary" style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}>
                  Approve pay run
                </button>
                <p className="panel-footnote">
                  Once approved, these numbers are locked in and can&apos;t be edited — this is what turns into pay stubs.
                </p>
              </form>
            ) : (
              <div style={{ marginTop: 20 }}>
                {/* 1-click Sky Wire disbursement */}
                <SendPayrollForm
                  payRunId={payRun.id}
                  periodEnd={payRun.period_end}
                  savedPaymentDate={(payRun as any).payment_date ?? null}
                  orgBankMissing={orgBankMissing}
                />

                {/* Disbursement status link (visible after send) */}
                <div style={{ marginTop: 8 }}>
                  <a
                    href={`/dashboard/payroll/${payRun.id}/disbursement`}
                    style={{ fontSize: "0.82rem", color: "var(--ink-faint)" }}
                  >
                    View disbursement status →
                  </a>
                </div>

                {/* ── CRA Payroll Remittance ── */}
                <div style={{ marginTop: 24, padding: "18px 20px", borderRadius: 10, background: "rgba(192,57,43,.04)", border: "1px solid rgba(192,57,43,.18)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <span style={{ fontSize: 18 }}>🏛</span>
                    <strong style={{ fontSize: "0.9rem", color: "var(--ink)" }}>CRA Payroll Remittance</strong>
                  </div>
                  <p style={{ fontSize: "0.78rem", color: "var(--ink-faint)", margin: "0 0 12px", lineHeight: 1.6 }}>
                    Due to the Receiver General by the <strong>15th of the following month</strong> (threshold-2: 3rd business day after the 7th &amp; 22nd).
                    Use your Business Number + <code style={{ fontSize: "0.75rem" }}>RP0001</code> as the payee account (e.g. <code style={{ fontSize: "0.75rem" }}>123456789RP0001</code>).
                  </p>

                  {/* Breakdown */}
                  <div style={{ borderRadius: 8, overflow: "hidden", border: "1px solid rgba(192,57,43,.14)", marginBottom: 14 }}>
                    {[
                      { label: "Employee CPP/QPP",        value: totals.employeeCpp },
                      { label: "Employer CPP/QPP (match)", value: totals.employerCpp },
                      { label: "Employee EI",              value: totals.employeeEi  },
                      { label: "Employer EI (1.4×)",       value: totals.employerEi  },
                      { label: "Employee income tax",      value: totals.employeeTax },
                    ].map((row, i) => (
                      <div key={row.label} style={{ display: "flex", justifyContent: "space-between", padding: "7px 14px", background: i % 2 === 0 ? "transparent" : "rgba(192,57,43,.03)", fontSize: "0.82rem" }}>
                        <span style={{ color: "var(--ink-faint)" }}>{row.label}</span>
                        <span style={{ fontWeight: 600 }}>{money(row.value)}</span>
                      </div>
                    ))}
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "9px 14px", background: "rgba(192,57,43,.08)", borderTop: "1px solid rgba(192,57,43,.18)" }}>
                      <span style={{ fontWeight: 700, fontSize: "0.86rem" }}>Total remittance due</span>
                      <span style={{ fontWeight: 800, fontSize: "0.9rem", color: "var(--critical)" }}>
                        {money(totals.employeeCpp + totals.employerCpp + totals.employeeEi + totals.employerEi + totals.employeeTax)}
                      </span>
                    </div>
                  </div>

                  {/* Bank portals */}
                  <p style={{ fontSize: "0.76rem", color: "var(--ink-faint)", margin: "0 0 8px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>Pay via online banking</p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {[
                      { name: "TD Bank",       url: "https://easyweb.td.com/",                                                                                   color: "#2a5bac" },
                      { name: "RBC",           url: "https://www.rbcroyalbank.com/ways-to-bank/online-banking/",                                                  color: "#003168" },
                      { name: "BMO",           url: "https://www.bmo.com/en-ca/main/personal/banking/ways-to-bank/online-banking/",                              color: "#0075be" },
                      { name: "Scotiabank",    url: "https://www.scotiabank.com/ca/en/personal/banking/ways-to-bank/online-banking.html",                        color: "#ec111a" },
                      { name: "CIBC",          url: "https://www.cibc.com/en/ways-to-bank/online-banking.html",                                                  color: "#8c0000" },
                      { name: "CRA My Payment", url: "https://www.canada.ca/en/revenue-agency/services/e-services/payment-save-time-pay-online.html",             color: "#26374a" },
                    ].map(b => (
                      <a key={b.name} href={b.url} target="_blank" rel="noopener noreferrer"
                        style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 11px", borderRadius: 6,
                          border: `1px solid ${b.color}30`, background: `${b.color}08`,
                          fontSize: "0.75rem", fontWeight: 600, color: b.color, textDecoration: "none" }}>
                        🏦 {b.name}
                      </a>
                    ))}
                  </div>
                  <p style={{ fontSize: "0.74rem", color: "var(--ink-faint)", margin: "8px 0 0", lineHeight: 1.5 }}>
                    In bill payments, search <em>&ldquo;CRA&rdquo;</em>, <em>&ldquo;Canada Revenue&rdquo;</em>, or <em>&ldquo;Receiver General&rdquo;</em>.
                    The payee is usually listed as <em>CRA (Revenue Canada) Payroll</em> or <em>Federal Tax – Payroll</em>.
                  </p>
                </div>

                {/* Manual EFT fallback */}
                {missingEft.length > 0 && (
                  <div style={{ marginTop: 16, padding: "12px 14px", borderRadius: 12, border: "1px solid rgba(180,83,9,.28)", background: "rgba(180,83,9,.06)", fontSize: "0.8rem", lineHeight: 1.55 }}>
                    <strong style={{ color: "var(--gold-strong)" }}>Direct deposit details missing for {missingEft.length} {missingEft.length === 1 ? "employee" : "employees"}:</strong>{" "}
                    {missingEft.join(", ")}.{" "}
                    <a href="/dashboard/employees" style={{ color: "var(--brand)", fontWeight: 700 }}>Add bank details</a>{" "}
                    or download a file containing only employees with bank details.{" "}
                    <a href={`/dashboard/payroll/${payRun.id}/eft?partial=1`} download style={{ color: "var(--brand)", fontWeight: 700 }}>
                      Download banked employees only
                    </a>
                  </div>
                )}
                <details open style={{ marginTop: 20 }}>
                  <summary style={{ fontSize: "0.82rem", color: "var(--ink-faint)", cursor: "pointer", userSelect: "none" }}>
                    Prefer to upload an EFT file yourself?
                  </summary>
                  <div style={{ marginTop: 10, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                    <a
                      href={`/dashboard/payroll/${payRun.id}/eft`}
                      download
                      className="btn"
                      style={{ width: "auto", paddingLeft: 20, paddingRight: 20, textDecoration: "none", display: "inline-block", lineHeight: "2.2" }}
                    >
                      ↓ Download EFT file (CPA 005)
                    </a>
                    <p style={{ fontSize: "0.82rem", color: "var(--ink-faint)", margin: 0, maxWidth: 380, lineHeight: 1.5 }}>
                      Upload to your bank&apos;s business portal. Employees must have bank details saved under{" "}
                      <a href="/dashboard/employees">Employees</a> first.
                    </p>
                  </div>

                  <div style={{ marginTop: 16, padding: "14px 16px", borderRadius: 14, border: "1px solid var(--line)", background: "var(--n50)" }}>
                    <p style={{ fontSize: "0.74rem", color: "var(--ink-faint)", margin: "0 0 9px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em" }}>Bank portal shortcuts</p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {[
                        { name: "RBC Express", url: "https://www.rbcroyalbank.com/business/online-banking.html", color: "#003168" },
                        { name: "TD Commercial", url: "https://www.tdcommercialbanking.com/", color: "#2a5bac" },
                        { name: "BMO Business", url: "https://www.bmo.com/main/business/", color: "#0075be" },
                        { name: "Scotiabank Business", url: "https://www.scotiabank.com/ca/en/business.html", color: "#ec111a" },
                        { name: "CIBC Business", url: "https://www.cibc.com/en/business.html", color: "#8c0000" },
                        { name: "Desjardins", url: "https://www.desjardins.com/ca/business/", color: "#00874e" },
                        { name: "National Bank", url: "https://www.nbc.ca/business.html", color: "#e31b23" },
                      ].map(b => (
                        <a key={b.name} href={b.url} target="_blank" rel="noopener noreferrer"
                          style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 10px", borderRadius: 99,
                            border: `1px solid ${b.color}30`, background: "#fff", fontSize: "0.72rem", fontWeight: 700,
                            color: b.color, textDecoration: "none" }}>
                          ↗ {b.name}
                        </a>
                      ))}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8, marginTop: 12 }}>
                      {[
                        ["1", "Download the CPA-005 file"],
                        ["2", "Open your business banking EFT portal"],
                        ["3", "Upload the file and confirm the batch"],
                      ].map(([n, label]) => (
                        <div key={n} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: "0.76rem", color: "var(--ink-soft)", lineHeight: 1.4 }}>
                          <span style={{ width: 18, height: 18, borderRadius: "50%", background: "var(--brand)", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, flexShrink: 0 }}>{n}</span>
                          {label}
                        </div>
                      ))}
                    </div>
                    <p style={{ fontSize: "0.72rem", color: "var(--ink-faint)", margin: "10px 0 0", lineHeight: 1.5 }}>
                      RBC clients can upload the same file in RBC Express under Payments → EFT. Other banks may call it “Direct Deposit,” “Payroll Upload,” or “CPA-005.”
                    </p>
                  </div>
                </details>
              </div>
            )}
          </div>
        </div>
      )}

      {isDraft && (
        <div className="panel">
          <div className="panel-head">
            <h3>{hasLines ? "Recalculate" : "Enter hours"}</h3>
          </div>
          <div className="panel-body">
            {employees && employees.length > 0 ? (
              <HoursForm payRunId={payRun.id} employees={employees} recalculating={hasLines} timeclockHours={timeclockHours} />
            ) : (
              <p className="empty-state">No active employees to pay — add one first.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
