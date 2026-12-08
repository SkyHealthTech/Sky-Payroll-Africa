import { NextResponse } from "next/server";
import { requireCurrentOrg } from "../../../../../lib/dal";
import { createClient } from "../../../../../lib/supabase/server";
import { buildT4FilingXml, loadT4FilingSlips } from "../../../../../lib/cra-filing";
import { FieldEncryptionError, decryptField } from "../../../../../lib/crypto/field-encryption";
import { canViewSensitiveFields } from "../../../../../lib/sensitive-access";

/**
 * GET /dashboard/reports/cra-filing/xml
 *
 * Generates the CRA T4 IFT XML on the server. This is the only place the full
 * SIN is inserted into the filing document — the review page only ever shows
 * masked values. Owner/admin only.
 */
export async function GET() {
  const org = await requireCurrentOrg();

  if (!canViewSensitiveFields(org.role)) {
    return NextResponse.json(
      { error: "Only an owner or admin can download the T4 filing XML." },
      { status: 403 },
    );
  }

  const taxYear = new Date().getFullYear() - 1;
  const supabase = await createClient();
  const filingSlips = await loadT4FilingSlips(supabase, org.organizationId, taxYear);

  if (filingSlips.length === 0) {
    return NextResponse.json(
      { error: `No approved pay runs found for ${taxYear}.` },
      { status: 404 },
    );
  }

  const xmlSlips: Array<{
    firstName: string;
    lastName: string;
    sin: string;
    address: string;
    province: string;
    grossPay: number;
    cppEmployee: number;
    eiEmployee: number;
    incomeTax: number;
  }> = [];
  const missingSin: string[] = [];
  const undecryptable: string[] = [];

  for (const slip of filingSlips) {
    let sin: string | null;
    try {
      sin = decryptField(slip.sinRaw);
    } catch (error) {
      console.error(
        "[cra-filing-xml] could not decrypt SIN:",
        error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
      );
      undecryptable.push(slip.employeeId);
      continue;
    }

    if (!sin || sin.replace(/\D/g, "").length !== 9) {
      missingSin.push(`${slip.firstName} ${slip.lastName}`);
      continue;
    }

    xmlSlips.push({
      firstName: slip.firstName,
      lastName: slip.lastName,
      sin,
      address: slip.address,
      province: slip.province,
      grossPay: slip.grossPay,
      cppEmployee: slip.cppEmployee,
      eiEmployee: slip.eiEmployee,
      incomeTax: slip.incomeTax,
    });
  }

  if (missingSin.length > 0) {
    return NextResponse.json(
      { error: `Missing or invalid SIN for: ${missingSin.join(", ")}. Add a 9-digit SIN before filing.` },
      { status: 400 },
    );
  }
  if (undecryptable.length > 0) {
    return NextResponse.json(
      { error: "One or more SINs could not be decrypted. Ask an administrator to check PAYROLL_ENCRYPTION_KEY." },
      { status: 500 },
    );
  }

  const xml = buildT4FilingXml(org.organizationName, taxYear, xmlSlips);
  const safeOrg = org.organizationName.replace(/[^a-z0-9_-]+/gi, "_");

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="T4_${taxYear}_${safeOrg}.xml"`,
      "Cache-Control": "no-store",
    },
  });
}
