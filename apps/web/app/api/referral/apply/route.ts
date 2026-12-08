/**
 * POST /api/referral/apply
 *
 * Called after a new organization is created (e.g. in the onboarding flow)
 * when a ?ref=CODE param was present during signup.
 *
 * Records the referral in the `referrals` table and marks the new org
 * with `referred_by`. The actual Stripe credit is applied by the Stripe
 * webhook when the referred org converts from trial to a paid subscription.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

function adminClient() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const referralCode: string  = (body.referralCode ?? "").trim().toUpperCase();
  const referredOrgId: string = body.referredOrgId ?? "";

  if (!referralCode || !referredOrgId) {
    return NextResponse.json(
      { error: "Missing referralCode or referredOrgId" },
      { status: 400 }
    );
  }

  const admin = adminClient();

  // Look up referrer org
  const { data: referrer } = await admin
    .from("organizations")
    .select("id, name")
    .eq("referral_code", referralCode)
    .maybeSingle();

  if (!referrer) {
    return NextResponse.json({ error: "Referral code not found" }, { status: 404 });
  }

  // Prevent self-referral
  if (referrer.id === referredOrgId) {
    return NextResponse.json({ error: "Self-referral not allowed" }, { status: 400 });
  }

  // Mark the referred org with referred_by
  await admin
    .from("organizations")
    .update({ referred_by: referrer.id })
    .eq("id", referredOrgId);

  // Insert referral record (idempotent — unique on referred_org_id)
  const { error: insertErr } = await admin
    .from("referrals")
    .upsert(
      {
        referrer_org_id: referrer.id,
        referred_org_id: referredOrgId,
        referral_code:   referralCode,
        status:          "pending",
      },
      { onConflict: "referred_org_id" }
    );

  if (insertErr) {
    console.error("[referral/apply] insert error:", insertErr);
    // Non-fatal — don't block onboarding
  }

  return NextResponse.json({ ok: true, referrerName: referrer.name });
}
