import { NextRequest, NextResponse } from "next/server";
import { requireCurrentOrg } from "../../../../lib/dal";
import { createClient } from "../../../../lib/supabase/server";
import { stripe } from "../../../../lib/stripe";

export async function POST(req: NextRequest) {
  try {
    const org = await requireCurrentOrg();
    if (org.role !== "owner") {
      return NextResponse.json({ error: "Only the owner can manage billing." }, { status: 403 });
    }

    const { returnUrl } = (await req.json()) as { returnUrl: string };
    const supabase = await createClient();

    const { data: orgRow } = await supabase
      .from("organizations")
      .select("stripe_customer_id")
      .eq("id", org.organizationId)
      .single();

    const customerId = (orgRow as any)?.stripe_customer_id;
    if (!customerId) {
      return NextResponse.json({ error: "No billing account found. Please subscribe first." }, { status: 400 });
    }

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
    });

    return NextResponse.json({ url: session.url });
  } catch (err: any) {
    console.error("[billing/portal]", err);
    return NextResponse.json({ error: err.message ?? "Failed to open billing portal." }, { status: 500 });
  }
}
