/**
 * CRA Direct Filing — T4 / T4A XML Internet File Transfer
 *
 * CRA's Internet File Transfer (IFT) program lets employers file T4 slips
 * electronically via XML upload at:
 *   https://www.canada.ca/en/revenue-agency/services/e-services/
 *          filing-information-returns-electronically-t4-t4a/
 *
 * Flow:
 *  1. Sky Payroll generates the official CRA T4 XML schema.
 *  2. User can download the XML for manual upload (always works).
 *  3. "File directly" opens the CRA IFT upload page pre-confirmed so the
 *     user just pastes or drags their file.
 *
 * Privacy: this page only receives masked SINs. The XML itself is generated
 * on demand by `/dashboard/reports/cra-filing/xml`, which is owner/admin-only
 * and decrypts the SIN in memory.
 *
 * Future: once CRA opens a machine-to-machine API (announced for 2026+),
 * we will replace the manual-upload flow with a direct POST here.
 */

import Link from "next/link";
import { requireCurrentOrg } from "../../../../lib/dal";
import { createClient } from "../../../../lib/supabase/server";
import { decryptFieldOrNull, maskSin } from "../../../../lib/crypto/field-encryption";
import { loadT4FilingSlips } from "../../../../lib/cra-filing";
import { CraFilingClient } from "./cra-filing-client";

export const metadata = { title: "CRA Filing — Sky Payroll" };

export default async function CraFilingPage() {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const currentYear = new Date().getFullYear();
  const taxYear = currentYear - 1; // T4s are filed for the previous year

  // Aggregates approved/paid pay run lines by employee. SINs stay ciphertext
  // here; only the masked form is passed to the client component.
  const filingSlips = await loadT4FilingSlips(supabase, org.organizationId, taxYear);

  const slips = filingSlips.map((slip) => ({
    employeeId: slip.employeeId,
    firstName: slip.firstName,
    lastName: slip.lastName,
    sinMasked: maskSin(decryptFieldOrNull(slip.sinRaw)),
    address: slip.address,
    province: slip.province,
    grossPay: slip.grossPay,
    cppEmployee: slip.cppEmployee,
    eiEmployee: slip.eiEmployee,
    incomeTax: slip.incomeTax,
  }));

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "2rem 1.5rem" }}>
      <div style={{ marginBottom: 28 }}>
        <Link href="/dashboard/reports" style={{ fontSize: "0.82rem", color: "var(--ink-soft)", textDecoration: "none" }}>
          ← Reports
        </Link>
        <h1 style={{ fontSize: "1.5rem", fontWeight: 700, marginTop: 8, marginBottom: 4 }}>
          CRA Filing — {taxYear} T4 Slips
        </h1>
        <p style={{ color: "var(--ink-soft)", fontSize: "0.9rem", lineHeight: 1.6 }}>
          Review T4 data for <strong>{org.organizationName}</strong>, then download the XML or open
          CRA My Business Account to file electronically.
        </p>
      </div>

      {slips.length === 0 ? (
        <div style={{
          border: "1px solid var(--border)", borderRadius: 12, padding: "2.5rem",
          textAlign: "center", color: "var(--ink-soft)"
        }}>
          <p style={{ marginBottom: 8 }}>No approved pay runs found for {taxYear}.</p>
          <Link href="/dashboard/payroll" style={{ color: "var(--brand)", fontSize: "0.9rem" }}>
            Go to Payroll →
          </Link>
        </div>
      ) : (
        <CraFilingClient
          org={{ id: org.organizationId, name: org.organizationName }}
          taxYear={taxYear}
          slips={slips}
          canDownloadXml={org.role === "owner" || org.role === "admin"}
        />
      )}
    </div>
  );
}
