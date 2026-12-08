"use client";

import { use, useActionState } from "react";
import { login, type AuthFormState } from "../../lib/actions/auth";
import { PasswordField } from "../password-field";
import { GoogleButton } from "../google-button";
import { AuthArtPanel } from "../auth-art-panel";
import { AuthTabSwitcher } from "../auth-tab-switcher";

const initialState: AuthFormState = {};

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    confirmEmail?: string;
    confirmError?: string;
    oauthError?: string;
    next?: string;
  }>;
}) {
  const [state, formAction, pending] = useActionState(login, initialState);
  const params = use(searchParams);
  const justSignedUp = params.confirmEmail === "1";
  const confirmError = params.confirmError === "1";
  const oauthError = params.oauthError === "1";
  const next = params.next?.startsWith("/") ? params.next : undefined;

  return (
    <div className="auth-shell">
      <AuthArtPanel />
      <div className="auth-form-panel">
        <div className="auth-card">

          {/* Mobile-only brand — art panel handles desktop */}
          <div className="auth-card-brand">
            <img src="/icon-payroll-192.png" alt="" className="auth-card-mark" width={38} height={38} />
            <div>
              <div className="auth-card-name">Sky Payroll</div>
              <div className="auth-card-tagline">Give to Caesar. Give to Paul.</div>
            </div>
          </div>

          {/* Title + subtitle — outside the card, like Sky Chamber */}
          <div style={{ marginBottom: "1.25rem" }}>
            <h1 className="auth-card-title">
              {next ? "Accept your invitation" : "Welcome back"}
            </h1>
            <p className="auth-sub" style={{ marginBottom: 0 }}>
              {next
                ? "Log in to join your team on Sky Payroll."
                : "Log in to run payroll for your team."}
            </p>
          </div>

          {/* Form card */}
          <div className="auth-card-inner">
            <AuthTabSwitcher active="signin" next={next} />

            {justSignedUp && (
              <p className="auth-notice" style={{ marginBottom: "1rem" }}>
                Check your email to confirm your account, then log in below.
              </p>
            )}
            {confirmError && (
              <p className="auth-error" style={{ marginBottom: "1rem" }}>
                That confirmation link is invalid or has expired. Try signing up again, or log in below if you already confirmed.
              </p>
            )}
            {oauthError && (
              <p className="auth-error" style={{ marginBottom: "1rem" }}>
                Google sign-in isn&apos;t turned on for this account yet — log in with your password below.
              </p>
            )}

            <GoogleButton next={next} />

            <div className="auth-divider">
              <span>or</span>
            </div>

            <form action={formAction} className="auth-form">
              {next && <input type="hidden" name="next" value={next} />}

              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" required autoComplete="email" defaultValue={state?.email ?? ""} />

              <label htmlFor="password">Password</label>
              <PasswordField id="password" name="password" required autoComplete="current-password" />

              {state?.error && <p className="auth-error">{state.error}</p>}

              <button type="submit" disabled={pending} className="btn-primary">
                {pending ? "Logging in…" : "Log in"}
              </button>

              <div style={{ textAlign: "center", marginTop: "0.75rem" }}>
                <a href="/forgot-password" style={{ fontSize: "0.8rem", color: "var(--gold-strong)", textDecoration: "none", opacity: 0.85 }}>
                  Forgot password?
                </a>
              </div>
            </form>

          </div>

          {/* Security footer */}
          <p className="auth-card-security">
            🔒 Encrypted · Canadian data residency · PIPEDA compliant
          </p>
        </div>
      </div>
    </div>
  );
}
