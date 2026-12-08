"use client";

import { useActionState, useState } from "react";
import { addEmployee, updateEmployee, type EmployeeFormState } from "../../../lib/actions/employees";
import { PROVINCES } from "../../../lib/provinces";

const initialState: EmployeeFormState = {};

export interface EmployeeDefaults {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  province: string;
  pay_type: "hourly" | "salary";
  hourly_rate: number;
  hours_per_period: number;
  annual_salary: number;
  eft_institution: string | null;
  eft_transit: string | null;
  eft_account: string | null;
  sin: string | null;
  start_date: string | null;
  address1: string | null;
  address2: string | null;
}

/**
 * Shared add/edit form. In edit mode the action is bound to the employee's
 * id up front via .bind(), which is what lets the same component and the
 * same useActionState call work for both an insert and an update.
 *
 * Sensitive fields (SIN + bank account) are only rendered as editable inputs
 * for owner/admin, and only when the server managed to decrypt the stored
 * values (`sensitiveLoaded`). Otherwise a masked, read-only value is shown and
 * no input is submitted — so saving can never blank an unreadable record.
 */
export function EmployeeForm({
  existing,
  canEditSensitive = false,
  sensitiveLoaded = false,
  masked,
}: {
  existing?: EmployeeDefaults;
  canEditSensitive?: boolean;
  sensitiveLoaded?: boolean;
  masked?: { sin: string; account: string; hasBank: boolean };
}) {
  const isEdit = !!existing;
  const showSensitiveInputs = canEditSensitive && (!isEdit || sensitiveLoaded);
  const action = isEdit ? updateEmployee.bind(null, existing.id) : addEmployee;
  const [state, formAction, pending] = useActionState(action, initialState);
  const [payType, setPayType] = useState<"hourly" | "salary">(existing?.pay_type ?? "hourly");
  const [salaryPeriod, setSalaryPeriod] = useState<"annual" | "monthly">("annual");
  const [salaryAmount, setSalaryAmount] = useState(String(existing?.annual_salary ?? 0));

  return (
    <form action={formAction} className="employee-form" key={!isEdit && !pending ? "idle" : "pending"}>
      {/* Tells the server action that decrypted sensitive inputs were shown. */}
      {isEdit && showSensitiveInputs && (
        <input type="hidden" name="sensitive_present" value="1" />
      )}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="first_name">First name</label>
          <input id="first_name" name="first_name" required defaultValue={existing?.first_name} />
        </div>
        <div className="field">
          <label htmlFor="last_name">Last name</label>
          <input id="last_name" name="last_name" required defaultValue={existing?.last_name} />
        </div>
        <div className="field full">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" defaultValue={existing?.email ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="province">Province of employment</label>
          <select id="province" name="province" defaultValue={existing?.province ?? "ON"}>
            {PROVINCES.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="pay_type">Pay type</label>
          <select
            id="pay_type"
            name="pay_type"
            value={payType}
            onChange={(e) => setPayType(e.target.value as "hourly" | "salary")}
          >
            <option value="hourly">Hourly</option>
            <option value="salary">Salary</option>
          </select>
        </div>
        {payType === "hourly" ? (
          <>
            <div className="field">
              <label htmlFor="hourly_rate">Hourly rate ($)</label>
              <input
                id="hourly_rate"
                name="hourly_rate"
                type="number"
                step="0.25"
                min="0"
                defaultValue={existing?.hourly_rate ?? 0}
              />
            </div>
            <div className="field">
              <label htmlFor="hours_per_period">Usual hours / period</label>
              <input
                id="hours_per_period"
                name="hours_per_period"
                type="number"
                step="0.5"
                min="0"
                defaultValue={existing?.hours_per_period ?? 0}
              />
            </div>
          </>
        ) : (
          <div className="field full">
            <label htmlFor="salary_amount">Salary</label>
            <div className="radio-row">
              <label>
                <input
                  type="radio"
                  name="salary_period"
                  value="annual"
                  checked={salaryPeriod === "annual"}
                  onChange={() => {
                    setSalaryPeriod("annual");
                    setSalaryAmount((v) => (v ? (parseFloat(v) * 12).toFixed(2) : v));
                  }}
                />
                Annual
              </label>
              <label>
                <input
                  type="radio"
                  name="salary_period"
                  value="monthly"
                  checked={salaryPeriod === "monthly"}
                  onChange={() => {
                    setSalaryPeriod("monthly");
                    setSalaryAmount((v) => (v ? (parseFloat(v) / 12).toFixed(2) : v));
                  }}
                />
                Monthly
              </label>
            </div>
            <input
              id="salary_amount"
              name="salary_amount"
              type="number"
              step="50"
              min="0"
              value={salaryAmount}
              onChange={(e) => setSalaryAmount(e.target.value)}
              placeholder={salaryPeriod === "monthly" ? "e.g. 5000" : "e.g. 60000"}
            />
            {salaryPeriod === "monthly" && (
              <p className="auth-hint">
                = ${(parseFloat(salaryAmount || "0") * 12).toLocaleString()} / year
              </p>
            )}
          </div>
        )}
      </div>

      <div className="field full" style={{ gridColumn: "1 / -1", marginTop: 8, borderTop: "1px solid var(--line)", paddingTop: 20 }}>
        <p style={{ fontWeight: 700, fontSize: "0.88rem", marginBottom: 12, color: "var(--ink-soft)" }}>
          Direct deposit banking info <span style={{ fontWeight: 400, color: "var(--ink-faint)" }}>(encrypted)</span>
        </p>
        {showSensitiveInputs ? (
          <>
            <p className="auth-hint" style={{ marginBottom: 16 }}>
              Required for generating EFT (direct deposit) files. Find these on a void cheque or in your employee&apos;s
              online banking under &ldquo;direct deposit details.&rdquo;
            </p>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="eft_institution">Institution # <span style={{ fontWeight: 400, color: "var(--ink-faint)" }}>(3 digits)</span></label>
                <input
                  id="eft_institution"
                  name="eft_institution"
                  maxLength={3}
                  inputMode="numeric"
                  placeholder="e.g. 001"
                  defaultValue={existing?.eft_institution ?? ""}
                  style={{ fontFamily: "var(--font-mono)" }}
                />
              </div>
              <div className="field">
                <label htmlFor="eft_transit">Transit # <span style={{ fontWeight: 400, color: "var(--ink-faint)" }}>(5 digits)</span></label>
                <input
                  id="eft_transit"
                  name="eft_transit"
                  maxLength={5}
                  inputMode="numeric"
                  placeholder="e.g. 00152"
                  defaultValue={existing?.eft_transit ?? ""}
                  style={{ fontFamily: "var(--font-mono)" }}
                />
              </div>
              <div className="field full">
                <label htmlFor="eft_account">Account # <span style={{ fontWeight: 400, color: "var(--ink-faint)" }}>(up to 12 digits)</span></label>
                <input
                  id="eft_account"
                  name="eft_account"
                  maxLength={12}
                  inputMode="numeric"
                  placeholder="e.g. 1234567"
                  defaultValue={existing?.eft_account ?? ""}
                  style={{ fontFamily: "var(--font-mono)" }}
                />
              </div>
            </div>
          </>
        ) : (
          <>
            <p className="auth-hint" style={{ marginBottom: 10 }}>
              {canEditSensitive
                ? "The saved banking details could not be decrypted (check the server's PAYROLL_ENCRYPTION_KEY). They are unchanged and will not be modified by saving this form."
                : "Only an owner or admin can view or edit direct deposit details."}
            </p>
            <p style={{ fontFamily: "var(--font-mono)", fontSize: "0.9rem", margin: 0 }}>
              Account on file:{" "}
              <strong>{masked?.hasBank ? (masked.account || "••••") : "None on file"}</strong>
            </p>
          </>
        )}
      </div>

      <div className="field full" style={{ gridColumn: "1 / -1", marginTop: 8, borderTop: "1px solid var(--line)", paddingTop: 20 }}>
        <p style={{ fontWeight: 700, fontSize: "0.88rem", marginBottom: 12, color: "var(--ink-soft)" }}>
          Tax &amp; ROE info
        </p>
        <p className="auth-hint" style={{ marginBottom: 16 }}>
          Required for T4 slips and Records of Employment. The SIN is stored encrypted and is only visible to owners
          and admins.
        </p>
        {!showSensitiveInputs && (
          <p style={{ fontFamily: "var(--font-mono)", fontSize: "0.9rem", marginBottom: 16 }}>
            SIN on file: <strong>{masked?.sin ?? "—"}</strong>
            {!canEditSensitive && (
              <span style={{ fontFamily: "inherit", color: "var(--ink-faint)", marginLeft: 8 }}>
                (only owners and admins can view or edit it)
              </span>
            )}
          </p>
        )}
        <div className="form-grid">
          {showSensitiveInputs && (
            <div className="field">
              <label htmlFor="sin">Social Insurance Number (SIN)</label>
              <input
                id="sin"
                name="sin"
                maxLength={11}
                inputMode="numeric"
                placeholder="000 000 000"
                defaultValue={existing?.sin ?? ""}
                style={{ fontFamily: "var(--font-mono)" }}
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="start_date">First day worked</label>
            <input
              id="start_date"
              name="start_date"
              type="date"
              defaultValue={existing?.start_date ?? ""}
            />
          </div>
          <div className="field full">
            <label htmlFor="address1">Street address</label>
            <input
              id="address1"
              name="address1"
              placeholder="e.g. 123 Main St"
              defaultValue={existing?.address1 ?? ""}
            />
          </div>
          <div className="field full">
            <label htmlFor="address2">City, Province, Postal code</label>
            <input
              id="address2"
              name="address2"
              placeholder="e.g. Toronto, ON  M5V 1A1"
              defaultValue={existing?.address2 ?? ""}
            />
          </div>
        </div>
      </div>

      {state?.error && <p className="auth-error">{state.error}</p>}

      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? (isEdit ? "Saving…" : "Adding…") : isEdit ? "Save changes" : "Add employee"}
      </button>
    </form>
  );
}
