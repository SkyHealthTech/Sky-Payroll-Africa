"use client";

import { useState } from "react";

interface Props {
  employeeId: string;
  employeeName: string;
  employeeEmail: string | null;
  stripeAccountId: string | null;
  stripeOnboardingStatus: string | null;
  skyWireApiKey: string;
  skyWireEndpoint: string;
}

const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  active:      { label: "✓ Stripe payouts active",   color: "var(--success)" },
  pending:     { label: "⏳ Onboarding in progress",  color: "#f59e0b" },
  restricted:  { label: "⚠ Account restricted",       color: "var(--critical)" },
  not_started: { label: "Not set up",                  color: "var(--ink-soft)" },
};

export function StripeConnectPanel({
  employeeId,
  employeeName,
  employeeEmail,
  stripeAccountId,
  stripeOnboardingStatus,
  skyWireApiKey,
  skyWireEndpoint,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status = stripeOnboardingStatus ?? "not_started";
  const statusInfo = STATUS_LABEL[status] ?? STATUS_LABEL.not_started;

  async function handleSetupStripe() {
    setLoading(true);
    setError(null);
    try {
      const returnUrl  = `${window.location.origin}/dashboard/employees/${employeeId}`;
      const refreshUrl = `${window.location.origin}/dashboard/employees/${employeeId}`;

      const res = await fetch(
        `${skyWireEndpoint.replace(/\/$/, "")}/api/v1/connect/onboard`,
        {
          method:  "POST",
          headers: {
            "Content-Type":  "application/json",
            "Authorization": `Bearer ${skyWireApiKey}`,
          },
          body: JSON.stringify({
            employeeId,
            name:  employeeName,
            email: employeeEmail ?? undefined,
            returnUrl,
            refreshUrl,
            ...(stripeAccountId ? { stripeAccountId } : {}),
          }),
        },
      );

      const data = await res.json();
      if (!res.ok || !data.onboardingUrl) {
        setError(data.error ?? "Failed to generate Stripe onboarding link.");
        return;
      }

      // Redirect admin (or employee) to Stripe Express onboarding
      window.location.href = data.onboardingUrl;
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="panel"
      style={{ marginTop: 24 }}
    >
      <div className="panel-head">
        <h3>Direct deposit via Stripe</h3>
      </div>
      <div className="panel-body">
        {status === "active" ? (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ color: statusInfo.color, fontWeight: 600, fontSize: "0.9rem" }}>
              {statusInfo.label}
            </span>
            <span style={{ color: "var(--ink-soft)", fontSize: "0.8rem" }}>
              {stripeAccountId}
            </span>
          </div>
        ) : (
          <>
            <p style={{ color: "var(--ink-soft)", fontSize: "0.88rem", marginBottom: 12, lineHeight: 1.6 }}>
              {status === "pending" ? (
                <>
                  {employeeName} has started Stripe onboarding but hasn't completed it yet.
                  Send them the link again so they can finish connecting their bank account.
                  Once active, future payroll runs will credit their bank account automatically —
                  no CPA EFT file needed.
                </>
              ) : (
                <>
                  Set up instant payroll deposits for {employeeName} via Stripe.
                  They'll complete a short onboarding (2–3 min) to connect their bank account.
                  Once active, payroll credits arrive the same business day instead of
                  waiting for the CPA EFT file (T+1 to T+3).
                </>
              )}
            </p>

            {status !== "not_started" && (
              <div style={{
                display: "inline-flex", alignItems: "center", gap: 6,
                padding: "4px 10px", borderRadius: 20,
                background: "color-mix(in srgb, #f59e0b 12%, transparent)",
                color: statusInfo.color,
                fontSize: "0.8rem", fontWeight: 600, marginBottom: 12,
              }}>
                {statusInfo.label}
              </div>
            )}

            {error && (
              <p style={{ color: "var(--critical)", fontSize: "0.85rem", marginBottom: 10 }}>
                {error}
              </p>
            )}

            <button
              onClick={handleSetupStripe}
              disabled={loading}
              style={{
                padding: "8px 18px",
                background: loading ? "var(--paper-sunken)" : "var(--brand)",
                color:      loading ? "var(--ink-soft)" : "#fff",
                border:     "none",
                borderRadius: "var(--radius)",
                fontWeight: 600,
                fontSize: "0.88rem",
                cursor: loading ? "default" : "pointer",
              }}
            >
              {loading
                ? "Opening Stripe…"
                : status === "pending"
                ? "Resend onboarding link →"
                : "Set up Stripe payouts →"}
            </button>

            <p style={{ color: "var(--ink-soft)", fontSize: "0.78rem", marginTop: 10 }}>
              Powered by{" "}
              <a
                href="https://stripe.com/connect"
                target="_blank"
                rel="noreferrer"
                style={{ color: "var(--brand-strong)" }}
              >
                Stripe Connect
              </a>
              {" "}· Pending RBC Edge provisioning for native Interac EFT
            </p>
          </>
        )}
      </div>
    </div>
  );
}
