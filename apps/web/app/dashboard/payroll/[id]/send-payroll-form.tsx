"use client";

import { useState, useTransition, useMemo } from "react";
import { sendPayroll } from "../../../../lib/actions/disbursements";

// ── helpers ──────────────────────────────────────────────────────────────────

function addBusinessDays(date: Date, days: number): Date {
  const d = new Date(date);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return d;
}

function toInputDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function fmtReadable(iso: string) {
  return new Date(iso + "T12:00:00").toLocaleDateString("en-CA", {
    weekday: "long", month: "short", day: "numeric",
  });
}

function businessDaysBetween(from: Date, to: Date): number {
  let count = 0;
  const cur = new Date(from);
  cur.setDate(cur.getDate() + 1);
  while (cur <= to) {
    if (cur.getDay() !== 0 && cur.getDay() !== 6) count++;
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

const SKY_WIRE_FEE = 8.50;

type Method = "skywire" | "eft";

// ── component ─────────────────────────────────────────────────────────────────

export function SendPayrollForm({
  payRunId,
  periodEnd,
  savedPaymentDate,
  orgBankMissing,
  grossTotal,
  employeeCount,
}: {
  payRunId: string;
  periodEnd: string;
  savedPaymentDate?: string | null;
  orgBankMissing?: boolean;
  /** Gross payroll total to display the fee correctly */
  grossTotal?: number;
  /** Number of employees being paid */
  employeeCount?: number;
}) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const minSkyWire = toInputDate(today);
  const minEft     = toInputDate(addBusinessDays(today, 2));

  const [method, setMethod]     = useState<Method>("skywire");
  const [paymentDate, setDate]  = useState<string>(savedPaymentDate ?? minSkyWire);
  const [isPending, startTrans] = useTransition();
  const [result, setResult]     = useState<{
    error?: string; warning?: string; batchId?: string;
    scheduled?: boolean; paymentDate?: string;
    eftReady?: boolean; platformFee?: number;
    requiresVerification?: boolean;
    collecting?: boolean;
  } | null>(null);

  function handleMethodChange(m: Method) {
    setMethod(m);
    const newMin = m === "skywire" ? minSkyWire : minEft;
    if (paymentDate < newMin) setDate(newMin);
  }

  const daysUntil = useMemo(() => {
    const pay = new Date(paymentDate + "T12:00:00");
    return businessDaysBetween(today, pay);
  }, [paymentDate]);

  const tooClose  = method === "eft" && daysUntil < 2;
  const isFuture  = paymentDate > toInputDate(today);

  function handleSend() {
    startTrans(async () => {
      const res = await sendPayroll(payRunId, { paymentDate, method });
      setResult(res);
    });
  }

  // ── post-send states ──────────────────────────────────────────────────────

  if (result?.scheduled) {
    return (
      <div className="panel-body" style={{ padding: "14px 18px", background: "color-mix(in srgb, var(--brand) 8%, transparent)", border: "1px solid color-mix(in srgb, var(--brand) 25%, transparent)", borderRadius: "var(--radius)" }}>
        <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>
          🗓 Payroll scheduled for {result.paymentDate}
        </div>
        <div style={{ fontSize: "0.82rem", color: "var(--ink-soft)", marginTop: 4, lineHeight: 1.5 }}>
          {result.warning}
        </div>
        <a href={`/dashboard/payroll/${payRunId}/disbursement`} style={{ fontSize: "0.82rem", display: "block", marginTop: 6 }}>
          View payment status →
        </a>
      </div>
    );
  }

  if (result?.batchId && !result.warning) {
    // When bank verification is still needed, show a pending state instead of "sent"
    if (result.requiresVerification) {
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ padding: "14px 18px", background: "color-mix(in srgb, #f59e0b 8%, transparent)", border: "2px solid color-mix(in srgb, #f59e0b 40%, transparent)", borderRadius: "var(--radius)", display: "flex", alignItems: "flex-start", gap: 12 }}>
            <span style={{ fontSize: "1.1rem" }}>⏳</span>
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>
                Payroll queued — bank verification needed
              </div>
              <div style={{ fontSize: "0.83rem", color: "var(--ink-soft)", marginTop: 4, lineHeight: 1.55 }}>
                Stripe sent two small microdeposits to your business bank account (arrives within 1–2 business days).{" "}
                Once you see them, go to{" "}
                <a href="/dashboard/settings?tab=eft" style={{ color: "var(--brand)" }}>Settings → EFT / banking</a>{" "}
                and enter the amounts to activate employer debits. Employees will <strong>not be paid</strong> until verification is complete.
              </div>
              <a href={`/dashboard/payroll/${payRunId}/disbursement`} style={{ fontSize: "0.82rem", display: "block", marginTop: 6 }}>
                View disbursement status →
              </a>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ padding: "14px 18px", background: "color-mix(in srgb, var(--ok) 10%, transparent)", border: "1px solid color-mix(in srgb, var(--ok) 30%, transparent)", borderRadius: "var(--radius)", display: "flex", alignItems: "flex-start", gap: 12 }}>
          <span style={{ fontSize: "1.1rem" }}>✅</span>
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>
              {method === "skywire" ? "Payroll sent via Sky Wire" : "EFT file ready — upload to your bank"}
            </div>
            <div style={{ fontSize: "0.82rem", color: "var(--ink-soft)", marginTop: 2 }}>
              <a href={`/dashboard/payroll/${payRunId}/disbursement`}>View disbursement status →</a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (result?.batchId && result.warning) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ padding: "14px 18px", background: "color-mix(in srgb, var(--brand) 8%, transparent)", border: "1px solid color-mix(in srgb, var(--brand) 25%, transparent)", borderRadius: "var(--radius)" }}>
          <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>Partial send — payroll queued</div>
          <div style={{ fontSize: "0.83rem", color: "var(--ink-soft)", marginTop: 4 }}>{result.warning}</div>
          <a href={`/dashboard/payroll/${payRunId}/disbursement`} style={{ fontSize: "0.83rem", display: "block", marginTop: 6 }}>
            View disbursement status →
          </a>
        </div>
        {result.requiresVerification && (
          <div style={{ padding: "12px 16px", background: "color-mix(in srgb, #f59e0b 8%, transparent)", border: "2px solid color-mix(in srgb, #f59e0b 40%, transparent)", borderRadius: "var(--radius)", fontSize: "0.83rem", lineHeight: 1.55 }}>
            <strong>⏳ Bank verification required before employees are paid.</strong> Stripe sent microdeposits to your business bank account. Once they arrive (1–2 business days), go to{" "}
            <a href="/dashboard/settings?tab=eft" style={{ color: "var(--brand)" }}>Settings → EFT / banking</a>{" "}
            to verify and activate employer debits. Employees will <strong>not receive payment</strong> until this step is done.
          </div>
        )}
      </div>
    );
  }

  if (result?.collecting) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ padding: "14px 18px", background: "color-mix(in srgb, var(--ok) 8%, transparent)", border: "2px solid color-mix(in srgb, var(--ok) 30%, transparent)", borderRadius: "var(--radius)", display: "flex", alignItems: "flex-start", gap: 12 }}>
          <span style={{ fontSize: "1.1rem" }}>⚡</span>
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>
              Payroll in progress — employees will be paid automatically
            </div>
            <div style={{ fontSize: "0.83rem", color: "var(--ink-soft)", marginTop: 4, lineHeight: 1.55 }}>
              Stripe is collecting funds from your business bank account via ACSS debit.
              Once confirmed, <strong>Sky Wire will automatically submit direct deposits</strong> to your employees&apos; bank accounts.
              No EFT file upload, no bank portal, no manual steps.
              Employees will receive their funds in <strong>1–2 business days</strong>.
            </div>
            <a href={`/dashboard/payroll/${payRunId}/disbursement`} style={{ fontSize: "0.82rem", display: "block", marginTop: 6 }}>
              View payment status →
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (result?.eftReady) {
    return (
      <div style={{ padding: "14px 18px", background: "color-mix(in srgb, var(--ok) 10%, transparent)", border: "1px solid color-mix(in srgb, var(--ok) 30%, transparent)", borderRadius: "var(--radius)", display: "flex", alignItems: "flex-start", gap: 12 }}>
        <span style={{ fontSize: "1.1rem" }}>🏦</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>Pay run ready — download your EFT file</div>
          <div style={{ fontSize: "0.82rem", color: "var(--ink-soft)", marginTop: 2, lineHeight: 1.5 }}>
            Upload the CPA 005 file to your bank&apos;s EFT portal. Employees will be paid in 2–3 business days.
          </div>
          <div style={{ marginTop: 10, display: "flex", gap: 8 }}>
            <a
              href={`/dashboard/payroll/${payRunId}/eft`}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "var(--brand)", color: "var(--paper)", borderRadius: "var(--radius)", padding: "7px 14px", fontSize: "0.83rem", fontWeight: 600, textDecoration: "none" }}
            >
              ⬇ Download EFT file
            </a>
            <a
              href={`/dashboard/payroll/${payRunId}/disbursement`}
              style={{ fontSize: "0.82rem", alignSelf: "center", color: "var(--ink-faint)" }}
            >
              View status →
            </a>
          </div>
        </div>
      </div>
    );
  }

  // ── main form ─────────────────────────────────────────────────────────────

  const cardBase: React.CSSProperties = {
    padding: "14px 16px",
    borderRadius: "var(--radius)",
    border: "2px solid",
    cursor: "pointer",
    transition: "border-color 0.15s",
    textAlign: "left",
    width: "100%",
    background: "var(--paper-sunken)",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>

      {/* Employer bank warning */}
      {orgBankMissing && (
        <div style={{ padding: "12px 16px", background: "color-mix(in srgb, #f59e0b 8%, transparent)", border: "1px solid color-mix(in srgb, #f59e0b 30%, transparent)", borderRadius: "var(--radius)", fontSize: "0.83rem", lineHeight: 1.55 }}>
          <strong>⚠ Employer bank details not set.</strong> Sky Wire can still pay employees,
          but the automatic pull from your business account will be skipped. Add your banking
          details in{" "}
          <a href="/dashboard/settings?tab=eft" style={{ color: "var(--brand)" }}>
            Settings → EFT / banking
          </a>.
        </div>
      )}

      {/* Method selection */}
      <div>
        <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--ink-faint)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10 }}>
          Disbursement method
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>

          {/* Sky Wire */}
          <button
            type="button"
            onClick={() => handleMethodChange("skywire")}
            style={{
              ...cardBase,
              borderColor: method === "skywire" ? "var(--brand)" : "var(--line)",
              background: method === "skywire" ? "color-mix(in srgb, var(--brand) 6%, var(--paper-sunken))" : "var(--paper-sunken)",
            }}
          >
            <div style={{ fontSize: "1.2rem", marginBottom: 6 }}>⚡</div>
            <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--ink)", marginBottom: 2 }}>
              Sky Wire
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--ink-soft)", lineHeight: 1.5, marginBottom: 8 }}>
              Fully automated direct deposit via Sky Wire + Rotessa EFT network.
              Employees receive funds in <strong>1–2 business days</strong>.
              No file uploads. No bank portal. No manual steps.
            </div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 10px", borderRadius: 999, background: "color-mix(in srgb, #f59e0b 15%, transparent)", border: "1px solid color-mix(in srgb, #f59e0b 35%, transparent)", fontSize: "0.76rem", fontWeight: 700, color: "var(--gold-strong)" }}>
              $8.50 platform fee per run
            </div>
            {method === "skywire" && (
              <div style={{ marginTop: 8, fontSize: "0.75rem", color: "var(--ok)", fontWeight: 600 }}>
                ✓ Selected
              </div>
            )}
          </button>

          {/* CPA 005 EFT */}
          <button
            type="button"
            onClick={() => handleMethodChange("eft")}
            style={{
              ...cardBase,
              borderColor: method === "eft" ? "var(--brand)" : "var(--line)",
              background: method === "eft" ? "color-mix(in srgb, var(--brand) 6%, var(--paper-sunken))" : "var(--paper-sunken)",
            }}
          >
            <div style={{ fontSize: "1.2rem", marginBottom: 6 }}>🏦</div>
            <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--ink)", marginBottom: 2 }}>
              CPA 005 EFT file
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--ink-soft)", lineHeight: 1.5, marginBottom: 8 }}>
              Download a standard EFT file and upload to your bank portal. Employees receive
              funds in <strong>2–3 business days</strong>. Must initiate{" "}
              <strong>at least 2 business days before</strong> pay date.
            </div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 10px", borderRadius: 999, background: "color-mix(in srgb, #22c55e 12%, transparent)", border: "1px solid color-mix(in srgb, #22c55e 30%, transparent)", fontSize: "0.76rem", fontWeight: 700, color: "var(--success)" }}>
              Free — no platform fee
            </div>
            {method === "eft" && (
              <div style={{ marginTop: 8, fontSize: "0.75rem", color: "var(--ok)", fontWeight: 600 }}>
                ✓ Selected
              </div>
            )}
          </button>
        </div>
      </div>

      {/* Date picker */}
      <div>
        <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--ink-faint)", textTransform: "uppercase", letterSpacing: "0.05em", display: "block", marginBottom: 8 }}>
          Employee pay date
        </label>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <input
            type="date"
            className="input"
            value={paymentDate}
            min={method === "skywire" ? minSkyWire : minEft}
            onChange={e => setDate(e.target.value)}
            style={{ width: "auto", minWidth: 160 }}
          />
          {paymentDate && !tooClose && (
            <span style={{ fontSize: "0.78rem", color: "var(--ink-soft)" }}>
              {method === "skywire"
                ? isFuture
                  ? `Scheduled — employees paid on ${fmtReadable(paymentDate)}`
                  : `Today — employees paid next banking day`
                : `Employees paid on ${fmtReadable(paymentDate)} — upload EFT file to your bank today`
              }
            </span>
          )}
        </div>

        {/* 2-day lead time tip for EFT */}
        {method === "eft" && !tooClose && (
          <div style={{ marginTop: 10, padding: "10px 14px", background: "color-mix(in srgb, var(--brand) 5%, transparent)", border: "1px solid color-mix(in srgb, var(--brand) 20%, transparent)", borderRadius: "var(--radius)", fontSize: "0.8rem", color: "var(--ink-soft)", lineHeight: 1.55 }}>
            💡 <strong>Tip:</strong> Initiate pay runs at least <strong>2 business days before</strong> the
            pay date to use the free EFT method. Today's deadline for a pay date of{" "}
            <strong>{fmtReadable(minEft)}</strong> or later.
          </div>
        )}

        {/* Too-close warning */}
        {tooClose && (
          <div style={{ marginTop: 10, padding: "12px 16px", background: "color-mix(in srgb, var(--critical) 8%, transparent)", border: "2px solid color-mix(in srgb, var(--critical) 30%, transparent)", borderRadius: "var(--radius)", fontSize: "0.83rem", lineHeight: 1.55 }}>
            <strong style={{ color: "var(--critical)" }}>⚠ Not enough lead time for EFT.</strong> Your pay
            date is only {daysUntil} business day{daysUntil !== 1 ? "s" : ""} away — EFT files need
            at least 2. Choose one:
            <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => handleMethodChange("skywire")}
                className="btn-primary"
                style={{ fontSize: "0.8rem", padding: "6px 14px" }}
              >
                ⚡ Switch to Sky Wire ($8.50)
              </button>
              <button
                type="button"
                onClick={() => setDate(minEft)}
                className="btn"
                style={{ fontSize: "0.8rem", padding: "6px 14px" }}
              >
                📅 Move pay date to {fmtReadable(minEft)}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Flow diagram */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr auto 1fr", gap: 4, alignItems: "center", padding: "10px 14px", background: "color-mix(in srgb, var(--brand) 5%, transparent)", border: "1px solid color-mix(in srgb, var(--brand) 15%, transparent)", borderRadius: "var(--radius)", fontSize: "0.78rem", color: "var(--ink-soft)" }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: "1.1rem", marginBottom: 2 }}>🏦</div>
          <div style={{ fontWeight: 600, color: "var(--ink)" }}>Your bank</div>
          <div>Debited on pay date</div>
        </div>
        <div style={{ textAlign: "center", fontSize: "1rem", color: "var(--brand)", fontWeight: 700 }}>→</div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: "1.1rem", marginBottom: 2 }}>{method === "skywire" ? "🏛" : "📄"}</div>
          <div style={{ fontWeight: 600, color: "var(--ink)" }}>{method === "skywire" ? "Sky Wire" : "EFT file"}</div>
          <div>{method === "skywire" ? "Rotessa EFT network" : "Upload to bank portal"}</div>
        </div>
        <div style={{ textAlign: "center", fontSize: "1rem", color: "var(--brand)", fontWeight: 700 }}>→</div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: "1.1rem", marginBottom: 2 }}>👤</div>
          <div style={{ fontWeight: 600, color: "var(--ink)" }}>Employees</div>
          <div>{method === "skywire" ? "Next banking day" : "2–3 business days"}</div>
        </div>
      </div>

      {/* Fee summary */}
      {method === "skywire" && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", background: "var(--paper-sunken)", border: "1px solid var(--line)", borderRadius: "var(--radius)", fontSize: "0.83rem" }}>
          <span style={{ color: "var(--ink-soft)" }}>Sky Wire platform fee</span>
          <span style={{ fontWeight: 700, color: "var(--ink)" }}>${SKY_WIRE_FEE.toFixed(2)}</span>
        </div>
      )}

      {/* Send / download button */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
        <button
          onClick={handleSend}
          disabled={isPending || tooClose}
          className="btn-primary"
          style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}
        >
          {isPending ? (
            <>⏳ {method === "skywire" ? "Sending via Sky Wire…" : "Generating EFT file…"}</>
          ) : method === "skywire" ? (
            isFuture
              ? <>🗓 Schedule via Sky Wire · {paymentDate}</>
              : <>⚡ Send now via Sky Wire · $8.50</>
          ) : (
            <>📄 Generate EFT file</>
          )}
        </button>
        <p style={{ fontSize: "0.8rem", color: "var(--ink-faint)", margin: 0, maxWidth: 380, lineHeight: 1.5 }}>
          {method === "skywire"
            ? "Sky Wire pays employees automatically — no file upload or bank portal required."
            : "You'll be taken to the disbursement page where you can download the CPA 005 file to upload to your bank."}
        </p>
      </div>

      {result?.error && (
        <p style={{ color: "var(--error, var(--critical))", fontSize: "0.88rem", marginTop: 4 }}>
          ⚠ {result.error}
        </p>
      )}
    </div>
  );
}
