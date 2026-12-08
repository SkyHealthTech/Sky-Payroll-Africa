import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { requireCurrentOrg } from "../../../../../../lib/dal";
import { createClient } from "../../../../../../lib/supabase/server";
import { FieldEncryptionError, decryptField } from "../../../../../../lib/crypto/field-encryption";
import { canViewSensitiveFields } from "../../../../../../lib/sensitive-access";

/**
 * ROE (Record of Employment) PDF generator.
 *
 * Query params:
 *   reason  — one-letter Service Canada reason code (A, D, E, F, K, M, N, P, …)
 *   lastDay — YYYY-MM-DD last day for which paid (Block 4)
 *   freq    — payroll frequency code: W(eekly), B(i-weekly), S(emi-monthly), M(onthly)
 *   comments — optional Block 18 text
 *
 * This generates a clean PDF for employee record-keeping and employer files.
 * For official filing, import into Service Canada's ROE Web portal.
 *
 * Service Canada Block reference:
 *   Block 1  — Serial number (leave blank — assigned by ROE Web)
 *   Block 2  — SIN
 *   Block 3  — First day worked
 *   Block 4  — Last day for which paid
 *   Block 5A — Total insurable hours
 *   Block 6  — Total insurable earnings (last 27 periods or inception)
 *   Block 10 — Type of payroll period
 *   Block 11–17A — Insurable earnings by period (last 27)
 *   Block 16 — Reason for issuing ROE
 *   Block 18 — Comments
 */

const REASON_LABELS: Record<string, string> = {
  A: "Shortage of work / end of contract or season",
  B: "Strike or lockout",
  C: "Return to school",
  D: "Illness or injury",
  E: "Quit",
  F: "Maternity",
  G: "Retirement",
  H: "Work sharing",
  J: "Apprentice training",
  K: "Other",
  M: "Dismissal",
  N: "Leave of absence",
  P: "Parental",
  Z: "Compassionate care or family caregiver",
};

const FREQ_LABELS: Record<string, string> = {
  W: "Weekly",
  B: "Bi-weekly",
  S: "Semi-monthly",
  M: "Monthly",
};

function sinFormat(sin: string | null) {
  if (!sin || sin.length !== 9) return sin ?? "—";
  return `${sin.slice(0, 3)} ${sin.slice(3, 6)} ${sin.slice(6)}`;
}

