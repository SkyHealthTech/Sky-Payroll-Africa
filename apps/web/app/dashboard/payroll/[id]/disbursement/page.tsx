import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCurrentOrg } from "../../../../../lib/dal";
import { createClient } from "../../../../../lib/supabase/server";
import { decryptFieldOrNull } from "../../../../../lib/crypto/field-encryption";
import { canViewSensitiveFields } from "../../../../../lib/sensitive-access";
import { LocalDate } from "./local-date";

function money(n: number) {
  return Number(n).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

// Determine if the pay run used the EFT method based on payment_status
function isEftMethod(paymentStatus: string | null | undefined): boolean {
  return paymentStatus === "eft_pending";
}

function isVerificationRequired(paymentStatus: string | null | undefined): boolean {
  return paymentStatus === "requires_verification";
}

const SKYWIRE_STATUS_PILL: Record<string, string> = {
  completed: "pill-active",
  processing: "pill-active",
  pending:    "pill-active",
  failed:     "pill-inactive",
};

const SKYWIRE_STATUS_LABEL: Record<string, string> = {
  completed:  "Sent via Sky Wire",
  processing: "Processing",
  pending:    "Queued",
  failed:     "Failed",
};

const EFT_STATUS_LABEL: Record<string, string> = {
  completed:  "EFT Settled",
  processing: "EFT Queued — Submit to Bank",
  pending:    "Pending",
  failed:     "Failed",
};

export default async function DisbursementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: payRunId } = await params;
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  // Pay run — include payment_status so we know which method was used
  const { data: payRun } = await supabase
    .from("pay_runs")
    .select("id, organization_id, period_start, period_end, status, payment_status")
    .eq("id", payRunId)
    .maybeSingle();

  if (!payRun || payRun.organization_id !== org.organizationId) {
    notFound();
  }

  const useEft = isEftMethod(payRun.payment_status);
  const needsVerification = isVerificationRequired(payRun.payment_status);

  const statusLabel = useEft ? EFT_STATUS_LABEL : SKYWIRE_STATUS_LABEL;

  // Disbursement batch
  const { data: batch } = await supabase
    .from("disbursement_batches")
    .select(
      "id, status, initiated_at, completed_at, skywire_batch_id, total_amount, employee_count, error_message",
    )
    .eq("pay_run_id", payRunId)
    .maybeSingle();

  // Per-employee disbursements
  type DisbRow = {
    id: string;
    employee_id: string;
    amount: number;
    status: string;
    skywire_payment_id: string | null;
    completed_at: string | null;
    error_message: string | null;
    employees: { first_name: string; last_name: string; eft_institution: string | null } | null;
  };

  const { data: disbursementsRaw } = batch
    ? await supabase
        .from("disbursements")
        .select(
          "id, employee_id, amount, status, skywire_payment_id, completed_at, error_message, employees ( first_name, last_name, eft_institution )",
        )
        .eq("batch_id", batch.id)
        .order("employee_id")
    : { data: [] };

  const disbursements = (disbursementsRaw ?? []) as unknown as DisbRow[];
  const canViewSensitive = canViewSensitiveFields(org.role);

  return (
    <div className="page">
      <p className="page-sub">
        <Link href={`/dashboard/payroll/${payRunId}`}>← Pay run</Link>
      </p>
      <h1>
        Disbursement · {payRun.period_start} – {payRun.period_end}
      </h1>
      <p className="page-sub">
        {useEft ? "CPA 005 EFT file" : "Direct deposit via Sky Wire"} · pay run{" "}
        <span className={`pill ${payRun.status === "paid" ? "pill-active" : "pill-inactive"}`}>
          {payRun.status}
        </span>
      </p>

      {/* ── Bank verification required (Stripe ACSS microdeposit) ── */}
      {needsVerification && (
        <div style={{
          padding: "16px 20px", marginBottom: 24,
          background: "color-mix(in srgb, #f59e0b 10%, transparent)",
          border: "2px solid color-mix(in srgb, #f59e0b 40%, transparent)",
          borderRadius: "var(--radius)",
        }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
            <span style={{ fontSize: "1.4rem", lineHeight: 1 }}>🏦</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#f59e0b", marginBottom: 4 }}>
                Bank Account Verification Required
              </div>
              <p style={{ margin: "0 0 10px", fontSize: "0.87rem", color: "var(--ink-soft)" }}>
                Employees have been queued for payment but <strong>your business bank account debit
                could not be processed yet</strong>. This is a one-time step — Stripe sent two small
                microdeposits (usually within 1–2 business days). Once they appear, go to{" "}
                <strong>Sky Wire → Settings → Bank Accounts</strong> to verify the amounts and
                activate your ACSS mandate.
              </p>
              <div style={{ fontSize: "0.82rem", color: "var(--ink-faint)" }}>
                Future payroll runs will collect funds automatically once verified.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── EFT: Action Required banner (only for EFT method) ── */}
      {useEft && batch && (batch.status === "processing" || batch.status === "pending") && (
        <div style={{
          padding: "16px 20px", marginBottom: 24,
          background: "color-mix(in srgb, #f59e0b 10%, transparent)",
          border: "2px solid color-mix(in srgb, #f59e0b 40%, transparent)",
          borderRadius: "var(--radius)",
        }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
            <span style={{ fontSize: "1.4rem", lineHeight: 1 }}>🏦</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#f59e0b", marginBottom: 4 }}>
                Action Required — Submit EFT File to Your Bank
              </div>
              <p style={{ margin: "0 0 10px", fontSize: "0.87rem", color: "var(--ink-soft)" }}>
                Your payroll records are ready but <strong>money has not moved yet</strong>.
                Download the CPA 005 EFT file below and upload it through your bank&apos;s corporate
                online banking portal (e.g. TD Business Banking, RBC Express, BMO Business Banking).
              </p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <a
                  href={`/dashboard/payroll/${payRunId}/eft`}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "8px 16px", borderRadius: "var(--radius)",
                    background: "#f59e0b", color: "#000",
                    fontWeight: 700, fontSize: "0.88rem", textDecoration: "none",
                  }}
                >
                  ↓ Download CPA 005 EFT File
                </a>
                <span style={{ fontSize: "0.8rem", color: "var(--ink-faint)", alignSelf: "center" }}>
                  Then upload to your bank portal · settlement typically T+1 to T+3
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Sky Wire: Success/Processing banner ── */}
      {!useEft && batch && (batch.status === "processing" || batch.status === "completed") && (
        <div style={{
          padding: "16px 20px", marginBottom: 24,
          background: "color-mix(in srgb, var(--ok, #22c55e) 8%, transparent)",
          border: "1px solid color-mix(in srgb, var(--ok, #22c55e) 30%, transparent)",
          borderRadius: "var(--radius)",
        }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
            <span style={{ fontSize: "1.4rem", lineHeight: 1 }}>⚡</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--ok, var(--success))", marginBottom: 4 }}>
                {batch.status === "completed"
                  ? "Payroll Sent — Employees Paid"
                  : "Payroll Submitted to Sky Wire"}
              </div>
              <p style={{ margin: "0", fontSize: "0.87rem", color: "var(--ink-soft)" }}>
                {batch.status === "completed"
                  ? "Funds have been transferred. Employees should see deposits within 1 business day."
                  : "Sky Wire is processing employee payments automatically. No file upload or bank portal required. Employees will receive funds on the next banking day."}
              </p>
              {needsVerification && (
                <p style={{ margin: "8px 0 0", fontSize: "0.82rem", color: "#f59e0b", fontWeight: 600 }}>
                  ⚠ Note: Your business bank account debit is pending verification — see the notice above.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {!batch ? (
        <div className="panel">
          <div className="panel-body">
            <p className="empty-state">
              No disbursement sent yet.{" "}
              <Link href={`/dashboard/payroll/${payRunId}`}>
                Go back and send payroll.
              </Link>
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Batch summary cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 24 }}>
            {[
              { label: "Status",       value: statusLabel[batch.status] ?? batch.status },
              { label: "Total sent",   value: money(Number(batch.total_amount ?? 0)) },
              { label: "Employees",    value: String(batch.employee_count ?? disbursements.length) },
              { label: "Method",       value: useEft ? "CPA 005 EFT" : "Sky Wire" },
            ].map((card) => (
              <div key={card.label} style={{
                padding: "14px 18px",
                background: "var(--paper-sunken)",
                border: "1px solid var(--line)",
                borderRadius: "var(--radius)",
              }}>
                <div style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--ink-faint)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>
                  {card.label}
                </div>
                <div style={{ fontSize: "1rem", fontWeight: 700, color: "var(--ink)" }}>
                  {card.value}
                </div>
              </div>
            ))}
          </div>

          {batch.error_message && (
            <div style={{
              padding: "12px 16px", marginBottom: 16,
              background: "color-mix(in srgb, var(--error, var(--critical)) 8%, transparent)",
              border: "1px solid color-mix(in srgb, var(--error, var(--critical)) 25%, transparent)",
              borderRadius: "var(--radius)", fontSize: "0.88rem",
              color: "var(--error, var(--critical))",
            }}>
              ⚠ {batch.error_message}
            </div>
          )}

          {/* Per-employee breakdown */}
          <div className="panel">
            <div className="panel-head">
              <h3>Per-employee payments</h3>
              <span style={{ fontSize: "0.8rem", color: "var(--ink-faint)" }}>
                Initiated <LocalDate iso={batch.initiated_at} />
              </span>
            </div>
            <div className="panel-body">
              {disbursements.length === 0 ? (
                <p className="empty-state">No payment details on file.</p>
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Institution</th>
                        <th className="num">Amount</th>
                        <th>Status</th>
                        <th>{useEft ? "EFT" : "Sky Wire"} payment ID</th>
                        <th>Completed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {disbursements.map((d) => (
                        <tr key={d.id}>
                          <td className="row-name">
                            {d.employees
                              ? `${d.employees.first_name} ${d.employees.last_name}`
                              : "—"}
                          </td>
                          <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.82rem" }}>
                            {d.employees?.eft_institution
                              ? (canViewSensitive
                                  ? (decryptFieldOrNull(d.employees.eft_institution) ?? "Unavailable")
                                  : "•••")
                              : "—"}
                          </td>
                          <td className="num">{money(Number(d.amount))}</td>
                          <td>
                            <span className={`pill ${SKYWIRE_STATUS_PILL[d.status] ?? "pill-active"}`}>
                              {statusLabel[d.status] ?? d.status}
                            </span>
                          </td>
                          <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.78rem", color: "var(--ink-soft)" }}>
                            {d.skywire_payment_id ?? "—"}
                          </td>
                          <td style={{ fontSize: "0.82rem", color: "var(--ink-soft)" }}>
                            <LocalDate iso={d.completed_at} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td className="row-name">Total</td>
                        <td></td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {money(disbursements.reduce((s, d) => s + Number(d.amount), 0))}
                        </td>
                        <td colSpan={3}></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
            <p className="panel-footnote">
              {useEft
                ? <>Status shows <strong>EFT Queued</strong> until the CPA 005 file is submitted to your bank and settles (typically T+1 to T+3 business days). Statuses update to <strong>EFT Settled</strong> once Sky Wire receives settlement confirmation.</>
                : <>Sky Wire handles employee payments automatically. Status shows <strong>Processing</strong> while funds are in transit and updates to <strong>Sent via Sky Wire</strong> once settlement is confirmed (typically next banking day).</>
              }
            </p>
          </div>

          {/* Batch metadata */}
          <div className="panel">
            <div className="panel-head"><h3>Batch details</h3></div>
            <div className="panel-body">
              <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "8px 24px", fontSize: "0.88rem" }}>
                {[
                  ["Sky Wire batch ID", batch.skywire_batch_id ?? "—"],
                  ["Method",            useEft ? "CPA 005 EFT (manual upload)" : "Sky Wire (automated)"],
                  ["Pay period",        `${payRun.period_start} – ${payRun.period_end}`],
                ].map(([k, v]) => (
                  <>
                    <dt key={`k-${k}`} style={{ color: "var(--ink-faint)", fontWeight: 600 }}>{k}</dt>
                    <dd key={`v-${k}`} style={{ margin: 0, fontFamily: k === "Sky Wire batch ID" ? "var(--font-mono)" : undefined }}>{v}</dd>
                  </>
                ))}
                <dt style={{ color: "var(--ink-faint)", fontWeight: 600 }}>Initiated</dt>
                <dd style={{ margin: 0 }}><LocalDate iso={batch.initiated_at} /></dd>
                <dt style={{ color: "var(--ink-faint)", fontWeight: 600 }}>Completed</dt>
                <dd style={{ margin: 0 }}><LocalDate iso={batch.completed_at} /></dd>
              </dl>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
