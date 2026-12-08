import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/server";
import { redeemInvite } from "../../lib/actions/invites";

/**
 * Public invite landing page.
 *
 * Flow:
 *   1. Employer generates a link: /join?token=<hex>
 *   2. Employee opens the link.
 *      a. If already logged in → redeem immediately → /dashboard
 *      b. If not logged in    → show invite card with Create / Log in CTAs
 *         that carry ?next=/join?token=<hex> so auth redirects back here.
 *   3. After auth, employee arrives here again, now with a session → redeem → /dashboard
 */
export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  if (!token) redirect("/login");

  const supabase = await createClient();

  // Look up the invite — public SELECT policy means this works without auth.
  const { data: invite } = await supabase
    .from("organization_invites")
    .select(`id, role, expires_at, used_at, employee_id, organizations ( name ), employees ( email )`)
    .eq("token", token)
    .single();

  if (!invite) {
    return (
      <InviteErrorPage message="This invite link is invalid or has been revoked." />
    );
  }
  if (invite.used_at) {
    return (
      <InviteErrorPage message="This invite has already been used. If you think this is a mistake, ask your employer to send a new link." />
    );
  }
  if (new Date(invite.expires_at) < new Date()) {
    return (
      <InviteErrorPage message="This invite link has expired (invites are valid for 7 days). Ask your employer to send a new one." />
    );
  }

  // Check session
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Supabase returns relational joins as arrays; unwrap to a single row.
  const orgRaw = invite.organizations;
  const org = (Array.isArray(orgRaw) ? orgRaw[0] : orgRaw) as { name: string } | null;
  const orgName = org?.name ?? "your employer";

  // Get the invited employee's email (used to guard against wrong-account redemption).
  const empRaw = (invite as any).employees;
  const emp = (Array.isArray(empRaw) ? empRaw[0] : empRaw) as { email?: string | null } | null;
  const intendedEmail = emp?.email ?? null;

  if (user) {
    // Guard: if the invite was sent to a specific email and a *different* user is
    // currently signed in (e.g. a co-worker's account on a shared office computer),
    // refuse to redeem and show a clear warning instead of silently hijacking the link.
    if (
      intendedEmail &&
      user.email?.toLowerCase() !== intendedEmail.toLowerCase()
    ) {
      return (
        <WrongAccountPage
          currentEmail={user.email ?? "another account"}
          intendedEmail={intendedEmail}
          orgName={orgName}
          token={token}
        />
      );
    }

    // Right account (or no email to compare against) — redeem and send to portal.
    const result = await redeemInvite(token);
    if (result.error) {
      return <InviteErrorPage message={result.error} />;
    }
    redirect(invite.role === "employee" ? "/employee" : "/dashboard");
  }

  // Not logged in — show the invite card.
  const nextUrl = encodeURIComponent(`/join?token=${token}`);

  return (
    <div className="auth-shell">
      <div className="auth-form-panel" style={{ margin: "auto" }}>
        <div className="auth-card">
          {/* Brand mark */}
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 20 }}>
            <span
              style={{
                width: 56,
                height: 56,
                borderRadius: "50%",
                background:
                  "radial-gradient(circle at 32% 28%, #c8912f, #8a4b26 65%, #5e3116 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#fff",
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: "1.2rem",
                boxShadow: "0 2px 10px rgba(43,27,16,0.30)",
              }}
            >
              SP
            </span>
          </div>

          <h1 style={{ textAlign: "center", marginBottom: 8 }}>You&apos;re invited</h1>

          <p
            className="auth-sub"
            style={{ textAlign: "center", marginBottom: 4 }}
          >
            <strong>{orgName}</strong> has invited you to join{" "}
            <strong>Sky Payroll</strong> as an{" "}
            <strong>{invite.role}</strong>.
          </p>
          <p
            style={{
              textAlign: "center",
              fontSize: "0.85rem",
              color: "var(--ink-soft)",
              marginBottom: 28,
            }}
          >
            Create a free account or log in to accept.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Link
              href={`/signup?next=${nextUrl}`}
              className="btn-primary"
              style={{
                textAlign: "center",
                textDecoration: "none",
                display: "block",
              }}
            >
              Create account
            </Link>
            <Link
              href={`/login?next=${nextUrl}`}
              className="btn-ghost"
              style={{
                textAlign: "center",
                textDecoration: "none",
                display: "block",
              }}
            >
              I already have an account
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function WrongAccountPage({
  currentEmail,
  intendedEmail,
  orgName,
  token,
}: {
  currentEmail: string;
  intendedEmail: string;
  orgName: string;
  token: string;
}) {
  // Server action: sign out the wrong account, then come back to this invite.
  async function signOutAndReturn() {
    "use server";
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "local" });
    redirect(`/join?token=${token}`);
  }

  return (
    <div className="auth-shell">
      <div className="auth-form-panel" style={{ margin: "auto" }}>
        <div className="auth-card">
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 20 }}>
            <span
              style={{
                width: 56,
                height: 56,
                borderRadius: "50%",
                background:
                  "radial-gradient(circle at 32% 28%, #c8912f, #8a4b26 65%, #5e3116 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#fff",
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: "1.2rem",
                boxShadow: "0 2px 10px rgba(43,27,16,0.30)",
              }}
            >
              SP
            </span>
          </div>

          <h1 style={{ textAlign: "center", marginBottom: 8 }}>Wrong account</h1>

          <p className="auth-sub" style={{ textAlign: "center", marginBottom: 16 }}>
            This invite from <strong>{orgName}</strong> was sent to{" "}
            <strong>{intendedEmail}</strong>, but you&apos;re currently signed in as{" "}
            <strong>{currentEmail}</strong>.
          </p>
          <p
            style={{
              textAlign: "center",
              fontSize: "0.85rem",
              color: "var(--ink-soft)",
              marginBottom: 28,
            }}
          >
            Sign out to use the right account, or open this link in a private/incognito window.
          </p>

          <form action={signOutAndReturn}>
            <button
              type="submit"
              className="btn-primary"
              style={{ width: "100%", marginBottom: 10 }}
            >
              Sign out &amp; use {intendedEmail}
            </button>
          </form>
          <Link
            href="/dashboard"
            className="btn-ghost"
            style={{
              textAlign: "center",
              textDecoration: "none",
              display: "block",
            }}
          >
            Stay signed in as {currentEmail}
          </Link>
        </div>
      </div>
    </div>
  );
}

function InviteErrorPage({ message }: { message: string }) {
  return (
    <div className="auth-shell">
      <div className="auth-form-panel" style={{ margin: "auto" }}>
        <div className="auth-card">
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 20 }}>
            <span
              style={{
                width: 48,
                height: 48,
                borderRadius: "50%",
                background:
                  "radial-gradient(circle at 32% 28%, #c8912f, #8a4b26 65%, #5e3116 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#fff",
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: "1rem",
              }}
            >
              SP
            </span>
          </div>
          <h1 style={{ textAlign: "center" }}>Invite not valid</h1>
          <p className="auth-error" style={{ textAlign: "center" }}>
            {message}
          </p>
          <Link
            href="/login"
            style={{
              display: "block",
              marginTop: 24,
              textAlign: "center",
              color: "var(--brand)",
              textDecoration: "none",
              fontWeight: 600,
            }}
          >
            Go to log in →
          </Link>
        </div>
      </div>
    </div>
  );
}
