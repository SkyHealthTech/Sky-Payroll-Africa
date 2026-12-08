"use client";

import { useState, useEffect } from "react";

const APP_URL =
  typeof window !== "undefined"
    ? window.location.origin
    : "https://payroll.skyhealthtech.ca";

export function ReferralCard() {
  const [code, setCode]         = useState<string | null>(null);
  const [loading, setLoading]   = useState(true);
  const [copied, setCopied]     = useState(false);
  const [error, setError]       = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/referral/code")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.code) setCode(d.code);
        else setError("Could not load referral code.");
      })
      .catch(() => setError("Network error."))
      .finally(() => setLoading(false));
  }, []);

  const referralUrl = code
    ? `${APP_URL}/signup?ref=${code}`
    : null;

  async function copy() {
    if (!referralUrl) return;
    await navigator.clipboard.writeText(referralUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }

  return (
    <div>
      <p style={{ fontSize: "0.92rem", color: "var(--ink-soft)", marginBottom: 16, lineHeight: 1.6 }}>
        Know a business owner who&apos;d benefit from Sky Payroll? Share your referral link — when
        they sign up, <strong>you both get an extra 30 days free</strong> — on top of the standard trial.
        No limits on how many people you refer.
      </p>

      {/* How it works */}
      <div style={{
        background: "var(--paper-sunken)",
        border: "1px solid var(--line)",
        borderRadius: "var(--radius)",
        padding: "14px 18px",
        marginBottom: 20,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}>
        {[
          { n: 1, t: "Share your unique link with a colleague or friend." },
          { n: 2, t: "They sign up and start a paid Sky Payroll subscription." },
          { n: 3, t: "You both get 30 extra free days — added to your trial automatically when they sign up." },
        ].map(({ n, t }) => (
          <div key={n} style={{ display: "flex", gap: 12, alignItems: "flex-start", fontSize: "0.88rem", color: "var(--ink-soft)" }}>
            <span style={{
              flexShrink: 0,
              width: 22, height: 22,
              borderRadius: "50%",
              background: "linear-gradient(135deg, var(--brand), var(--brand-strong))",
              color: "#fff",
              fontWeight: 700,
              fontSize: "0.72rem",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>{n}</span>
            <span style={{ lineHeight: 1.55 }}>{t}</span>
          </div>
        ))}
      </div>

      {/* Link display + copy */}
      {loading ? (
        <div style={{ fontSize: "0.88rem", color: "var(--ink-faint)" }}>Loading your referral link…</div>
      ) : error ? (
        <div style={{ fontSize: "0.88rem", color: "var(--error)" }}>{error}</div>
      ) : (
        <div>
          <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, color: "var(--ink-soft)", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Your referral link
          </label>
          <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
            <div style={{
              flex: 1,
              background: "var(--paper-sunken)",
              border: "1px solid var(--line)",
              borderRadius: "var(--radius)",
              padding: "10px 14px",
              fontSize: "0.85rem",
              color: "var(--ink)",
              fontFamily: "monospace",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}>
              {referralUrl}
            </div>
            <button
              type="button"
              onClick={copy}
              style={{
                flexShrink: 0,
                padding: "0 18px",
                background: copied
                  ? "var(--success, var(--success))"
                  : "linear-gradient(135deg, var(--brand), var(--brand-strong))",
                color: "#fff",
                border: "none",
                borderRadius: "var(--radius)",
                fontWeight: 600,
                fontSize: "0.88rem",
                cursor: "pointer",
                whiteSpace: "nowrap",
                transition: "background 0.2s",
              }}
            >
              {copied ? "✓ Copied" : "Copy link"}
            </button>
          </div>
          <p style={{ fontSize: "0.78rem", color: "var(--ink-faint)", marginTop: 8 }}>
            Your code: <strong style={{ letterSpacing: "0.08em", color: "var(--ink-soft)" }}>{code}</strong>
          </p>
        </div>
      )}
    </div>
  );
}
