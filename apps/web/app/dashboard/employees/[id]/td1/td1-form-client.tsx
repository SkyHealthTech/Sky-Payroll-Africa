"use client";

import { useState, useActionState } from "react";
import { saveTd1, type Td1FormState } from "../../../../../lib/actions/td1";

const initialState: Td1FormState = {};

interface Td1Row {
  basic_personal?: number;
  age_amount?: number;
  pension_income?: number;
  tuition_amount?: number;
  disability_amount?: number;
  spouse_amount?: number;
  eligible_dependant?: number;
  caregiver_infirm_children?: number;
  caregiver_spouse?: number;
  caregiver_dependant?: number;
  transferred_spouse?: number;
  transferred_dependant?: number;
  additional_tax?: number;
  claim_exemption?: boolean;
  exemption_reason?: string | null;
  signed_by_name?: string | null;
  signed_at?: string | null;
  total_claim?: number;
}

interface Props {
  employeeId: string;
  employeeName: string;
  taxYear: number;
  existing: Td1Row | null;
  defaultBpa: number;
  canEdit: boolean;
}

function LineRow({
  lineNo,
  label,
  hint,
  name,
  max,
  defaultVal,
  value,
  onChange,
  disabled,
}: {
  lineNo: string | number;
  label: string;
  hint?: string;
  name: string;
  max?: number;
  defaultVal?: number;
  value: number;
  onChange: (v: number) => void;
  disabled: boolean;
}) {
  return (
    <tr style={{ borderBottom: "1px solid var(--line)" }}>
      <td style={{ padding: "10px 12px", fontSize: "0.8rem", color: "var(--ink-faint)", width: 40, textAlign: "center", fontFamily: "var(--font-mono)" }}>
        {lineNo}
      </td>
      <td style={{ padding: "10px 12px" }}>
        <div style={{ fontSize: "0.88rem", color: "var(--ink)", fontWeight: 500 }}>{label}</div>
        {hint && <div style={{ fontSize: "0.78rem", color: "var(--ink-faint)", marginTop: 2 }}>{hint}</div>}
      </td>
      <td style={{ padding: "10px 12px", textAlign: "right", width: 160 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 4 }}>
          <span style={{ fontSize: "0.82rem", color: "var(--ink-soft)" }}>$</span>
          <input
            type="number"
            name={name}
            value={value}
            min={0}
            max={max}
            step={0.01}
            disabled={disabled}
            onChange={(e) => onChange(Math.max(0, Number(e.target.value)))}
            style={{
              width: 110, padding: "6px 10px", textAlign: "right",
              borderRadius: "var(--radius)", border: "1px solid var(--line-strong)",
              background: disabled ? "var(--paper-sunken)" : "var(--paper)",
              color: "var(--ink)", fontSize: "0.88rem", fontFamily: "var(--font-mono)",
            }}
          />
        </div>
      </td>
    </tr>
  );
}

