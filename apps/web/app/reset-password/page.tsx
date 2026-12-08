"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import { AuthArtPanel } from "../auth-art-panel";

export default function ResetPasswordPage() {
  const router  = useRouter();
  const [password,  setPassword]  = useState("");
  const [confirm,   setConfirm]   = useState("");
  const [error,     setError]     = useState("");
  const [success,   setSuccess]   = useState(false);
  const [loading,   setLoading]   = useState(false);
  const [ready,     setReady]     = useState(false);

  useEffect(() => {
    // Supabase sets the recovery session via URL hash on page load.
    // getSession() captures it so updateUser() can proceed.
    const supabase = createClient();
    supabase.auth.getSession().then(() => setReady(true));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { error: err } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (err) {
      setError(err.message);
    } else {
      setSuccess(true);
      setTimeout(() => router.replace("/dashboard"), 2000);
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
            <h1 className="auth-card-title">Set a new password</h1>
            <p className="auth-sub" style={{ marginBottom: 0 }}>
              {success ? "Password updated — redirecting…" : "Choose a strong password for your account."}
            </p>
          </div>

          <div className="auth-card-inner">
            {success ? (
              <div style={{ textAlign: "center", padding: "1rem 0" }}>
                <p style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>✅</p>
                <p style={{ fontSize: "0.875rem", opacity: 0.8 }}>
                  Your password has been updated. Taking you to the dashboard…
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="auth-form">
                <label htmlFor="password">New password</label>
                <input
                  id="password"
                  type="password"
                  required
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />

                <label htmlFor="confirm">Confirm password</label>
                <input
                  id="confirm"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />

                {error && <p className="auth-error">{error}</p>}

                <button
                  type="submit"
                  disabled={loading || !ready}
                  className="btn-primary"
                >
                  {loading ? "Saving…" : "Update password"}
                </button>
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
