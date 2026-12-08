import { NextRequest, NextResponse } from "next/server";
import { requireCurrentOrg } from "../../../../lib/dal";
import { createClient } from "../../../../lib/supabase/server";
import { stripe, getPriceId, type PlanId, type BillingInterval } from "../../../../lib/stripe";

export async function POST(req: NextRequest) {
  try {
    const org = await requireCurrentOrg();
    if (org.role !== "owner") {
      return NextResponse.json({ error: "Only the owner can manage billing." }, { status: 403 });
    }

    const { planId, billing = "monthly", successUrl, cancelUrl } = (await req.json()) as {
      planId: PlanId;
      billing?: BillingInterval;
      successUrl: string;
      cancelUrl: string;
    };

    const priceId = getPriceId(planId, billing);
    const supabase = await createClient();

    // Load current org row for email + existing customer id
    const { data: orgRow } = await supabase
      .from("organizations")
      .select("stripe_customer_id, name")
      .eq("id", org.organizationId)
      .single();

    // Look up authenticated user's email for Stripe customer
    const { data: { user } } = await supabase.auth.getUser();
    const email = user?.email;

    // Reuse existing Stripe customer or create one
    let customerId: string = (orgRow as any)?.stripe_customer_id ?? "";
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: email ?? undefined,
        name: (orgRow as any)?.name ?? org.organizationName,
        metadata: { organization_id: org.organizationId },
      });
      customerId = customer.id;
      // Persist immediately so we don't create duplicates on retries
      await supabase
        .from("organizations")
        .update({ stripe_customer_id: customerId })
        .eq("id", org.organizationId);
    }

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      currency: "cad",
      subscription_data: {
        // New subscriptions get a full 30-day free trial. The 5-day local
        // preview applies only before a subscription is initiated.
        trial_period_days: 30,
        metadata: { organization_id: org.organizationId, plan: planId },
      },
      metadata: { organization_id: org.organizationId, plan: planId },
      allow_promotion_codes: true,
      billing_address_collection: "auto",
    });

    return NextResponse.json({ url: session.url });
  } catch (err: any) {
    console.error("[billing/checkout]", err);
    return NextResponse.json({ error: err.message ?? "Failed to create checkout session." }, { status: 500 });
  }
}
