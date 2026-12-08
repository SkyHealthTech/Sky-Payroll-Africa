"use client";

import { useActionState, useState } from "react";
import { saveDeductionOverrides, clearDeductionOverrides } from "../../../../lib/actions/deduction-overrides";
import type { OverrideFormState } from "../../../../lib/actions/deduction-overrides";

function money(n: number | null | undefined) {
  if (n === null || n === undefined) return "—";
  return Number(n).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

interface LineData {
  id: string;
  gross: number;
  cpp_base: number;
  cpp2: number;
  ei: number;
  federal_tax: number;
  provincial_tax: number;
  total_deductions: number;
  net: number;
  cpp_override:             number | null;
  cpp2_override:            number | null;
  ei_override:              number | null;
  federal_tax_override:     number | null;
  provincial_tax_override:  number | null;
  extra_deductions:         number;
  extra_deductions_note:    string | null;
}

export function DeductionOverrideForm({
  line,
  payRunId,
  employeeName,
}: {
  line: LineData;
  payRunId: string;
  employeeName: string;
}) {
  const [open, setOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const initial: OverrideFormState = {};
  const [state, formAction, pending] = useActionState(saveDeductionOverrides, initial);

  const hasOverrides =
    line.cpp_override !== null ||
    line.cpp2_override !== null ||
    line.ei_override !== null ||
    line.federal_tax_override !== null ||
    line.provincial_tax_override !== null ||
    Number(line.extra_deductions) > 0;

  async function handleClear() {
    setClearing(true);
    await clearDeductionOverrides(line.id, payRunId);
    setClearing(false);
    setOpen(false);
  }

  const fields: Array<{
    key: keyof LineData;
    overrideKey: string;
    label: string;
    help: string;
  }> = [
    { key: "cpp_base", overrideKey: "cpp_override",             label: "CPP / QPP",           help: "Override if this employee already maxed CPP at a prior employer this year." },
    { key: "cpp2",     overrideKey: "cpp2_override",            label: "CPP2 / QPP2",          help: "Tier-2 CPP override." },
    { key: "ei",       overrideKey: "ei_override",              label: "EI",                   help: "Override if EI max was already reached at a prior employer." },
    { key: "federal_tax",  overrideKey: "federal_tax_override", label: "Federal income tax",   help: "Manual withholding override (e.g. Form TD1 additional amounts)." },
    { key: "provincial_tax", overrideKey: "provincial_tax_override", label: "Provincial tax", help: "Manual provincial withholding override." },
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        style={{
          fontSize: "0.72rem",
          color: hasOverrides ? "var(--gold-strong)" : "var(--ink-faint)",
          background: hasOverrides ? "rgba(251,191,36,0.12)" : "transparent",
          border: hasOverrides ? "1px solid rgba(251,191,36,0.3)" : "1px solid var(--border)",
          borderRadius: 6,
          padding: "2px 8px",
          cursor: "pointer",
          fontWeight: hasOverrides ? 600 : 400,
        }}
      >
        {hasOverrides ? "⚠ Overrides" : "Edit deductions"}
      </button>

      {open && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}
        >
          <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, width: "100%", maxWidth: 520, padding: 24, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: "1rem" }}>Deduction overrides</h3>
                <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "var(--ink-faint)" }}>{employeeName} — Gross {money(line.gross)}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: "1.2rem", color: "var(--ink-faint)", lineHeight: 1 }}>×</button>
            </div>

            <p style={{ fontSize: "0.78rem", color: "var(--ink-faint)", marginBottom: 16, lineHeight: 1.5 }}>
              Leave a field blank to use the calculated amount. Enter <strong>0</strong> to waive that deduction entirely (e.g. CPP already maxed at a prior employer).
            </p>

            <form action={formAction}>
              <input type="hidden" name="line_id"    value={line.id} />
              <input type="hidden" name="pay_run_id" value={payRunId} />

              <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 16 }}>
                {fields.map(f => {
                  const calculated = Number((line as any)[f.key]);
                  const override   = (line as any)[f.overrideKey] as number | null;
                  return (
                    <div key={f.key} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, alignItems: "start", paddingBottom: 12, borderBottom: "1px solid var(--border)" }}>
                      <div>
                        <div style={{ fontSize: "0.82rem", fontWeight: 500 }}>{f.label}</div>
                        <div style={{ fontSize: "0.72rem", color: "var(--ink-faint)", marginTop: 2, lineHeight: 1.4 }}>{f.help}</div>
                        <div style={{ fontSize: "0.75rem", color: "var(--ink-faint)", marginTop: 4 }}>
                          Calculated: <strong>{money(calculated)}</strong>
                          {override !== null && <span style={{ marginLeft: 6, color: "var(--gold-strong)" }}>→ overridden</span>}
                        </div>
                      </div>
                      <div>
                        <label style={{ fontSize: "0.72rem", color: "var(--ink-faint)", display: "block", marginBottom: 3 }}>Override amount (blank = auto)</label>
                        <input
                          type="number"
                          name={f.overrideKey}
                          step="0.01"
                          min="0"
                          defaultValue={override !== null ? override : ""}
                          placeholder={money(calculated)}
                          style={{ width: "100%", textAlign: "right", boxSizing: "border-box" }}
                        />
                      </div>
                    </div>
                  );
                })}

                {/* Extra deductions */}
                <div style={{ paddingBottom: 4 }}>
                  <div style={{ fontSize: "0.82rem", fontWeight: 500, marginBottom: 4 }}>Additional deductions</div>
                  <p style={{ fontSize: "0.72rem", color: "var(--ink-faint)", margin: "0 0 8px" }}>
                    Union dues, benefits premiums, garnishments, voluntary extra tax withholding, etc.
                  </p>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div>
                      <label style={{ fontSize: "0.72rem", color: "var(--ink-faint)", display: "block", marginBottom: 3 }}>Amount ($)</label>
                      <input
                        type="number"
                        name="extra_deductions"
                        step="0.01"
                        min="0"
                        defaultValue={Number(line.extra_deductions) || ""}
                        placeholder="0.00"
                        style={{ width: "100%", textAlign: "right", boxSizing: "border-box" }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: "0.72rem", color: "var(--ink-faint)", display: "block", marginBottom: 3 }}>Label (on pay stub)</label>
                      <input
                        type="text"
                        name="extra_deductions_note"
                        defaultValue={line.extra_deductions_note ?? ""}
                        placeholder="e.g. Union dues"
                        style={{ width: "100%", boxSizing: "border-box" }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {state?.error && (
                <p style={{ color: "var(--critical)", fontSize: "0.8rem", margin: "0 0 12px" }}>{state.error}</p>
              )}
              {state?.success && (
                <p style={{ color: "#059669", fontSize: "0.8rem", margin: "0 0 12px" }}>✓ Overrides saved.</p>
              )}

              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                {hasOverrides && (
                  <button
                    type="button"
                    onClick={handleClear}
                    disabled={clearing}
                    style={{ padding: "7px 16px", borderRadius: 8, border: "1px solid var(--border)", background: "transparent", cursor: "pointer", fontSize: "0.82rem", color: "var(--ink-faint)" }}
                  >
                    {clearing ? "Clearing…" : "Clear all overrides"}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={pending}
                  className="btn-primary"
                  style={{ width: "auto", padding: "7px 20px" }}
                >
                  {pending ? "Saving…" : "Save overrides"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
