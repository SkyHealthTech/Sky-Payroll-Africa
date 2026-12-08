"use client";

import { useState } from "react";
import { createClient } from "../../lib/supabase/client";
import { AuthArtPanel } from "../auth-art-panel";

const CALLBACK = process.env.NEXT_PUBLIC_SITE_URL
  ? `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback`
  : typeof window !== "undefined"
  ? `${window.location.origin}/auth/callback`
  : "";

export default function ForgotPasswordPage() {
  const [email, setEmail]       = useState("");
  const [sent, setSent]         = useState(false);
  const [error, setError]       = useState("");
  const [loading, setLoading]   = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const supabase = createClient();
    const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${CALLBACK}?next=/reset-password`,
    });
    setLoading(false);
    if (err) {
      setError(err.message);
    } else {
      setSent(true);
    }
  }

  return (
    <div className="auth-shell">
      <AuthArtPanel />
      <div className="auth-form-panel">
        <div className="auth-card">

          {/* Mobile brand */}
          <div className="auth-card-brand">
            <img src="/icon-payroll-192.png" alt="" className="auth-card-mark" width={38} height={38} />
            <div>
              <div className="auth-card-name">Sky Payroll</div>
              <div className="auth-card-tagline">Give to Caesar. Give to Paul.</div>
            </div>
          </div>

          <div style={{ marginBottom: "1.25rem" }}>
            <h1 className="auth-card-title">Reset your password</h1>
            <p className="auth-sub" style={{ marginBottom: 0 }}>
              {sent
                ? "Check your email for a reset link."
                : "Enter your email and we'll send you a link to reset your password."}
            </p>
          </div>

          <div className="auth-card-inner">
            {sent ? (
              <div style={{ textAlign: "center", padding: "1rem 0" }}>
                <p style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>✉️</p>
                <p style={{ fontSize: "0.875rem", opacity: 0.8 }}>
                  A reset link has been sent to <strong>{email}</strong>.
                  Check your inbox (and spam folder).
                </p>
                <a
                  href="/login"
                  style={{
                    display: "inline-block",
                    marginTop: "1.25rem",
                    fontSize: "0.85rem",
                    color: "var(--gold-strong)",
                    textDecoration: "none",
                  }}
                >
                  ← Back to login
                </a>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="auth-form">
                <label htmlFor="email">Email address</label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                {error && <p className="auth-error">{error}</p>}
                <button type="submit" disabled={loading} className="btn-primary">
                  {loading ? "Sending…" : "Send reset link"}
                </button>
                <div style={{ textAlign: "center", marginTop: "0.75rem" }}>
                  <a
                    href="/login"
                    style={{ fontSize: "0.8rem", color: "var(--gold-strong)", textDecoration: "none", opacity: 0.85 }}
                  >
                    ← Back to login
                  </a>
                </div>
              </form>
            )}
          </div>

          <p className="auth-card-security">
            🔒 Encrypted · Canadian data residency · PIPEDA compliant
          </p>
        </div>
      </div>
    </div>
  );
}
