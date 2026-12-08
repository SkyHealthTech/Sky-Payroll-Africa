import { NextResponse } from "next/server";
import { requireCurrentOrg } from "../../../../../lib/dal";
import { createClient } from "../../../../../lib/supabase/server";
import { buildCPAEftFile, eftFilename, type EftEmployeePayment, type EftOrgInfo } from "../../../../../lib/eft";
import { FieldEncryptionError } from "../../../../../lib/crypto/field-encryption";
import { decryptBankColumnsStrict, type BankValues } from "../../../../../lib/sensitive-fields";

/**
 * CPA Standard 005 EFT file download — GET /dashboard/payroll/[id]/eft
 *
 * Returns a plain-text .txt file formatted to the CPA 005 specification.
 * Upload this file to your bank's business portal (TD Payroll, RBC PayEdge,
 * BMO Business Banking, Scotiabank, etc.) to pay employees by direct deposit.
 *
 * EFT generation logic lives in lib/eft.ts and is shared with the billing
 * webhook (which auto-generates + emails the file when ACSS confirms).
 */

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const partial = new URL(req.url).searchParams.get("partial") === "1";
  const org = await requireCurrentOrg();

  // Only owners and admins can download EFT files
  if (org.role !== "owner" && org.role !== "admin") {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const supabase = await createClient();

  // Fetch the pay run — must belong to this org
  const { data: payRun } = await supabase
    .from("pay_runs")
    .select("id, organization_id, period_start, period_end, status")
    .eq("id", id)
    .maybeSingle();

  if (!payRun || payRun.organization_id !== org.organizationId) {
    return new NextResponse("Not found", { status: 404 });
  }

  if (payRun.status === "draft") {
    return new NextResponse(
      "This pay run is still a draft. Approve it first before downloading the EFT file.",
      { status: 400 },
    );
  }
  if (payRun.status === "void") {
    return new NextResponse("Cannot generate an EFT file for a voided pay run.", { status: 400 });
  }

  // Fetch org EFT settings
  const { data: orgRow } = await supabase
    .from("organizations")
    .select("name, eft_institution, eft_transit, eft_account, eft_short_name")
    .eq("id", org.organizationId)
    .maybeSingle();

  const missingOrgFields: string[] = [];
  if (!orgRow?.eft_institution) missingOrgFields.push("institution number");
  if (!orgRow?.eft_transit) missingOrgFields.push("transit number");
  if (!orgRow?.eft_account) missingOrgFields.push("account number");
  if (missingOrgFields.length > 0) {
    return new NextResponse(
      `Your business EFT banking info is incomplete — missing: ${missingOrgFields.join(", ")}. ` +
      "Add it under Settings → Direct deposit.",
      { status: 400 },
    );
  }

  // Decrypt the originator account only for this authorised (owner/admin) EFT
  // download. A decryption failure aborts rather than writing a corrupt file.
  let orgBank: BankValues;
  try {
    orgBank = decryptBankColumnsStrict({
      eft_institution: orgRow!.eft_institution,
      eft_transit: orgRow!.eft_transit,
      eft_account: orgRow!.eft_account,
    });
  } catch (error) {
    console.error(
      "[eft] could not decrypt organization banking details:",
      error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
    );
    return new NextResponse(
      "Your saved banking details could not be decrypted. Ask an administrator to check PAYROLL_ENCRYPTION_KEY, then re-enter the details in Settings → Direct deposit.",
      { status: 500 },
    );
  }
  if (!orgBank.institution || !/^\d{3}$/.test(orgBank.institution)) {
    return new NextResponse(
      "Your business institution number is invalid — it must be 3 digits. Update it in Settings → Direct deposit.",
      { status: 400 },
    );
  }
  if (!orgBank.transit || !/^\d{5}$/.test(orgBank.transit)) {
    return new NextResponse(
      "Your business transit number is invalid — it must be 5 digits. Update it in Settings → Direct deposit.",
      { status: 400 },
    );
  }
  if (!orgBank.account || !/^\d{1,12}$/.test(orgBank.account)) {
    return new NextResponse(
      "Your business account number is invalid — it must be 1–12 digits. Update it in Settings → Direct deposit.",
      { status: 400 },
    );
  }

  // Fetch pay run lines with employee bank info
  const { data: lines } = await supabase
    .from("pay_run_lines")
    .select(`
      employee_id, net,
      employees ( first_name, last_name, eft_institution, eft_transit, eft_account )
    `)
    .eq("pay_run_id", payRun.id);

  if (!lines || lines.length === 0) {
    return new NextResponse("No pay lines found for this run.", { status: 400 });
  }

  // Decrypt each employee's bank info. Ciphertext presence is checked first
  // (friendly "missing info" message); decryption/integrity failures abort the
  // whole file so nobody is paid from a corrupt record.
  const missingBank: string[] = [];
  const invalidBank: string[] = [];
  const undecryptableBank: string[] = [];
  const bankByEmployee = new Map<string, BankValues>();

  for (const line of lines) {
    const emp = Array.isArray(line.employees) ? line.employees[0] : line.employees;
    const name = emp ? `${emp.first_name} ${emp.last_name}` : line.employee_id;
    if (!emp?.eft_institution || !emp?.eft_transit || !emp?.eft_account) {
      missingBank.push(name);
      continue;
    }
    let bank: BankValues;
    try {
      bank = decryptBankColumnsStrict({
        eft_institution: emp.eft_institution,
        eft_transit: emp.eft_transit,
        eft_account: emp.eft_account,
      });
    } catch (error) {
      console.error(
        "[eft] could not decrypt employee banking details:",
        error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
      );
      undecryptableBank.push(name);
      continue;
    }
    if (
      !bank.institution || !/^\d{3}$/.test(bank.institution) ||
      !bank.transit || !/^\d{5}$/.test(bank.transit) ||
      !bank.account || !/^\d{1,12}$/.test(bank.account)
    ) {
      invalidBank.push(name);
      continue;
    }
    bankByEmployee.set(line.employee_id, bank);
  }

  if (missingBank.length > 0 && !partial) {
    return new NextResponse(
      `Missing direct deposit banking info for: ${missingBank.join(", ")}. ` +
      "Edit each employee under Employees to add their institution, transit, and account numbers, " +
      "or download the banked-employees-only file from the pay run page.",
      { status: 400 },
    );
  }
  if (invalidBank.length > 0) {
    return new NextResponse(
      `Invalid direct deposit banking info for: ${invalidBank.join(", ")}. ` +
      "Institution must be 3 digits, transit 5 digits, and account 1–12 digits.",
      { status: 400 },
    );
  }
  if (undecryptableBank.length > 0) {
    return new NextResponse(
      `Banking details could not be decrypted for: ${undecryptableBank.join(", ")}. ` +
      "Ask an administrator to check PAYROLL_ENCRYPTION_KEY, then re-enter the affected employees' direct deposit info.",
      { status: 500 },
    );
  }

  // Build payment list. A partial file is an explicit opt-in and excludes
  // employees with missing bank details; the pay run page lists who is excluded.
  const payableLines = partial
    ? lines.filter((line) => bankByEmployee.has(line.employee_id))
    : lines;
  if (payableLines.length === 0) {
    return new NextResponse("No employees with valid bank details to include.", { status: 400 });
  }
  const payments: EftEmployeePayment[] = payableLines.map((line, idx) => {
    const emp = Array.isArray(line.employees) ? line.employees[0] : line.employees;
    const bank = bankByEmployee.get(line.employee_id);
    if (!bank?.institution || !bank.transit || !bank.account) {
      throw new Error(`Missing decrypted banking details for ${line.employee_id}`);
    }
    const amountCents = Math.round(Number(line.net) * 100);
    return {
      institution: bank.institution,
      transit: bank.transit,
      account: bank.account,
      amountCents,
      employeeName: `${emp!.first_name} ${emp!.last_name}`,
      referenceNumber: `PAY${payRun.period_end.replace(/-/g, "")}${String(idx + 1).padStart(3, "0")}`,
    };
  });

  const orgInfo: EftOrgInfo = {
    institution: orgBank.institution,
    transit:     orgBank.transit,
    account:     orgBank.account,
    shortName:   orgRow!.eft_short_name ?? org.organizationName.slice(0, 15),
    longName:    org.organizationName,
  };

  // Payment date = period end date (employees receive funds on that day)
  const paymentDate = new Date(`${payRun.period_end}T12:00:00Z`);

  try {
    const fileContent = buildCPAEftFile(orgInfo, payments, paymentDate);
    const filename = partial
      ? eftFilename(payRun.period_end).replace(/\.txt$/, "_banked-only.txt")
      : eftFilename(payRun.period_end);

    return new NextResponse(fileContent, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=us-ascii",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("EFT generation error:", err);
    return new NextResponse(
      `EFT file generation failed: ${err instanceof Error ? err.message : String(err)}`,
      { status: 500 },
    );
  }
}
