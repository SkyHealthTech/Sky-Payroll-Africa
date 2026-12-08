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

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: userErr } = await supabase.auth.getUser();
  if (userErr || !user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const body = await req.json();
  const action = body.action as "pause" | "resume";
  if (action !== "pause" && action !== "resume") {
    return NextResponse.json({ error: "action must be 'pause' or 'resume'" }, { status: 400 });
  }

  const db = admin();

  // Find the user's org (owner only can pause)
  const { data: membership } = await db
    .from("memberships")
    .select("organization_id, role")
    .eq("user_id", user.id)
    .eq("role", "owner")
    .limit(1)
    .maybeSingle();

  if (!membership) {
    return NextResponse.json({ error: "Only organization owners can pause the subscription." }, { status: 403 });
  }

  const { data: org } = await db
    .from("organizations")
    .select("stripe_subscription_id, plan_status")
    .eq("id", membership.organization_id)
    .maybeSingle();

  if (!org?.stripe_subscription_id) {
    return NextResponse.json({ error: "No active subscription found." }, { status: 400 });
  }

  if (action === "pause" && org.plan_status === "paused") {
    return NextResponse.json({ error: "Subscription is already paused." }, { status: 400 });
  }
  if (action === "resume" && org.plan_status !== "paused") {
    return NextResponse.json({ error: "Subscription is not paused." }, { status: 400 });
  }

  try {
    if (action === "pause") {
      // Pause collection — void unpaid invoices while paused
      await stripe.subscriptions.update(org.stripe_subscription_id, {
        pause_collection: { behavior: "void" },
      });
      await db
        .from("organizations")
        .update({ plan_status: "paused" })
        .eq("id", membership.organization_id);
    } else {
      // Resume — clear pause_collection
      await stripe.subscriptions.update(org.stripe_subscription_id, {
        pause_collection: "",
      } as any);
      await db
        .from("organizations")
        .update({ plan_status: "active" })
        .eq("id", membership.organization_id);
    }
  } catch (err: any) {
    console.error("[pause]", err);
    return NextResponse.json({ error: err.message ?? "Stripe error" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, status: action === "pause" ? "paused" : "active" });
}
