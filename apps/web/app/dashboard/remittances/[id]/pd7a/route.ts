import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import { requireCurrentOrg } from "../../../../../lib/dal";
import { createClient } from "../../../../../lib/supabase/server";
import { decryptFieldOrNull } from "../../../../../lib/crypto/field-encryption";

/**
 * PD7A-style remittance summary PDF.
 *
 * CRA's PD7A is the Statement of Account for Current Source Deductions — the
 * statement CRA sends you each month telling you what you owe. Sky Payroll
 * doesn't receive that statement, but this PDF gives you the same information
 * derived from your pay run data, formatted the same way, so you can hand it
 * to your bookkeeper or read the figures directly into your bank's CRA
 * payroll source-deductions payment form.
 *
 * The amount to remit is ALWAYS the "Total owed" figure — there's no
 * separate line on the bank form for the individual components. The breakdown
 * is shown here purely so you can reconcile against your T4 box totals at
 * year end.
 */

function fmt(n: number) {
  return `$${Number(n).toFixed(2)}`;
}

function periodLabel(startIso: string, endIso: string) {
  const start = new Date(`${startIso}T00:00:00Z`);
  const end   = new Date(`${endIso}T00:00:00Z`);
  const daysInMonth = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  const isFullMonth =
    start.getUTCDate() === 1 &&
    end.getUTCDate() === daysInMonth &&
    start.getUTCMonth() === end.getUTCMonth();

  const opts: Intl.DateTimeFormatOptions = { timeZone: "UTC" };
  if (isFullMonth) {
    return start.toLocaleDateString("en-CA", { ...opts, month: "long", year: "numeric" });
  }
  const s = start.toLocaleDateString("en-CA", { ...opts, month: "short", day: "numeric" });
  const e = end.toLocaleDateString("en-CA", { ...opts, month: "short", day: "numeric", year: "numeric" });
  return `${s} – ${e}`;
}

