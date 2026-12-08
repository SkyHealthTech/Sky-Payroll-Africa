import { NextRequest, NextResponse } from "next/server";
import { stripe } from "../../../../lib/stripe";
import { createClient } from "../../../../lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

function admin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

// POST /api/billing/redeem — apply a Stripe promotion code to the current subscription
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userErr } = await supabase.auth.getUser();
  if (userErr || !user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const body = await req.json();
  const code = (body.code as string | undefined)?.trim().toUpperCase();
  if (!code) {
    return NextResponse.json({ error: "Redemption code is required." }, { status: 400 });
  }

  const db = admin();

  // Get user's org (owner only)
  const { data: membership } = await db
    .from("memberships")
    .select("organization_id, role")
    .eq("user_id", user.id)
    .single();

  if (!membership || membership.role !== "owner") {
    return NextResponse.json({ error: "Only the account owner can redeem codes." }, { status: 403 });
  }

  const { data: org } = await db
    .from("organizations")
    .select("stripe_subscription_id")
    .eq("id", membership.organization_id)
    .single();

  if (!org?.stripe_subscription_id) {
    return NextResponse.json({ error: "No active subscription found. Please choose a plan first." }, { status: 400 });
  }

  // Look up the promotion code in Stripe
  const promoCodes = await stripe.promotionCodes.list({ code, active: true, limit: 1 });
  if (!promoCodes.data.length) {
    return NextResponse.json({ error: "Invalid or expired redemption code." }, { status: 404 });
  }

  const promoCode = promoCodes.data[0];

  // Apply to the subscription
  try {
    await stripe.subscriptions.update(org.stripe_subscription_id, {
      promotion_code: promoCode.id,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to apply code.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  return NextResponse.json({ ok: true, message: "Code applied successfully." });
}
