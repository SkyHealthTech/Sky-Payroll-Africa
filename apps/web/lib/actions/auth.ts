"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "../supabase/server";

async function siteOrigin(): Promise<string> {
  const hdrs = await headers();
  const host = hdrs.get("host");
  const proto = hdrs.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : "http://localhost:3000";
}

/** Validate that a `next` redirect is safe (must be same-origin, starts with /). */
function safeNext(raw: FormDataEntryValue | null): string | undefined {
  if (!raw) return undefined;
  const s = String(raw).trim();
  return s.startsWith("/") ? s : undefined;
}

export interface AuthFormState {
  error?: string;
  /** Preserved so the email field isn't cleared on a failed login attempt. */
  email?: string;
}

export async function login(
  _prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));

  if (!email || !password) {
    return { error: "Enter both an email and a password.", email };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: "That email and password don't match an account.", email };
  }

  redirect(next ?? "/dashboard");
}

export async function signup(
  _prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirm_password") ?? "");
  const next = safeNext(formData.get("next"));

  if (!email || !password) {
    return { error: "Enter both an email and a password." };
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }
  if (password !== confirmPassword) {
    return { error: "Those passwords don't match — check both fields and try again." };
  }

  const supabase = await createClient();

  // ── Fast path: admin client creates the user with email pre-confirmed ──
  // This skips SMTP entirely and gets the user in immediately.
  // Requires SUPABASE_SERVICE_ROLE_KEY in your Vercel env vars.
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { createAdminClient } = await import("../supabase/admin");
    const admin = createAdminClient();

    const { error: adminErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true, // skip the confirmation step
    });

    if (adminErr) {
      const msg = adminErr.message.toLowerCase();
      if (msg.includes("already registered") || msg.includes("already exists")) {
        return { error: "An account with that email already exists. Try logging in instead." };
      }
      // Admin path failed for an unexpected reason — fall through to
      // regular signUp below and let Supabase decide what to do.
    } else {
      // User created & confirmed — sign them in right now
      const { error: loginErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (loginErr) {
        // Rare — account was made but session creation failed
        redirect("/login");
      }
      redirect(next ?? "/onboarding");
    }
  }

  // ── Fallback path: regular signUp (requires SMTP / Supabase email) ──
  // If a `next` URL is set, wire it through the email confirmation redirect
  // so the employee lands on the right page after clicking the link.
  const origin = await siteOrigin();
  const emailRedirectTo = next
    ? `${origin}/auth/callback?next=${encodeURIComponent(next)}`
    : `${origin}/auth/callback`;

  const { error, data } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo },
  });

  if (error) {
    // Give actionable guidance when email delivery isn't set up
    const msg = error.message.toLowerCase();
    if (msg.includes("email") || msg.includes("smtp") || msg.includes("mail")) {
      return {
        error:
          "Couldn't send a confirmation email. To fix this, add SUPABASE_SERVICE_ROLE_KEY to your Vercel env vars, or disable email confirmation in your Supabase Auth settings.",
      };
    }
    return { error: error.message };
  }

  // Email confirmation required — no session yet
  if (!data.session) {
    redirect("/login?confirmEmail=1");
  }

  redirect(next ?? "/onboarding");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/**
 * Kicks off Supabase's Google OAuth flow. Does nothing until the Google
 * provider is enabled in Supabase Auth settings (Dashboard > Auth > Providers).
 *
 * Accepts an optional FormData with a `next` field so the post-auth redirect
 * can honour invite-flow URLs like /join?token=<hex>.
 */
export async function loginWithGoogle(formData?: FormData) {
  const supabase = await createClient();
  const origin = await siteOrigin();

  const next = formData ? safeNext(formData.get("next")) : undefined;
  const callbackUrl = next
    ? `${origin}/auth/callback?next=${encodeURIComponent(next)}`
    : `${origin}/auth/callback`;

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl },
  });

  if (error || !data?.url) {
    redirect("/login?oauthError=1");
  }

  redirect(data.url);
}
