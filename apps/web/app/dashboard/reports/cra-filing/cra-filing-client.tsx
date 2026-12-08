"use client";

interface Slip {
  employeeId: string;
  firstName: string;
  lastName: string;
  /** Masked SIN — the full value never reaches the browser. */
  sinMasked: string;
  address: string;
  province: string;
  grossPay: number;
  cppEmployee: number;
  eiEmployee: number;
  incomeTax: number;
}

interface Props {
  org: { id: string; name: string };
  taxYear: number;
  slips: Slip[];
  /** XML generation requires owner/admin (full SINs are inserted server-side). */
  canDownloadXml: boolean;
}

function fmt(n: number) {
  return n.toFixed(2);
}

export function CraFilingClient({ org, taxYear, slips, canDownloadXml }: Props) {
  const totalGross = slips.reduce((s, e) => s + e.grossPay, 0);
  const totalCpp   = slips.reduce((s, e) => s + e.cppEmployee, 0);
  const totalEi    = slips.reduce((s, e) => s + e.eiEmployee, 0);
  const totalTax   = slips.reduce((s, e) => s + e.incomeTax, 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>

      {/* Summary card */}
      <div style={{ background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: 12, padding: "1.25rem 1.5rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}>
          {[
            { label: "Employees",        value: slips.length.toString() },
            { label: "Employment income", value: `$${totalGross.toLocaleString("en-CA", { minimumFractionDigits: 2 })}` },
            { label: "CPP withheld",      value: `$${totalCpp.toLocaleString("en-CA", { minimumFractionDigits: 2 })}` },
            { label: "Tax withheld",      value: `$${totalTax.toLocaleString("en-CA", { minimumFractionDigits: 2 })}` },
          ].map(({ label, value }) => (
            <div key={label}>
              <div style={{ fontSize: "0.75rem", color: "var(--ink-soft)", marginBottom: 2 }}>{label}</div>
              <div style={{ fontSize: "1.1rem", fontWeight: 700 }}>{value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Slips table */}
      <div style={{ border: "1px solid var(--border)", borderRadius: 12, overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
          <thead>
            <tr style={{ background: "var(--surface-raised)" }}>
              {["Employee", "SIN", "Gross (Box 14)", "CPP (Box 16)", "EI (Box 18)", "Tax (Box 22)"].map((h) => (
                <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontWeight: 600, color: "var(--ink-soft)", borderBottom: "1px solid var(--border)" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slips.map((s) => (
              <tr key={s.employeeId} style={{ borderBottom: "1px solid var(--border-faint)" }}>
                <td style={{ padding: "10px 14px" }}>{s.firstName} {s.lastName}</td>
                <td style={{ padding: "10px 14px", fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}>
                  {s.sinMasked}
                </td>
                <td style={{ padding: "10px 14px", fontFamily: "var(--font-mono)" }}>${fmt(s.grossPay)}</td>
                <td style={{ padding: "10px 14px", fontFamily: "var(--font-mono)" }}>${fmt(s.cppEmployee)}</td>
                <td style={{ padding: "10px 14px", fontFamily: "var(--font-mono)" }}>${fmt(s.eiEmployee)}</td>
                <td style={{ padding: "10px 14px", fontFamily: "var(--font-mono)" }}>${fmt(s.incomeTax)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Filing actions */}
      <div style={{ background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: 12, padding: "1.5rem" }}>
        <h3 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: 6 }}>File with CRA</h3>
        <p style={{ fontSize: "0.875rem", color: "var(--ink-soft)", marginBottom: 20, lineHeight: 1.6 }}>
          CRA accepts T4 XML via <strong>Internet File Transfer (IFT)</strong> or through <strong>My Business Account</strong>.
          Download the XML below, then upload it at the CRA portal. Once CRA opens a machine-to-machine API
          (announced for late 2026), Sky Payroll will file directly without any manual steps.
        </p>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {canDownloadXml ? (
            <a
              href="/dashboard/reports/cra-filing/xml"
              className="btn-primary"
              style={{ width: "auto", paddingLeft: 24, paddingRight: 24, textDecoration: "none", display: "inline-flex", alignItems: "center" }}
            >
              ↓ Download T4 XML
            </a>
          ) : (
            <span style={{ fontSize: "0.85rem", color: "var(--ink-soft)", alignSelf: "center" }}>
              Only an owner or admin can download the filing XML (it contains full SINs).
            </span>
          )}

          <a
            href="https://www.canada.ca/en/revenue-agency/services/e-services/filing-information-returns-electronically-t4-t4a/t4-internet-filing.html"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
            style={{ width: "auto", paddingLeft: 24, paddingRight: 24, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            Open CRA Internet Filing ↗
          </a>

          <a
            href="https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/business-account.html"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-ghost"
            style={{ width: "auto", paddingLeft: 16, paddingRight: 16, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.85rem" }}
          >
            My Business Account ↗
          </a>
        </div>

        <div style={{
          marginTop: 20, padding: "12px 16px",
          background: "rgba(139,92,246,0.06)", border: "1px solid rgba(139,92,246,0.2)",
          borderRadius: 8, fontSize: "0.82rem", color: "var(--ink-soft)", lineHeight: 1.6
        }}>
          <strong>How to file:</strong> Download the XML above → log in to CRA My Business Account or IFT → go to
          &ldquo;File a return&rdquo; → select T4 → upload the XML file → confirm. CRA will send an acknowledgement number
          within minutes. Filing deadline is the last day of February following the tax year.
        </div>
        <p style={{ marginTop: 12, marginBottom: 0, fontSize: "0.78rem", color: "var(--ink-faint)" }}>
          The XML is generated on the server at download time (SINs are decrypted there, never sent to this page).
          T4s for {taxYear} · {org.name}.
        </p>
      </div>
    </div>
  );
}