export function Td1FormClient({ employeeId, employeeName, taxYear, existing, defaultBpa, canEdit }: Props) {
  const [state, formAction, pending] = useActionState(saveTd1, initialState);

  const [basicPersonal,          setBasicPersonal]          = useState(existing?.basic_personal ?? defaultBpa);
  const [ageAmount,              setAgeAmount]              = useState(existing?.age_amount ?? 0);
  const [pensionIncome,          setPensionIncome]          = useState(existing?.pension_income ?? 0);
  const [tuitionAmount,          setTuitionAmount]          = useState(existing?.tuition_amount ?? 0);
  const [disabilityAmount,       setDisabilityAmount]       = useState(existing?.disability_amount ?? 0);
  const [spouseAmount,           setSpouseAmount]           = useState(existing?.spouse_amount ?? 0);
  const [eligibleDependant,      setEligibleDependant]      = useState(existing?.eligible_dependant ?? 0);
  const [caregiverInfirm,        setCaregiverInfirm]        = useState(existing?.caregiver_infirm_children ?? 0);
  const [caregiverSpouse,        setCaregiverSpouse]        = useState(existing?.caregiver_spouse ?? 0);
  const [caregiverDependant,     setCaregiverDependant]     = useState(existing?.caregiver_dependant ?? 0);
  const [transferredSpouse,      setTransferredSpouse]      = useState(existing?.transferred_spouse ?? 0);
  const [transferredDependant,   setTransferredDependant]   = useState(existing?.transferred_dependant ?? 0);
  const [additionalTax,          setAdditionalTax]          = useState(existing?.additional_tax ?? 0);
  const [claimExemption,         setClaimExemption]         = useState(existing?.claim_exemption ?? false);
  const [exemptionReason,        setExemptionReason]        = useState(existing?.exemption_reason ?? "");
  const [signedByName,           setSignedByName]           = useState(existing?.signed_by_name ?? "");
  const [signedAt,               setSignedAt]               = useState(existing?.signed_at ?? "");

  const total = basicPersonal + ageAmount + pensionIncome + tuitionAmount +
    disabilityAmount + spouseAmount + eligibleDependant + caregiverInfirm +
    caregiverSpouse + caregiverDependant + transferredSpouse + transferredDependant;

  const fmt = (n: number) => n.toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function handlePrint() {
    window.print();
  }

  return (
    <div>
      {/* Header strip */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
        marginBottom: 20, flexWrap: "wrap",
      }}>
        <div style={{ fontWeight: 700, color: "var(--ink)", fontSize: "1rem" }}>
          Federal TD1 — {taxYear} — {employeeName}
          {existing && (
            <span style={{ marginLeft: 10, fontSize: "0.75rem", color: "var(--success)", fontWeight: 600 }}>
              ✓ Saved
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" onClick={handlePrint} className="btn-secondary" style={{ fontSize: "0.82rem", padding: "7px 16px" }}>
            🖨 Print
          </button>
        </div>
      </div>

      <form action={formAction}>
        {/* Hidden fields */}
        <input type="hidden" name="employee_id" value={employeeId} />
        <input type="hidden" name="tax_year" value={taxYear} />
        <input type="hidden" name="form_type" value="federal" />
        <input type="hidden" name="claim_exemption" value={claimExemption ? "true" : "false"} />

        {/* Lines table */}
        <div className="panel">
          <div className="panel-head">
            <h3>Tax credit amounts (lines 1–12)</h3>
            <span style={{ fontSize: "0.78rem", color: "var(--ink-faint)" }}>
              All amounts as the employee indicated on their paper TD1
            </span>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              <LineRow lineNo={1} label="Basic personal amount" hint={`Default $${defaultBpa.toLocaleString()} for ${taxYear} — reduce only if your net income exceeds $177,882`} name="basic_personal" defaultVal={defaultBpa} value={basicPersonal} onChange={setBasicPersonal} max={defaultBpa} disabled={!canEdit} />
              <LineRow lineNo={2} label="Age amount (if 65+)" hint="Max $8,790 in 2025; reduced if net income exceeds $44,325" name="age_amount" max={8790} value={ageAmount} onChange={setAgeAmount} disabled={!canEdit} />
              <LineRow lineNo={3} label="Pension income amount" hint="Max $2,000" name="pension_income" max={2000} value={pensionIncome} onChange={setPensionIncome} disabled={!canEdit} />
              <LineRow lineNo={4} label="Tuition amount" hint="From T2202 — current-year only; carried forward credits don't appear here" name="tuition_amount" value={tuitionAmount} onChange={setTuitionAmount} disabled={!canEdit} />
              <LineRow lineNo={5} label="Disability amount" hint="$10,138 in 2025 — requires valid T2201 on file" name="disability_amount" max={10138} value={disabilityAmount} onChange={setDisabilityAmount} disabled={!canEdit} />
              <LineRow lineNo={6} label="Spouse or common-law partner amount" hint={`Max $${defaultBpa.toLocaleString()} — reduced by partner's net income`} name="spouse_amount" max={defaultBpa} value={spouseAmount} onChange={setSpouseAmount} disabled={!canEdit} />
              <LineRow lineNo={7} label="Amount for eligible dependant" hint={`Max $${defaultBpa.toLocaleString()} — claim only if no spouse/partner amount claimed`} name="eligible_dependant" max={defaultBpa} value={eligibleDependant} onChange={setEligibleDependant} disabled={!canEdit} />
              <LineRow lineNo={8} label="Canada caregiver — infirm children under 18" hint="Max $2,616 per child" name="caregiver_infirm_children" value={caregiverInfirm} onChange={setCaregiverInfirm} disabled={!canEdit} />
              <LineRow lineNo={9} label="Canada caregiver — spouse or eligible dependant" hint="Max $8,375; reduced by dependant's net income over $19,666" name="caregiver_spouse" max={8375} value={caregiverSpouse} onChange={setCaregiverSpouse} disabled={!canEdit} />
              <LineRow lineNo={10} label="Canada caregiver — other dependants" hint="Max $8,375 per dependant not claimed on line 7" name="caregiver_dependant" value={caregiverDependant} onChange={setCaregiverDependant} disabled={!canEdit} />
              <LineRow lineNo={11} label="Amounts transferred from spouse or partner" hint="Unused age, disability, or tuition amounts" name="transferred_spouse" value={transferredSpouse} onChange={setTransferredSpouse} disabled={!canEdit} />
              <LineRow lineNo={12} label="Amounts transferred from a dependant" hint="Unused disability or tuition amounts" name="transferred_dependant" value={transferredDependant} onChange={setTransferredDependant} disabled={!canEdit} />
            </tbody>
          </table>

          {/* Total */}
          <div style={{
            display: "flex", justifyContent: "space-between", alignItems: "center",
            padding: "14px 16px",
            background: "rgba(139,93,47,0.07)",
            borderTop: "2px solid var(--brand-soft, #c5a882)",
          }}>
            <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>Total claim amount (line 13)</span>
            <span style={{ fontWeight: 800, fontSize: "1.1rem", fontFamily: "var(--font-mono)", color: "var(--brand-strong)" }}>
              ${fmt(total)}
            </span>
          </div>
        </div>

        {/* Additional withholding */}
        <div className="panel" style={{ marginTop: 20 }}>
          <div className="panel-head">
            <h3>Additional withholding</h3>
          </div>
          <div className="panel-body">
            <label style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--ink-soft)", display: "block", marginBottom: 6 }}>
              Additional federal tax to deduct each pay period ($)
            </label>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: "0.88rem", color: "var(--ink-soft)" }}>$</span>
              <input
                type="number" name="additional_tax"
                min={0} step={0.01}
                value={additionalTax}
                disabled={!canEdit}
                onChange={(e) => setAdditionalTax(Math.max(0, Number(e.target.value)))}
                style={{
                  width: 140, padding: "8px 12px", borderRadius: "var(--radius)",
                  border: "1px solid var(--line-strong)", background: canEdit ? "var(--paper)" : "var(--paper-sunken)",
                  color: "var(--ink)", fontSize: "0.88rem", fontFamily: "var(--font-mono)",
                }}
              />
            </div>
            <p style={{ fontSize: "0.78rem", color: "var(--ink-faint)" }}>
              The employee may ask you to withhold extra tax per period — common when they have income from multiple jobs.
              Enter $0 if none.
            </p>
          </div>
        </div>

        {/* Exemption */}
        <div className="panel" style={{ marginTop: 20 }}>
          <div className="panel-head">
            <h3>Exemption from withholding</h3>
          </div>
          <div className="panel-body">
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: canEdit ? "pointer" : "default", marginBottom: 12 }}>
              <input
                type="checkbox"
                checked={claimExemption}
                disabled={!canEdit}
                onChange={(e) => setClaimExemption(e.target.checked)}
                style={{ width: 16, height: 16 }}
              />
              <span style={{ fontSize: "0.88rem", fontWeight: 600, color: "var(--ink)" }}>
                Employee claims full exemption (no income tax to be deducted)
              </span>
            </label>
            {claimExemption && (
              <div>
                <label style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--ink-soft)", display: "block", marginBottom: 6 }}>
                  Reason for exemption
                </label>
                <input
                  type="text" name="exemption_reason"
                  value={exemptionReason}
                  disabled={!canEdit}
                  onChange={(e) => setExemptionReason(e.target.value)}
                  placeholder="e.g. Non-resident treaty exemption under Article XV"
                  style={{
                    width: "100%", padding: "8px 12px", borderRadius: "var(--radius)",
                    border: "1px solid var(--line-strong)", background: "var(--paper)",
                    color: "var(--ink)", fontSize: "0.88rem", boxSizing: "border-box",
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Signature / certification */}
        <div className="panel" style={{ marginTop: 20 }}>
          <div className="panel-head">
            <h3>Employee certification</h3>
          </div>
          <div className="panel-body" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div>
              <label style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--ink-soft)", display: "block", marginBottom: 6 }}>
                Employee printed name
              </label>
              <input
                type="text" name="signed_by_name"
                value={signedByName}
                disabled={!canEdit}
                onChange={(e) => setSignedByName(e.target.value)}
                placeholder={employeeName}
                style={{
                  width: "100%", padding: "8px 12px", borderRadius: "var(--radius)",
                  border: "1px solid var(--line-strong)", background: canEdit ? "var(--paper)" : "var(--paper-sunken)",
                  color: "var(--ink)", fontSize: "0.88rem", boxSizing: "border-box",
                }}
              />
            </div>
            <div>
              <label style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--ink-soft)", display: "block", marginBottom: 6 }}>
                Date signed
              </label>
              <input
                type="date" name="signed_at"
                value={signedAt}
                disabled={!canEdit}
                onChange={(e) => setSignedAt(e.target.value)}
                style={{
                  width: "100%", padding: "8px 12px", borderRadius: "var(--radius)",
                  border: "1px solid var(--line-strong)", background: canEdit ? "var(--paper)" : "var(--paper-sunken)",
                  color: "var(--ink)", fontSize: "0.88rem", boxSizing: "border-box",
                }}
              />
            </div>
          </div>
          <p className="panel-footnote">
            CRA requires you to keep the paper TD1 form signed by the employee. This digital record is for
            your payroll calculation reference — it does not replace the original signed form.
          </p>
        </div>

        {/* Save / status */}
        {canEdit && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 20 }}>
            <button type="submit" disabled={pending} className="btn-primary" style={{ padding: "11px 32px" }}>
              {pending ? "Saving…" : "Save TD1"}
            </button>
            {state?.success && (
              <span style={{ color: "var(--success)", fontSize: "0.88rem", fontWeight: 600 }}>
                ✓ Saved — payroll calculations will use this total claim amount.
              </span>
            )}
            {state?.error && (
              <span style={{ color: "var(--critical)", fontSize: "0.88rem" }}>{state.error}</span>
            )}
          </div>
        )}
      </form>

      {/* Print styles */}
      <style>{`
        @media print {
          .panel-head, nav, header, aside, .btn-primary, .btn-secondary { display: none !important; }
          .panel { border: 1px solid #ccc !important; break-inside: avoid; }
          body { background: white !important; color: black !important; }
        }
      `}</style>
    </div>
  );
}
