"use client";

import { use, useActionState } from "react";
import Link from "next/link";
import { signup, type AuthFormState } from "../../lib/actions/auth";
import { PasswordField } from "../password-field";
import { GoogleButton } from "../google-button";
import { AuthArtPanel } from "../auth-art-panel";
import { AuthTabSwitcher } from "../auth-tab-switcher";

const initialState: AuthFormState = {};

export default function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; ref?: string }>;
}) {
  const [state, formAction, pending] = useActionState(signup, initialState);
  const params = use(searchParams);
  // Preserve ?ref=CODE through signup → email confirmation → onboarding
  const refCode = (params.ref ?? "").trim().toUpperCase() || undefined;
  const nextBase = params.next?.startsWith("/") ? params.next : "/onboarding";
  const next = refCode
    ? `${nextBase}${nextBase.includes("?") ? "&" : "?"}ref=${refCode}`
    : (params.next?.startsWith("/") ? params.next : undefined);

  return (
    <div className="auth-shell">
      <AuthArtPanel />
      <div className="auth-form-panel">
        <div className="auth-card">

          {/* Mobile-only brand */}
          <div className="auth-card-brand">
            <img src="/icon-payroll-192.png" alt="" className="auth-card-mark" width={38} height={38} />
            <div>
              <div className="auth-card-name">Sky Payroll</div>
              <div className="auth-card-tagline">Give to Caesar. Give to Paul.</div>
            </div>
          </div>

          {/* Title + subtitle — outside the card */}
          <div style={{ marginBottom: "1.25rem" }}>
            <h1 className="auth-card-title">Create your account</h1>
            <p className="auth-sub" style={{ marginBottom: 0 }}>
              {next
                ? "Create an account to accept your invitation."
                : "5-day free preview · then a 30-day free trial when you choose a plan · No credit card required."}
            </p>
          </div>

          {/* Form card */}
          <div className="auth-card-inner">
            <AuthTabSwitcher active="signup" next={next} />

            <GoogleButton next={next} />

            <div className="auth-divider">
              <span>or</span>
            </div>

            <form action={formAction} className="auth-form">
              {next && <input type="hidden" name="next" value={next} />}

              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" required autoComplete="email" />

              <label htmlFor="password">Password</label>
              <PasswordField id="password" name="password" required minLength={8} autoComplete="new-password" />
              <p className="auth-hint">At least 8 characters.</p>

              <label htmlFor="confirm_password">Confirm password</label>
              <PasswordField id="confirm_password" name="confirm_password" required minLength={8} autoComplete="new-password" />

              {state?.error && <p className="auth-error">{state.error}</p>}

              <button type="submit" disabled={pending} className="btn-primary">
                {pending ? "Creating account…" : "Sign up"}
              </button>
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
