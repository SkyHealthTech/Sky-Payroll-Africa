import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createClient } from "../../../lib/supabase/server";
import { createAdminClient } from "../../../lib/supabase/admin";
import { sendSignupNotification, sendPreviewWelcomeEmail } from "../../../lib/email";

/**
 * Landing spot for Supabase's redirect-based auth flows.
 *
 * Two link shapes:
 *   • ?token_hash=…&type=magiclink — Chamber's /api/sso/payroll handoff. This is
 *     the important one for the "one Chamber account" model: the user is
 *     verified here, then an organization is provisioned automatically if they
 *     have never used Payroll. No separate Payroll signup.
 *   • ?code=… — email confirmation / OAuth flows for direct Payroll signups.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const otpType = searchParams.get("type");
  const chamber = searchParams.get("chamber") === "1";
  const orgName = (searchParams.get("org_name") ?? "").trim();
  const next = searchParams.get("next");

  if (!code && !tokenHash) {
    return NextResponse.redirect(`${origin}/login?confirmError=1`);
  }

  const supabase = await createClient();

  if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: (otpType as "magiclink" | "email" | "signup" | "recovery" | "invite" | "email_change") || "magiclink",
    });
    if (error) {
      console.error("[auth/callback] verifyOtp failed", error.message);
      return NextResponse.redirect(`${origin}/login?confirmError=1`);
    }
  } else {
    const { error } = await supabase.auth.exchangeCodeForSession(code!);
    if (error) {
      console.error("[auth/callback] code exchange failed", error.message);
      return NextResponse.redirect(`${origin}/login?confirmError=1`);
    }
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/login?confirmError=1`);

  const admin = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase;

  // Existing Payroll membership: this is a returning user.
  const { data: membership } = await admin
    .from("memberships")
    .select("organization_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  // A Chamber-issued login with no Payroll membership is a first-time Payroll
  // user. Create the organization from the Chamber practice name instead of
  // sending them through a second signup.
  if (!membership && chamber) {
    const emailDomain = user.email?.split("@")[1]?.split(".")[0] ?? "";
    const name =
      orgName ||
      (typeof user.user_metadata?.practice_name === "string" ? user.user_metadata.practice_name : "") ||
      (emailDomain ? `${emailDomain.charAt(0).toUpperCase()}${emailDomain.slice(1)} Payroll` : "My Practice Payroll");

    const { data: created, error: createErr } = await supabase.rpc("create_organization", {
      org_name: name,
      org_default_province: "ON",
      org_pay_frequency: "biweekly",
    });

    if (createErr) {
      console.error("[auth/callback] auto-provision failed", createErr.message);
      return NextResponse.redirect(`${origin}/onboarding`);
    }

    const org = Array.isArray(created) ? created[0] : created;
    const organizationId = (org as { id?: string } | null)?.id;
    if (organizationId) {
      // Same 5-day preview as a directly-created org. The 30-day trial starts
      // only when the owner starts a subscription.
      const previewEndsAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
      await admin
        .from("organizations")
        .update({
          plan_status: "trialing",
          trial_ends_at: previewEndsAt,
        })
        .eq("id", organizationId);

      if (user.email) {
        const ownerName = (user.user_metadata?.full_name as string | undefined) || user.email.split("@")[0] || "there";
        const sent = await Promise.allSettled([
          sendPreviewWelcomeEmail({
            to: user.email,
            ownerName,
            orgName: name,
            previewEndsAt,
          }),
          sendSignupNotification(user.email, name),
        ]);
        for (const result of sent) {
          if (result.status === "rejected") {
            console.error("[auth/callback] signup email failed:", result.reason);
          }
        }
      }
    }

    return NextResponse.redirect(`${origin}/dashboard`);
  }

  // Existing membership or direct Payroll signup.
  if (!membership && !chamber) {
    // OAuth/direct signup has no organization yet: send them through setup
    // rather than dropping them on an empty dashboard.
    return NextResponse.redirect(`${origin}/onboarding`);
  }

  const destination = next && next.startsWith("/") ? next : "/dashboard";
  return NextResponse.redirect(`${origin}${destination}`);
}
