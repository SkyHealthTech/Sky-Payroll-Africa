"use client";

import { useState, useRef, useActionState } from "react";
import Link from "next/link";
import { createOrganization, type OrgFormState } from "../../lib/actions/organization";
import { PROVINCES, PAY_FREQUENCIES } from "../../lib/provinces";

const initialState: OrgFormState = {};

const STEPS = [
  { id: "business",  label: "Business"  },
  { id: "payroll",   label: "Payroll"   },
  { id: "launch",    label: "Launch"    },
] as const;

const CRA_HINT = "9-digit number on your CRA correspondence. You can add this later in Settings.";

export function OnboardingForm({ referralCode }: { referralCode?: string }) {
  const [stepIdx, setStepIdx] = useState(0);
  const [name, setName]           = useState("");
  const [province, setProvince]   = useState("ON");
  const [frequency, setFrequency] = useState("biweekly");
  const [cra, setCra]             = useState("");

  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(createOrganization, initialState);

  const step = STEPS[stepIdx];
  const isLast = stepIdx === STEPS.length - 1;

  function next() { setStepIdx((i) => Math.min(i + 1, STEPS.length - 1)); }
  function back() { setStepIdx((i) => Math.max(i - 1, 0)); }

  function canAdvance() {
    if (step.id === "business") return name.trim().length > 0;
    return true;
  }

  // On the final step, submit the hidden form through the server action
  function handleLaunch() {
    formRef.current?.requestSubmit();
  }

  const selectedProvince = PROVINCES.find((p) => p.code === province);
  const selectedFrequency = PAY_FREQUENCIES.find((f) => f.value === frequency);

  return (
    <div>
      {/* Step pills */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 28 }}>
        {STEPS.map((s, i) => {
          const done   = i < stepIdx;
          const active = i === stepIdx;
          return (
            <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{
                display: "flex", alignItems: "center", gap: 6,
                padding: "5px 12px", borderRadius: 99, fontSize: 11, fontWeight: 600,
                border: `1.5px solid ${active ? "var(--brand)" : done ? "var(--brand-soft, #c5a882)" : "var(--border)"}`,
                background: active ? "rgba(139,93,47,0.08)" : done ? "rgba(139,93,47,0.05)" : "transparent",
                color: active ? "var(--brand)" : done ? "var(--brand-soft, #c5a882)" : "var(--ink-faint)",
                transition: "all 0.2s",
              }}>
                {done && <span>✓</span>}
                {s.label}
              </div>
              {i < STEPS.length - 1 && (
                <div style={{ width: 20, height: 1.5, background: "var(--border)", borderRadius: 2 }} />
              )}
            </div>
          );
        })}
      </div>

      {/* Step 1 — Business */}
      {step.id === "business" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 6 }}>
              Business name <span style={{ color: "var(--brand)" }}>*</span>
            </label>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Eye Central Optometry"
              style={{
                width: "100%", boxSizing: "border-box", padding: "10px 14px",
                borderRadius: 10, border: "1.5px solid var(--border)",
                background: "var(--surface)", color: "var(--ink)",
                fontSize: 14, outline: "none", transition: "border-color 0.15s",
              }}
              onFocus={(e) => e.currentTarget.style.borderColor = "var(--brand)"}
              onBlur={(e)  => e.currentTarget.style.borderColor = "var(--border)"}
            />
            <p style={{ fontSize: 11, color: "var(--ink-faint)", marginTop: 5 }}>
              Appears on pay stubs, T4s, and CRA remittances.
            </p>
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 6 }}>
              Province / Territory
            </label>
            <select
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              style={{
                width: "100%", padding: "10px 14px", borderRadius: 10,
                border: "1.5px solid var(--border)", background: "var(--surface)",
                color: "var(--ink)", fontSize: 14, outline: "none",
              }}
            >
              {PROVINCES.map((p) => (
                <option key={p.code} value={p.code}>{p.name}</option>
              ))}
            </select>
            <p style={{ fontSize: 11, color: "var(--ink-faint)", marginTop: 5 }}>
              Sets provincial tax rates, statutory holidays, and minimum wage.
            </p>
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 6 }}>
              CRA Business Number <span style={{ fontWeight: 400, color: "var(--ink-faint)" }}>(optional)</span>
            </label>
            <input
              value={cra}
              onChange={(e) => setCra(e.target.value.replace(/\D/g, "").slice(0, 9))}
              placeholder="123456789"
              maxLength={9}
              style={{
                width: "100%", boxSizing: "border-box", padding: "10px 14px",
                borderRadius: 10, border: "1.5px solid var(--border)",
                background: "var(--surface)", color: "var(--ink)",
                fontSize: 14, fontFamily: "var(--font-mono)", outline: "none",
                transition: "border-color 0.15s",
              }}
              onFocus={(e) => e.currentTarget.style.borderColor = "var(--brand)"}
              onBlur={(e)  => e.currentTarget.style.borderColor = "var(--border)"}
            />
            <p style={{ fontSize: 11, color: "var(--ink-faint)", marginTop: 5 }}>{CRA_HINT}</p>
          </div>
        </div>
      )}

      {/* Step 2 — Payroll setup */}
      {step.id === "payroll" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 8 }}>
              Pay frequency
            </label>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {PAY_FREQUENCIES.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setFrequency(f.value)}
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "12px 14px", borderRadius: 10, textAlign: "left",
                    border: `1.5px solid ${frequency === f.value ? "var(--brand)" : "var(--border)"}`,
                    background: frequency === f.value ? "rgba(139,93,47,0.07)" : "var(--surface)",
                    color: frequency === f.value ? "var(--brand)" : "var(--ink)",
                    cursor: "pointer", transition: "all 0.15s", fontSize: 13, fontWeight: 500,
                  }}
                >
                  <span>{f.label}</span>
                  {frequency === f.value && <span style={{ fontSize: 11, opacity: 0.7 }}>✓ selected</span>}
                </button>
              ))}
            </div>
            <p style={{ fontSize: 11, color: "var(--ink-faint)", marginTop: 8 }}>
              You can change this anytime in Settings before running your first payroll.
            </p>
          </div>

          <div style={{
            padding: "12px 14px", borderRadius: 10,
            border: "1px solid var(--border)", background: "rgba(139,93,47,0.04)",
          }}>
            <p style={{ fontSize: 12, color: "var(--ink-soft)", marginBottom: 4, fontWeight: 600 }}>What happens next</p>
            <p style={{ fontSize: 12, color: "var(--ink-faint)", lineHeight: 1.6 }}>
              After setup, go to <strong>Employees</strong> to add your team, then run your first payroll in <strong>Payroll Runs</strong>.
              EFT direct deposit and CRA remittances are configured in <strong>Settings</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Step 3 — Launch / summary */}
      {step.id === "launch" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{
            padding: "16px", borderRadius: 12,
            border: "1.5px solid var(--border)", background: "var(--surface)",
          }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-faint)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>
              Your setup
            </p>
            {[
              { label: "Business",   value: name },
              { label: "Province",   value: selectedProvince?.name ?? province },
              { label: "Pay cycle",  value: selectedFrequency?.label ?? frequency },
              ...(cra ? [{ label: "CRA BN", value: cra }] : []),
            ].map((row) => (
              <div key={row.label} style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, fontSize: 13 }}>
                <span style={{ color: "var(--ink-faint)" }}>{row.label}</span>
                <span style={{ color: "var(--ink)", fontWeight: 500 }}>{row.value}</span>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {[
              { icon: "👥", title: "Add employees", desc: "Name, role, salary or hourly rate, and SIN." },
              { icon: "🏦", title: "Set up direct deposit", desc: "Settings → Bank & EFT to add your originator info." },
              { icon: "💸", title: "Run payroll", desc: "Payroll Runs → New Run — approve and send." },
              { icon: "🧾", title: "CRA remittances", desc: "Auto-calculated. Download PD7A from Remittances." },
            ].map((t) => (
              <div key={t.title} style={{
                display: "flex", gap: 12, padding: "10px 12px",
                borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface)",
              }}>
                <span style={{ fontSize: 18, flexShrink: 0 }}>{t.icon}</span>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>{t.title}</div>
                  <div style={{ fontSize: 11, color: "var(--ink-faint)", marginTop: 2 }}>{t.desc}</div>
                </div>
              </div>
            ))}
          </div>

          {state?.error && (
            <p style={{ fontSize: 12, color: "var(--critical)", background: "var(--critical-bg)", border: "1px solid #fecaca", borderRadius: 8, padding: "8px 12px" }}>
              {state.error}
            </p>
          )}
        </div>
      )}

      {/* Hidden form — submitted on final step */}
      <form ref={formRef} action={formAction} style={{ display: "none" }}>
        <input name="name"             value={name}      readOnly />
        <input name="default_province" value={province}  readOnly />
        <input name="pay_frequency"    value={frequency} readOnly />
        {referralCode && <input name="referral_code" value={referralCode} readOnly />}
      </form>

      {/* Nav buttons */}
      <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
        {stepIdx > 0 && (
          <button
            type="button"
            onClick={back}
            style={{
              padding: "11px 20px", borderRadius: 10, fontSize: 13, fontWeight: 500,
              border: "1.5px solid var(--border)", background: "transparent",
              color: "var(--ink-soft)", cursor: "pointer",
            }}
          >
            ← Back
          </button>
        )}
        {!isLast ? (
          <button
            type="button"
            onClick={next}
            disabled={!canAdvance()}
            className="btn-primary"
            style={{ flex: 1, opacity: canAdvance() ? 1 : 0.4, cursor: canAdvance() ? "pointer" : "not-allowed" }}
          >
            Continue →
          </button>
        ) : (
          <button
            type="button"
            onClick={handleLaunch}
            disabled={pending}
            className="btn-primary"
            style={{ flex: 1 }}
          >
            {pending ? "Setting up…" : "Enter Sky Payroll 🚀"}
          </button>
        )}
      </div>

      <p style={{ marginTop: 16, fontSize: 12, textAlign: "center", color: "var(--ink-faint)" }}>
        Not ready yet?{" "}
        <Link href="/dashboard" style={{ color: "var(--brand)" }}>
          Skip and set up later
        </Link>
      </p>
    </div>
  );
}
