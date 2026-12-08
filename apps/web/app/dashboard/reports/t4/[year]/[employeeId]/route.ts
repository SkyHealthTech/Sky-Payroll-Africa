import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { requireCurrentOrg } from "../../../../../../lib/dal";
import { createClient } from "../../../../../../lib/supabase/server";
import { FieldEncryptionError, decryptField } from "../../../../../../lib/crypto/field-encryption";
import { canViewSensitiveFields } from "../../../../../../lib/sensitive-access";

/**
 * T4 Statement of Remuneration Paid — PDF generator.
 *
 * Aggregates all approved/paid pay run lines for a given employee in a
 * given calendar year and renders a CRA-style T4 slip. This is a
 * employer copy for record-keeping and an employee copy for their records.
 *
 * For official CRA filing, import these figures into CRA My Account
 * (T4 Web Forms) or a EFILE-certified payroll application.
 *
 * CRA Box reference:
 *   Box 10  — Province of employment
 *   Box 12  — Social insurance number
 *   Box 14  — Employment income (gross + vacation)
 *   Box 16  — Employee's CPP contributions
 *   Box 16A — Employee's CPP2 contributions
 *   Box 18  — Employee's EI premiums
 *   Box 22  — Income tax deducted (federal + provincial)
 *   Box 24  — EI insurable earnings
 *   Box 26  — CPP/QPP pensionable earnings
 */

function fmt(n: number) {
  return n.toFixed(2);
}