function dateCA(d: string | null | undefined) {
  if (!d) return "—";
  const [y, m, day] = d.split("-");
  return `${y}-${m}-${day}`;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: employeeId } = await params;
  const url = new URL(req.url);
  const reasonCode = url.searchParams.get("reason") ?? "K";
  const lastDayPaid = url.searchParams.get("lastDay") ?? "";
  const freqCode = url.searchParams.get("freq") ?? "B";
  const comments = (url.searchParams.get("comments") ?? "").slice(0, 150);

  const org = await requireCurrentOrg();
  const supabase = await createClient();

  // Employee
  const { data: employee } = await supabase
    .from("employees")
    .select("id, organization_id, first_name, last_name, sin, start_date, address1, address2, province, user_id")
    .eq("id", employeeId)
    .maybeSingle();

  if (!employee || employee.organization_id !== org.organizationId) {
    return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  }

  // An ROE contains a full SIN. Owner/admin for any employee; an employee may
  // generate their own.
  const { data: { user } } = await supabase.auth.getUser();
  const allowed =
    canViewSensitiveFields(org.role) ||
    Boolean(employee.user_id && user?.id && employee.user_id === user.id);

  if (!allowed) {
    return NextResponse.json(
      { error: "Only an owner or admin can download this ROE." },
      { status: 403 },
    );
  }

  let sin: string | null;
  try {
    sin = decryptField(employee.sin);
  } catch (error) {
    console.error(
      "[roe-pdf] could not decrypt SIN:",
      error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
    );
    return NextResponse.json(
      { error: "The employee's SIN could not be decrypted. Ask an administrator to check PAYROLL_ENCRYPTION_KEY." },
      { status: 500 },
    );
  }

  // Org
  const { data: orgRow } = await supabase
    .from("organizations")
    .select("name")
    .eq("id", org.organizationId)
    .maybeSingle();

  const employerName = orgRow?.name ?? org.organizationName;

  // Pay runs — get last 27 approved/paid periods up to lastDayPaid
  const cutoff = lastDayPaid || new Date().toISOString().slice(0, 10);
  const { data: lines } = await supabase
    .from("pay_run_lines")
    .select(
      "gross, vacation_accrued, hours, pay_runs!inner ( period_start, period_end, status, organization_id )",
    )
    .eq("employee_id", employeeId)
    .eq("pay_runs.organization_id", org.organizationId)
    .in("pay_runs.status", ["approved", "paid"])
    .lte("pay_runs.period_end", cutoff)
    .order("pay_runs(period_end)", { ascending: false })
    .limit(27);

  // Aggregate totals and build period list (most recent first → reverse for display)
  let totalHours = 0;
  let totalInsurable = 0;

  const periods: { periodEnd: string; insurable: number }[] = [];

  for (const l of lines ?? []) {
    const pr = Array.isArray(l.pay_runs) ? l.pay_runs[0] : l.pay_runs;
    const insurable = Number(l.gross ?? 0) + Number(l.vacation_accrued ?? 0);
    totalHours += Number(l.hours ?? 0);
    totalInsurable += insurable;
    periods.push({ periodEnd: pr?.period_end ?? "—", insurable });
  }

  const periodsChronological = [...periods].reverse();

  // ── PDF ────────────────────────────────────────────────────────────────────
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const ink    = rgb(0.08, 0.08, 0.1);
  const soft   = rgb(0.4, 0.4, 0.45);
  const brand  = rgb(0.42, 0.28, 0.14);
  const lineC  = rgb(0.82, 0.78, 0.72);
  const boxBg  = rgb(0.97, 0.95, 0.92);
  const white  = rgb(1, 1, 1);

  const L = 48;
  const R = 564;
  const W = R - L;

  const draw = (text: string, x: number, y: number, f = font, size = 9, color = ink) =>
    page.drawText(text, { x, y, size, font: f, color });

  const hline = (y: number, color = lineC) =>
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.75, color });

  // Header
  let y = 748;
  page.drawRectangle({ x: L - 8, y: y - 10, width: W + 16, height: 36, color: brand });
  draw("ROE", L + 4, y + 8, bold, 18, white);
  draw("Record of Employment", L + 52, y + 10, bold, 11, white);
  draw("Service Canada — for record-keeping purposes", L + 52, y - 2, font, 8, rgb(0.95, 0.9, 0.85));
  draw("Sky Payroll", R - font.widthOfTextAtSize("Sky Payroll", 9), y + 2, font, 9, rgb(0.95, 0.9, 0.85));
  y -= 28;

  const employeeName = `${employee.first_name} ${employee.last_name}`;
  const colMid = L + W / 2 + 8;

  // Employer / Employee header
  draw("Employer (Block 8)", L, y, font, 7.5, soft);
  draw("Employee (Block 9)", colMid, y, font, 7.5, soft);
  y -= 12;
  draw(employerName, L, y, bold, 10);
  draw(employeeName, colMid, y, bold, 10);
  y -= 13;
  draw("", L, y, font, 8.5);
  draw(employee.address1 ?? "", colMid, y, font, 8.5, soft);
  y -= 11;
  draw(employee.address2 ?? "", colMid, y, font, 8.5, soft);
  y -= 18;
  hline(y);
  y -= 16;

  // Block row helper
  const blockRow = (blockNum: string, label: string, value: string, bx: number, by: number, bw: number, bh = 42) => {
    page.drawRectangle({ x: bx, y: by, width: bw, height: bh, color: boxBg, borderColor: lineC, borderWidth: 0.75 });
    draw(`Block ${blockNum}`, bx + 5, by + bh - 11, font, 6.5, brand);
    draw(label, bx + 5, by + bh - 20, font, 7, soft);
    draw(value, bx + 5, by + 8, bold, 10.5, ink);
  };

  const BH = 44;
  const GAP = 6;
  const BW2 = (W - GAP) / 2;
  const BW3 = (W - 2 * GAP) / 3;

  // Row: SIN + First day
  blockRow("2", "Social insurance number", sinFormat(sin), L, y - BH, BW2, BH);
  blockRow("3", "First day worked", dateCA(employee.start_date), L + BW2 + GAP, y - BH, BW2, BH);
  y -= BH + GAP;

  // Row: Last day paid + Pay frequency
  blockRow("4", "Last day for which paid", dateCA(lastDayPaid) || "—", L, y - BH, BW2, BH);
  blockRow("10", "Type of payroll period", FREQ_LABELS[freqCode] ?? freqCode, L + BW2 + GAP, y - BH, BW2, BH);
  y -= BH + GAP;

  // Row: Total insurable hours + Total insurable earnings
  blockRow("5A", "Total insurable hours", totalHours > 0 ? `${totalHours.toFixed(2)} hrs` : "—", L, y - BH, BW2, BH);
  blockRow("6", "Total insurable earnings (last 27 periods)", totalInsurable > 0 ? `$${totalInsurable.toFixed(2)}` : "—", L + BW2 + GAP, y - BH, BW2, BH);
  y -= BH + GAP;

  // Row: Reason code
  const reasonLabel = `${reasonCode} — ${REASON_LABELS[reasonCode] ?? "—"}`;
  blockRow("16", "Reason for issuing ROE", reasonLabel, L, y - BH, W, BH);
  y -= BH + GAP;

  // Block 18 — Comments
  blockRow("18", "Comments", comments || "—", L, y - BH, W, BH);
  y -= BH + GAP + 8;

  hline(y);
  y -= 18;

  // Earnings by period table (Block 11–17A)
  if (periodsChronological.length > 0) {
    draw("Insurable earnings by pay period (last 27 periods, chronological)", L, y, bold, 8.5, brand);
    y -= 14;

    const COL = 4;
    const cellW = (W - (COL - 1) * 2) / COL;
    const cellH = 22;

    for (let i = 0; i < periodsChronological.length; i++) {
      const col = i % COL;
      const row = Math.floor(i / COL);
      const cx = L + col * (cellW + 2);
      const cy = y - (row + 1) * cellH;

      page.drawRectangle({ x: cx, y: cy, width: cellW, height: cellH - 1, color: boxBg, borderColor: lineC, borderWidth: 0.5 });
      const p = periodsChronological[i];
      draw(p.periodEnd, cx + 4, cy + cellH - 10, font, 6.5, soft);
      draw(`$${p.insurable.toFixed(2)}`, cx + 4, cy + 4, font, 8.5, ink);
    }

    const rowCount = Math.ceil(periodsChronological.length / COL);
    y -= rowCount * cellH + 10;
  } else {
    draw("No approved pay runs found before the last day paid.", L, y, font, 8.5, soft);
    y -= 18;
  }

  hline(y);
  y -= 16;

  // Footer
  draw(
    "This ROE is generated by Sky Payroll for record-keeping. For official filing, submit via Service Canada ROE Web (canada.ca).",
    L, y, font, 7.5, soft,
  );
  y -= 12;
  draw(
    "File within 5 calendar days of the last day paid, or within 5 days of becoming aware of an interruption of earnings.",
    L, y, font, 7.5, soft,
  );
  y -= 13;
  draw(
    `${employerName}  ·  Employee: ${employeeName}  ·  Generated by Sky Payroll`,
    L, y, font, 7, rgb(0.6, 0.6, 0.65),
  );

  const bytes = await pdf.save();
  const safeName = `${employee.last_name}_${employee.first_name}`.replace(/[^a-z0-9_-]/gi, "-").toLowerCase();

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="ROE_${safeName}_${lastDayPaid}.pdf"`,
    },
  });
}
