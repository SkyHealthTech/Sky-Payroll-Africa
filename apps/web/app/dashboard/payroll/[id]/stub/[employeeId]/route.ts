import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { requireCurrentOrg } from "../../../../../../lib/dal";
import { createClient } from "../../../../../../lib/supabase/server";

function money(n: number) {
  return `$${Number(n).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Server-generated pay stub PDF — Phase 2 of the roadmap. Built on demand
 * from pay_run_lines rather than pre-rendered and stored: a pay run's
 * numbers are immutable once approved (the DB trigger guarantees it), so
 * regenerating the PDF from the same row always produces the same stub.
 * That means there's no separate document store to keep in sync, at the
 * cost of a few milliseconds of PDF drawing per download — a fine trade
 * for v1. Persisting a copy to Storage for a stronger "exactly what was
 * issued" audit trail is a reasonable follow-up, not a blocker.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; employeeId: string }> },
) {
  const { id: payRunId, employeeId } = await params;
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: payRun } = await supabase
    .from("pay_runs")
    .select("id, organization_id, period_start, period_end, status, approved_at")
    .eq("id", payRunId)
    .maybeSingle();

  if (!payRun || payRun.organization_id !== org.organizationId) {
    return NextResponse.json({ error: "Pay run not found." }, { status: 404 });
  }
  if (payRun.status === "draft") {
    return NextResponse.json({ error: "This pay run hasn't been approved yet — there's no stub to issue." }, { status: 400 });
  }

  const { data: line } = await supabase
    .from("pay_run_lines")
    .select(
      "gross, hours, overtime_hours, overtime_gross, cpp_base, cpp2, ei, federal_tax, provincial_tax, total_deductions, net, employer_cpp, employer_cpp2, employer_ei, vacation_accrued, employees ( first_name, last_name, province, pay_type )",
    )
    .eq("pay_run_id", payRunId)
    .eq("employee_id", employeeId)
    .maybeSingle();

  // Pull any time-entry adjustment notes for this employee within the pay period
  const periodStart = payRun.period_start + "T00:00:00-08:00";
  const periodEnd   = payRun.period_end   + "T23:59:59-08:00";
  const { data: adjustedEntries } = await supabase
    .from("time_entries")
    .select("clocked_in_at, total_minutes, adjusted_minutes, adjustment_note")
    .eq("employee_id", employeeId)
    .not("adjusted_minutes", "is", null)
    .gte("clocked_in_at", periodStart)
    .lte("clocked_in_at", periodEnd);

  if (!line) {
    return NextResponse.json({ error: "No pay line for this employee on this pay run." }, { status: 404 });
  }

  const employee = Array.isArray(line.employees) ? line.employees[0] : line.employees;
  const employeeName = employee ? `${employee.first_name} ${employee.last_name}` : "Employee";

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]); // US Letter, points
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.17, 0.11, 0.06);
  const soft = rgb(0.43, 0.36, 0.28);
  const line1 = rgb(0.9, 0.85, 0.76);

  let y = 740;
  const left = 56;
  const right = 556;

  const draw = (text: string, x: number, yPos: number, f = font, size = 10, color = ink) => {
    page.drawText(text, { x, y: yPos, size, font: f, color });
  };

  draw("Sky Payroll", left, y, bold, 16);
  draw(org.organizationName, right - bold.widthOfTextAtSize(org.organizationName, 11), y + 2, bold, 11);
  y -= 20;
  draw("Statement of Earnings and Deductions", left, y, font, 10, soft);
  y -= 30;

  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 1, color: line1 });
  y -= 24;

  draw("Employee", left, y, bold, 10, soft);
  draw("Pay period", 320, y, bold, 10, soft);
  y -= 16;
  draw(employeeName, left, y, font, 12);
  draw(`${payRun.period_start}  to  ${payRun.period_end}`, 320, y, font, 12);
  y -= 16;
  if (employee?.province) draw(`Province of employment: ${employee.province}`, left, y, font, 9, soft);
  const statusLabel = payRun.status === "paid" ? "Paid" : "Approved";
  const statusDate = payRun.approved_at ? new Date(payRun.approved_at).toLocaleDateString("en-CA") : "";
  draw(`${statusLabel}${statusDate ? ` on ${statusDate}` : ""}`, 320, y, font, 9, soft);
  y -= 30;

  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 1, color: line1 });
  y -= 24;

  const row = (label: string, amount: string, opts: { bold?: boolean; negative?: boolean } = {}) => {
    const f = opts.bold ? bold : font;
    draw(label, left, y, f, 10.5);
    const text = opts.negative ? `(${amount})` : amount;
    draw(text, right - f.widthOfTextAtSize(text, 10.5), y, f, 10.5);
    y -= 18;
  };

  draw("Earnings", left, y, bold, 10, soft);
  y -= 16;
  const regularHours = Number(line.hours);
  const otHours = Number((line as Record<string, unknown>).overtime_hours ?? 0);
  const otGross = Number((line as Record<string, unknown>).overtime_gross ?? 0);
  const regularGross = Number(line.gross) - otGross;

  if (employee?.pay_type === "hourly") {
    row(`Regular pay (${regularHours.toFixed(2)} hrs)`, money(regularGross));
    if (otHours > 0) {
      row(`Overtime pay (${otHours.toFixed(2)} hrs @ 1.5×)`, money(otGross));
    }
    row("Gross pay", money(line.gross), { bold: true });
  } else {
    row("Gross pay (salary)", money(line.gross), { bold: true });
  }
  y -= 6;

  draw("Deductions", left, y, bold, 10, soft);
  y -= 16;
  const cppLabel = employee?.province === "QC" ? "QPP" : "CPP";
  row(cppLabel, money(line.cpp_base), { negative: true });
  if (Number(line.cpp2) > 0.005) row(`${cppLabel}2`, money(line.cpp2), { negative: true });
  row("EI", money(line.ei), { negative: true });
  row("Federal tax", money(line.federal_tax), { negative: true });
  row("Provincial tax", money(line.provincial_tax), { negative: true });
  y -= 6;
  page.drawLine({ start: { x: left, y: y + 12 }, end: { x: right, y: y + 12 }, thickness: 0.75, color: line1 });
  row("Total deductions", money(line.total_deductions), { bold: true, negative: true });
  y -= 6;

  page.drawRectangle({ x: left, y: y - 6, width: right - left, height: 26, color: rgb(0.937, 0.875, 0.776) });
  draw("Net pay", left + 8, y + 2, bold, 12.5);
  const netText = money(line.net);
  draw(netText, right - 8 - bold.widthOfTextAtSize(netText, 12.5), y + 2, bold, 12.5);
  y -= 44;

  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 1, color: line1 });
  y -= 24;

  draw("Employer contributions (not deducted from your pay)", left, y, bold, 9, soft);
  y -= 16;
  row(`Employer ${cppLabel}`, money(Number(line.employer_cpp) + Number(line.employer_cpp2)));
  row("Employer EI", money(line.employer_ei));
  row("Vacation pay accrued", money(line.vacation_accrued));

  // Time-entry adjustment notes (if any)
  if (adjustedEntries && adjustedEntries.length > 0) {
    y -= 18;
    page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.5, color: line1 });
    y -= 18;
    draw("Time entry adjustments", left, y, bold, 9, soft);
    y -= 14;
    for (const adj of adjustedEntries) {
      const date = new Date(adj.clocked_in_at).toLocaleDateString("en-CA");
      const orig = `${Math.floor((adj.total_minutes ?? 0) / 60)}h ${(adj.total_minutes ?? 0) % 60}m`;
      const adjd = `${Math.floor((adj.adjusted_minutes ?? 0) / 60)}h ${(adj.adjusted_minutes ?? 0) % 60}m`;
      draw(`${date}: ${orig} → ${adjd}. ${adj.adjustment_note ?? ""}`, left, y, font, 8, soft);
      y -= 13;
    }
  }

  y = 60;
  draw(
    "Generated by Sky Payroll. Figures are calculated from CRA payroll deduction rates and are final once a pay run is approved.",
    left,
    y,
    font,
    7.5,
    soft,
  );

  const bytes = await pdf.save();
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="paystub-${employeeName.replace(/\s+/g, "-").toLowerCase()}-${payRun.period_end}.pdf"`,
    },
  });
}