function sinFormat(sin: string | null) {
  if (!sin || sin.length !== 9) return sin ?? "—";
  return `${sin.slice(0, 3)} ${sin.slice(3, 6)} ${sin.slice(6)}`;
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ year: string; employeeId: string }> },
) {
  const { year, employeeId } = await params;
  const taxYear = parseInt(year, 10);
  if (isNaN(taxYear) || taxYear < 2020 || taxYear > 2099) {
    return NextResponse.json({ error: "Invalid year." }, { status: 400 });
  }

  const org = await requireCurrentOrg();
  const supabase = await createClient();

  // Fetch employee details
  const { data: employee } = await supabase
    .from("employees")
    .select("id, organization_id, first_name, last_name, province, sin, start_date, address1, address2, user_id")
    .eq("id", employeeId)
    .maybeSingle();

  if (!employee || employee.organization_id !== org.organizationId) {
    return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  }

  // A T4 contains a full SIN. Only owner/admin may generate one for any
  // employee; an employee may generate their own.
  const { data: { user } } = await supabase.auth.getUser();
  const allowed =
    canViewSensitiveFields(org.role) ||
    Boolean(employee.user_id && user?.id && employee.user_id === user.id);

  if (!allowed) {
    return NextResponse.json(
      { error: "Only an owner or admin can download this T4." },
      { status: 403 },
    );
  }

  let sin: string | null;
  try {
    sin = decryptField(employee.sin);
  } catch (error) {
    console.error(
      "[t4-pdf] could not decrypt SIN:",
      error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
    );
    return NextResponse.json(
      { error: "The employee's SIN could not be decrypted. Ask an administrator to check PAYROLL_ENCRYPTION_KEY." },
      { status: 500 },
    );
  }

  // Fetch org info for employer name/address
  const { data: orgRow } = await supabase
    .from("organizations")
    .select("name")
    .eq("id", org.organizationId)
    .maybeSingle();

  // Aggregate pay run lines for this employee in this year
  const { data: lines } = await supabase
    .from("pay_run_lines")
    .select(
      "gross, vacation_accrued, cpp_base, cpp2, ei, federal_tax, provincial_tax, pay_runs!inner ( period_start, status, organization_id )",
    )
    .eq("employee_id", employeeId)
    .eq("pay_runs.organization_id", org.organizationId)
    .in("pay_runs.status", ["approved", "paid"])
    .gte("pay_runs.period_start", `${taxYear}-01-01`)
    .lte("pay_runs.period_start", `${taxYear}-12-31`);

  if (!lines || lines.length === 0) {
    return NextResponse.json(
      { error: `No approved pay runs found for ${employee.first_name} ${employee.last_name} in ${taxYear}.` },
      { status: 404 },
    );
  }

  // Aggregate
  let grossTotal = 0;
  let vacationTotal = 0;
  let cppTotal = 0;
  let cpp2Total = 0;
  let eiTotal = 0;
  let taxTotal = 0;

  for (const l of lines) {
    grossTotal    += Number(l.gross ?? 0);
    vacationTotal += Number(l.vacation_accrued ?? 0);
    cppTotal      += Number(l.cpp_base ?? 0);
    cpp2Total     += Number(l.cpp2 ?? 0);
    eiTotal       += Number(l.ei ?? 0);
    taxTotal      += Number(l.federal_tax ?? 0) + Number(l.provincial_tax ?? 0);
  }

  const employmentIncome = grossTotal + vacationTotal; // Box 14
  const eiInsurable      = employmentIncome;            // Box 24 (simplified)
  const pensionable      = employmentIncome;            // Box 26 (simplified)
  const isQC             = employee.province === "QC";

  const employeeName = `${employee.last_name}, ${employee.first_name}`;
  const employerName = orgRow?.name ?? org.organizationName;

  // ── PDF drawing ────────────────────────────────────────────────────────────
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const ink     = rgb(0.08, 0.08, 0.1);
  const soft    = rgb(0.4, 0.4, 0.45);
  const brand   = rgb(0.42, 0.28, 0.14);   // Sky Payroll brown
  const lineCol = rgb(0.82, 0.78, 0.72);
  const boxBg   = rgb(0.97, 0.95, 0.92);

  const L = 48;   // left margin
  const R = 564;  // right margin
  const W = R - L;

  const draw = (text: string, x: number, y: number, f = font, size = 9, color = ink) =>
    page.drawText(text, { x, y, size, font: f, color });

  const hline = (y: number, color = lineCol, thickness = 0.75) =>
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness, color });

  // ── Header ────────────────────────────────────────────────────────────────
  let y = 748;

  page.drawRectangle({ x: L - 8, y: y - 10, width: W + 16, height: 36, color: brand });
  draw("T4", L + 4, y + 8, bold, 18, rgb(1, 1, 1));
  draw("Statement of Remuneration Paid", L + 44, y + 10, bold, 11, rgb(1, 1, 1));
  draw(`Tax year: ${taxYear}`, L + 44, y - 2, font, 9, rgb(0.95, 0.9, 0.85));
  draw(`Generated by Sky Payroll`, R - font.widthOfTextAtSize(`Generated by Sky Payroll`, 8), y + 2, font, 8, rgb(0.95, 0.9, 0.85));
  y -= 28;

  // ── Employer / Employee info ───────────────────────────────────────────────
  const colMid = L + W / 2 + 8;

  draw("Employer name (payer)", L, y, font, 7.5, soft);
  draw("Employee name", colMid, y, font, 7.5, soft);
  y -= 12;
  draw(employerName, L, y, bold, 10);
  draw(employeeName, colMid, y, bold, 10);
  y -= 14;
  draw(org.organizationName !== employerName ? org.organizationName : "", L, y, font, 8.5, soft);
  draw(employee.address1 ?? "", colMid, y, font, 8.5, soft);
  y -= 12;
  draw("", L, y, font, 8.5);
  draw(employee.address2 ?? "", colMid, y, font, 8.5, soft);
  y -= 20;
  hline(y);
  y -= 16;

  // Province + SIN
  draw("Box 10 — Province of employment", L, y, font, 7.5, soft);
  draw("Box 12 — Social insurance number", colMid, y, font, 7.5, soft);
  y -= 12;
  draw(employee.province ?? "—", L, y, bold, 11);
  draw(sinFormat(sin), colMid, y, bold, 11);
  y -= 24;
  hline(y);
  y -= 22;

  // ── Box grid ─────────────────────────────────────────────────────────────
  // Helper: draws one labelled T4 box
  const box = (
    num: string,
    label: string,
    value: string,
    bx: number,
    by: number,
    bw = 240,
    bh = 50,
  ) => {
    page.drawRectangle({ x: bx, y: by, width: bw, height: bh, color: boxBg, borderColor: lineCol, borderWidth: 0.75 });
    draw(`Box ${num}`, bx + 6, by + bh - 12, font, 7, brand);
    draw(label, bx + 6, by + bh - 22, font, 7.5, soft);
    draw(value, bx + bw - 6 - bold.widthOfTextAtSize(value, 12.5), by + 10, bold, 12.5, ink);
  };

  const BW = (W - 8) / 2;  // box width — two columns
  const BH = 52;
  const GAP = 8;

  // Row 1 — Box 14 full width (most important box)
  page.drawRectangle({ x: L, y: y - BH, width: W, height: BH, color: boxBg, borderColor: lineCol, borderWidth: 0.75 });
  draw("Box 14", L + 6, y - 12, font, 7, brand);
  draw("Employment income (gross earnings + vacation pay)", L + 6, y - 22, font, 7.5, soft);
  const b14val = `$${fmt(employmentIncome)}`;
  draw(b14val, R - 6 - bold.widthOfTextAtSize(b14val, 14), y - BH + 12, bold, 14, ink);
  y -= BH + GAP;

  // Row 2 — Box 16 + Box 18
  box(isQC ? "17" : "16", isQC ? "Employee's QPP contributions" : "Employee's CPP contributions", `$${fmt(cppTotal)}`, L, y - BH, BW, BH);
  box("18", "Employee's EI premiums", `$${fmt(eiTotal)}`, L + BW + GAP, y - BH, BW, BH);
  y -= BH + GAP;

  // Row 3 — Box 16A + Box 22
  box("16A", isQC ? "Employee's QPP2 contributions" : "Employee's CPP2 contributions", cpp2Total > 0.004 ? `$${fmt(cpp2Total)}` : "—", L, y - BH, BW, BH);
  box("22", "Income tax deducted (federal + provincial)", `$${fmt(taxTotal)}`, L + BW + GAP, y - BH, BW, BH);
  y -= BH + GAP;

  // Row 4 — Box 24 + Box 26
  box("24", "EI insurable earnings", `$${fmt(eiInsurable)}`, L, y - BH, BW, BH);
  box("26", isQC ? "QPP pensionable earnings" : "CPP pensionable earnings", `$${fmt(pensionable)}`, L + BW + GAP, y - BH, BW, BH);
  y -= BH + GAP + 12;

  hline(y);
  y -= 18;

  // ── Summary section ───────────────────────────────────────────────────────
  draw(`Pay runs included: ${lines.length}`, L, y, font, 8, soft);
  y -= 14;
  draw(`Period: ${taxYear}-01-01 to ${taxYear}-12-31  ·  Approved and paid runs only`, L, y, font, 8, soft);
  y -= 24;

  // Employer contribution memo (not on T4 but useful for records)
  draw("Employer obligations (not on T4 — for your records)", L, y, bold, 8, brand);
  y -= 14;
  draw(`Employer ${isQC ? "QPP" : "CPP"} match: $${fmt(cppTotal)}   Employer CPP2 match: $${fmt(cpp2Total)}   Employer EI factor (×1.4): $${fmt(eiTotal * 1.4)}`, L, y, font, 8, soft);
  y -= 24;

  hline(y);
  y -= 18;

  // Footer
  draw(
    "This slip is generated from Sky Payroll records. For CRA filing, use these figures in T4 Web Forms or your EFILE-certified software.",
    L, y, font, 7.5, soft,
  );
  y -= 12;
  draw(
    "T4 slips are due to employees by Feb 28 of the following year. File the T4 Summary with CRA by the same date.",
    L, y, font, 7.5, soft,
  );
  y -= 14;
  draw(
    `Employee copy — ${employeeName}  ·  ${taxYear} T4  ·  Prepared by ${employerName}`,
    L, y, font, 7, rgb(0.6, 0.6, 0.65),
  );

  const bytes = await pdf.save();
  const safeName = `${employee.last_name}_${employee.first_name}`.replace(/[^a-z0-9_-]/gi, "-").toLowerCase();

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="T4_${taxYear}_${safeName}.pdf"`,
    },
  });
}