/** pdf-lib StandardFonts use WinAnsi; arrows/em dashes/emoji throw. */
function pdfSafe(input: string): string {
  return String(input)
    .replace(/\u2192/g, "->")
    .replace(/\u2190/g, "<-")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u00b7/g, " | ")
    .replace(/\u2022/g, "-")
    .replace(/\u00d7/g, "x")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2713/g, "OK")
    .replace(/[^\x20-\x7E\u00A0-\u00FF\n]/g, "");
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: rem } = await supabase
    .from("remittances")
    .select(
      "id, organization_id, period_start, period_end, amount_owed, due_date, status, remitted_at, employee_cpp, employee_cpp2, employer_cpp, employer_cpp2, employee_ei, employer_ei, income_tax",
    )
    .eq("id", id)
    .maybeSingle();

  if (!rem || rem.organization_id !== org.organizationId) {
    return NextResponse.json({ error: "Remittance not found." }, { status: 404 });
  }

  // Fetch CRA account number
  const { data: orgRow } = await supabase
    .from("organizations")
    .select("name, cra_payroll_account")
    .eq("id", org.organizationId)
    .maybeSingle();

  const employerName  = orgRow?.name ?? org.organizationName;
  const rawCraAccount = (orgRow as { cra_payroll_account?: string | null } | null)?.cra_payroll_account ?? null;
  const craAccount    = rawCraAccount
    ? (decryptFieldOrNull(rawCraAccount) ?? "Unavailable — check encryption key")
    : "Not set — add in Settings";
  const periodStr     = periodLabel(rem.period_start, rem.period_end);

  const empCpp   = Number(rem.employee_cpp  ?? 0);
  const empCpp2  = Number(rem.employee_cpp2 ?? 0);
  const erCpp    = Number(rem.employer_cpp  ?? 0);
  const erCpp2   = Number(rem.employer_cpp2 ?? 0);
  const empEi    = Number(rem.employee_ei   ?? 0);
  const erEi     = Number(rem.employer_ei   ?? 0);
  const tax      = Number(rem.income_tax    ?? 0);
  const total    = Number(rem.amount_owed   ?? 0);

  // ── PDF ────────────────────────────────────────────────────────────────────
  const pdf  = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const ink    = rgb(0.08, 0.08, 0.1);
  const soft   = rgb(0.4,  0.4,  0.45);
  const brand  = rgb(0.42, 0.28, 0.14);
  const lineC  = rgb(0.82, 0.78, 0.72);
  const boxBg  = rgb(0.97, 0.95, 0.92);
  const white  = rgb(1, 1, 1);
  const green  = rgb(0.08, 0.52, 0.24);

  const L = 56;
  const R = 556;
  const W = R - L;

  const draw = (text: string, x: number, y: number, f = font, size = 10, color = ink) =>
    page.drawText(pdfSafe(text), { x, y, size, font: f, color });

  const hline = (y: number, thick = 0.75, color = lineC) =>
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: thick, color });

  // ── Header ────────────────────────────────────────────────────────────────
  let y = 748;
  page.drawRectangle({ x: L - 8, y: y - 12, width: W + 16, height: 40, color: brand });
  draw("PD7A", L + 4, y + 10, bold, 20, white);
  draw("Remittance Summary", L + 68, y + 12, bold, 12, white);
  draw("Statement of Account for Current Source Deductions", L + 68, y - 1, font, 8.5, rgb(0.92, 0.88, 0.82));
  draw("Sky Payroll", R - font.widthOfTextAtSize("Sky Payroll", 9), y + 4, font, 9, rgb(0.92, 0.88, 0.82));
  y -= 34;

  // ── Employer + Period ─────────────────────────────────────────────────────
  const colMid = L + W / 2 + 6;

  draw("Employer / Payer", L, y, font, 7.5, soft);
  draw("CRA Payroll Account", colMid, y, font, 7.5, soft);
  y -= 13;
  draw(employerName, L, y, bold, 11);
  draw(craAccount, colMid, y, bold, 11, /^(Not|Unavailable)/.test(craAccount) ? rgb(0.7, 0.2, 0.2) : ink);
  y -= 22;

  draw("Remittance period", L, y, font, 7.5, soft);
  draw("Due date", colMid, y, font, 7.5, soft);
  y -= 13;
  draw(periodStr, L, y, bold, 11);
  draw(rem.due_date, colMid, y, bold, 11);
  y -= 22;
  hline(y);
  y -= 20;

  // ── Breakdown table ───────────────────────────────────────────────────────
  draw("Remittance breakdown", L, y, bold, 10, brand);
  y -= 18;

  const lineRow = (label: string, amount: number, isTotal = false, note = "") => {
    const f    = isTotal ? bold : font;
    const size = isTotal ? 12 : 10.5;
    const clr  = isTotal ? ink : ink;
    const bg   = isTotal ? rgb(0.937, 0.875, 0.776) : (y % 2 === 0 ? boxBg : white);

    page.drawRectangle({ x: L, y: y - 4, width: W, height: isTotal ? 28 : 22, color: bg });
    page.drawLine({ start: { x: L, y: y - 4 }, end: { x: R, y: y - 4 }, thickness: 0.5, color: lineC });

    draw(label, L + 8, y + (isTotal ? 6 : 3), f, size, clr);
    if (note) draw(note, L + 8, y - 8, font, 7, soft);

    const val = fmt(amount);
    draw(val, R - 8 - bold.widthOfTextAtSize(val, size), y + (isTotal ? 6 : 3), f, size, clr);
    y -= isTotal ? 36 : (note ? 32 : 26);
  };

  lineRow("Employee CPP contributions (T4 Box 16)",    empCpp,  false, "Withheld from employees");
  lineRow("Employee CPP2 contributions (T4 Box 16A)",  empCpp2, false, "Withheld from employees");
  lineRow("Employer CPP matching",                     erCpp,   false, "Your matching contribution — equals employee CPP");
  lineRow("Employer CPP2 matching",                    erCpp2,  false, "Your matching contribution — equals employee CPP2");
  lineRow("Employee EI premiums (T4 Box 18)",          empEi,   false, "Withheld from employees");
  lineRow("Employer EI premiums",                      erEi,    false, "Employee EI × 1.4 (or approved reduced factor)");
  lineRow("Income tax withheld (T4 Box 22)",           tax,     false, "Federal + provincial, combined");

  y -= 4;
  hline(y, 1.5, brand);
  y -= 6;
  lineRow("Total to remit", total, true);

  // ── Payment instructions ───────────────────────────────────────────────────
  hline(y + 6);
  y -= 12;

  draw("How to pay CRA", L, y, bold, 10, brand);
  y -= 16;

  const steps = [
    `At your bank: select "CRA — payroll source deductions" (or "CRA Payroll" / "CRA-PD"). Enter your CRA payroll account number (${craAccount}) and the total above.`,
    "Online: log in to CRA My Business Account → Accounts and Payments → Make a payment → Source deductions.",
    "After payment, return to Sky Payroll → Remittances and click \"Mark remitted\" on this period.",
  ];

  for (const step of steps) {
    // Simple word-wrap at ~90 chars
    const words = step.split(" ");
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(test, 8.5) > W - 20) { lines.push(cur); cur = w; }
      else cur = test;
    }
    if (cur) lines.push(cur);

    for (let i = 0; i < lines.length; i++) {
      draw(i === 0 ? `• ${lines[i]}` : `  ${lines[i]}`, L, y, font, 8.5, soft);
      y -= 12;
    }
    y -= 4;
  }

  // ── Status watermark ───────────────────────────────────────────────────────
  if (rem.status === "remitted") {
    const watermark = "REMITTED";
    const wSize = 48;
    const ww = bold.widthOfTextAtSize(watermark, wSize);
    page.drawText(watermark, {
      x: L + (W - ww) / 2,
      y: 300,
      size: wSize,
      font: bold,
      color: rgb(0.08, 0.52, 0.24),
      opacity: 0.12,
      rotate: degrees(-30),
    });
    draw(
      `Remitted${rem.remitted_at ? " on " + new Date(rem.remitted_at).toLocaleDateString("en-CA") : ""}`,
      L, y, font, 8, green,
    );
    y -= 14;
  }

  // ── Footer ─────────────────────────────────────────────────────────────────
  hline(80);
  draw(
    "This summary is generated by Sky Payroll from your approved pay run data. Verify figures against CRA My Business Account before remitting.",
    L, 68, font, 7, soft,
  );
  draw(
    `${employerName}  ·  ${periodStr}  ·  Generated ${new Date().toLocaleDateString("en-CA")}`,
    L, 56, font, 7, rgb(0.6, 0.6, 0.65),
  );

  const bytes = await pdf.save();
  const safePeriod = `${rem.period_start}_${rem.period_end}`;

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="PD7A_${safePeriod}.pdf"`,
    },
  });
}
