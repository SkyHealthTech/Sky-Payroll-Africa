import { NextResponse } from "next/server";
import Stripe from "stripe";
import { requireCurrentOrg } from "../../../../lib/dal";
import { createClient } from "../../../../lib/supabase/server";
import { stripe } from "../../../../lib/stripe";
import { encryptField } from "../../../../lib/crypto/field-encryption";

function mapStatus(status: Stripe.Subscription.Status): string {
  switch (status) {
    case "trialing": return "trialing";
    case "active": return "active";
    case "past_due": return "past_due";
    case "canceled":
    case "unpaid": return "cancelled";
    case "paused": return "paused";
    default: return "active";
  }
}

/** Reconcile the app's org row with the live Stripe subscription. */
export async function POST() {
  const org = await requireCurrentOrg();
  if (org.role !== "owner") {
    return NextResponse.json({ error: "Only the owner can sync billing." }, { status: 403 });
  }

  const supabase = await createClient();
  const { data: orgRow } = await supabase
    .from("organizations")
    .select("id, plan, stripe_customer_id, stripe_subscription_id, eft_institution, eft_transit, eft_account, cra_payroll_account")
    .eq("id", org.organizationId)
    .maybeSingle();

  let customerId = (orgRow as any)?.stripe_customer_id as string | null;
  if (!customerId) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.email) {
      const customers = await stripe.customers.list({ email: user.email, limit: 10 });
      const match = customers.data.find(c => c.metadata?.organization_id === org.organizationId)
        ?? customers.data[0];
      customerId = match?.id ?? null;
    }
  }
  if (!customerId) {
    return NextResponse.json({ error: "No Stripe customer is linked to this organization yet." }, { status: 404 });
  }

  const subscriptions = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 10 });
  const sub = subscriptions.data.find(s => ["active", "trialing", "past_due", "paused"].includes(s.status))
    ?? subscriptions.data[0];

  if (!sub) {
    await supabase.from("organizations").update({ plan_status: "cancelled", stripe_subscription_id: null }).eq("id", org.organizationId);
    return NextResponse.json({ status: "cancelled", message: "No Stripe subscription found; marked cancelled." });
  }

  const plan = (sub.metadata?.plan as string | undefined) ?? (orgRow as any)?.plan ?? "starter";

  // Legacy rows contain plaintext EFT/CRA values. The NOT VALID encryption
  // checks are still evaluated on UPDATE, so re-encrypt these legacy values in
  // the same update that changes the billing columns.
  const legacy: Record<string, string | null> = {};
  for (const field of ["eft_institution", "eft_transit", "eft_account", "cra_payroll_account"] as const) {
    const value = (orgRow as any)?.[field] as string | null | undefined;
    if (value && !value.startsWith("v1:")) {
      legacy[field] = encryptField(value);
    }
  }

  const update = {
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.id,
    plan,
    plan_status: mapStatus(sub.status),
    trial_ends_at: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
    ...legacy,
  };
  const { error } = await supabase.from("organizations").update(update).eq("id", org.organizationId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, status: update.plan_status, plan, subscriptionId: sub.id });
}
