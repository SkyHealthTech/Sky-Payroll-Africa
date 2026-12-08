import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe } from "../../../../lib/stripe";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { sendWelcomeEmail, sendTrialEndingEmail } from "../../../../lib/email";
import { executeEmployeeDisbursement } from "../../../../lib/payroll-auto-disburse";

// Use service-role key — webhook runs outside user session context
function adminClient() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

const PLAN_META_KEY = "plan"; // set on subscription_data.metadata in checkout

/** Map Stripe subscription status to our plan_status values */
function mapStatus(stripeStatus: string): string {
  switch (stripeStatus) {
    case "trialing":  return "trialing";
    case "active":    return "active";
    case "past_due":  return "past_due";
    case "canceled":
    case "cancelled":
    case "unpaid":    return "cancelled";
    default:          return "active";
  }
}

/**
 * Look up the org owner's email + name from Supabase so we can send them
 * transactional emails. Uses the service-role client to read auth.users.
 */
async function getOrgOwner(
  supabase: ReturnType<typeof adminClient>,
  orgId: string
): Promise<{ email: string; name: string } | null> {
  // Find the membership row for the owner
  const { data: membership } = await supabase
    .from("memberships")
    .select("user_id")
    .eq("organization_id", orgId)
    .eq("role", "owner")
    .maybeSingle();

  if (!membership?.user_id) return null;

  // Get their email from auth.users via service role
  const { data: authUser } = await supabase.auth.admin.getUserById(membership.user_id);
  if (!authUser?.user?.email) return null;

  // Try to get display name from employees table (owner may have set one)
  const { data: emp } = await supabase
    .from("employees")
    .select("first_name, last_name")
    .eq("organization_id", orgId)
    .eq("user_id", membership.user_id)
    .maybeSingle();

  const name = emp
    ? `${emp.first_name} ${emp.last_name}`.trim()
    : (authUser.user.email.split("@")[0] ?? "there");

  return { email: authUser.user.email, name };
}

export async function POST(req: NextRequest) {
  const body = await req.text();
  const sig  = req.headers.get("stripe-signature") ?? "";
  const secret = process.env.STRIPE_WEBHOOK_SECRET_PAYROLL ?? process.env.STRIPE_WEBHOOK_SECRET!;

  let event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, secret);
  } catch (err: any) {
    console.error("[webhook] signature verification failed:", err.message);
    return new NextResponse(`Webhook Error: ${err.message}`, { status: 400 });
  }

  const supabase = adminClient();

  try {
    switch (event.type) {
      // ── Checkout completed → subscription created ─────────────────────────
      case "checkout.session.completed": {
        const session = event.data.object as any;
        if (session.mode !== "subscription") break;

        const subId = session.subscription;
        if (!subId) { console.warn("[webhook] checkout session has no subscription"); break; }

        // Fetch full subscription first — organization metadata lives on the
        // subscription, not reliably on the Checkout Session object.
        const sub = await stripe.subscriptions.retrieve(subId);
        const orgId  = session.metadata?.organization_id
                    ?? sub.metadata?.organization_id;
        const planId = session.metadata?.plan ?? sub.metadata?.plan ?? "starter";

        if (!orgId) { console.warn("[webhook] no org id in checkout session or subscription"); break; }

        await supabase.from("organizations").update({
          stripe_subscription_id: sub.id,
          plan:                   planId,
          plan_status:            mapStatus(sub.status),
          trial_ends_at:          sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
        }).eq("id", orgId);

        // Apply referral extension immediately at checkout (30 extra days for both orgs)
        try {
          await applyReferralExtension(supabase, orgId, sub);
        } catch (refErr) {
          console.error("[webhook] referral extension failed:", refErr);
        }

        // Send welcome email to the org owner + support notification
        try {
          const { data: orgRow } = await supabase
            .from("organizations")
            .select("name")
            .eq("id", orgId)
            .maybeSingle();

          const owner = await getOrgOwner(supabase, orgId);
          if (owner && orgRow) {
            const orgName = (orgRow as any).name ?? "your organization";
            await sendWelcomeEmail({
              to: owner.email,
              ownerName: owner.name,
              orgName,
              plan: planId,
            });
            // Notify support of new Sky Payroll subscription
            await sendWelcomeEmail({
              to: "support@skyhealthtech.ca",
              ownerName: `${owner.name} (${owner.email})`,
              orgName: `${orgName} — new Sky Payroll subscription (${planId})`,
              plan: planId,
            }).catch(() => {}); // non-fatal
          }
        } catch (emailErr) {
          console.error("[webhook] welcome email failed:", emailErr);
          // Non-fatal — subscription is already recorded
        }
        break;
      }

      // ── Subscription updated (upgrade/downgrade, trial→active, etc.) ──────
      case "customer.subscription.updated": {
        const sub = event.data.object as any;
        const planId = sub.metadata?.[PLAN_META_KEY];

        const { data: orgRow } = await supabase
          .from("organizations")
          .select("id")
          .eq("stripe_subscription_id", sub.id)
          .maybeSingle();

        const orgId = (orgRow as any)?.id ?? sub.metadata?.organization_id;
        if (!orgId) break;

        await supabase.from("organizations").update({
          ...(planId ? { plan: planId } : {}),
          plan_status: mapStatus(sub.status),
          stripe_subscription_id: sub.id,
          trial_ends_at: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
        }).eq("id", orgId);
        break;
      }

      // ── Subscription cancelled ────────────────────────────────────────────
      case "customer.subscription.deleted": {
        const sub = event.data.object as any;
        const orgId = sub.metadata?.organization_id;
        if (orgId) {
          await supabase.from("organizations").update({
            plan_status: "cancelled",
            stripe_subscription_id: null,
          }).eq("id", orgId);
        } else {
          await supabase.from("organizations").update({
            plan_status: "cancelled",
            stripe_subscription_id: null,
          }).eq("stripe_subscription_id", sub.id);
        }
        break;
      }

      // ── Payment failed ────────────────────────────────────────────────────
      case "invoice.payment_failed": {
        const invoice = event.data.object as any;
        const subId   = invoice.subscription;
        if (subId) {
          const sub = await stripe.subscriptions.retrieve(subId);
          const orgId = sub.metadata?.organization_id;
          await supabase.from("organizations").update({
            plan_status: "past_due",
          }).eq(orgId ? "id" : "stripe_subscription_id", orgId ?? subId);
        }
        break;
      }

      // ── Trial ending soon (Stripe fires this 3 days before trial_end) ─────
      case "customer.subscription.trial_will_end": {
        const sub = event.data.object as any;

        const { data: orgRow } = await supabase
          .from("organizations")
          .select("id, name, trial_ends_at")
          .eq("stripe_subscription_id", sub.id)
          .maybeSingle();

        if (!orgRow) break;

        try {
          const owner = await getOrgOwner(supabase, (orgRow as any).id);
          const trialEndsAt = sub.trial_end
            ? new Date(sub.trial_end * 1000)
            : new Date((orgRow as any).trial_ends_at);
          const daysLeft = Math.max(
            1,
            Math.ceil((trialEndsAt.getTime() - Date.now()) / 86_400_000)
          );

          if (owner) {
            await sendTrialEndingEmail({
              to: owner.email,
              ownerName: owner.name,
              orgName: (orgRow as any).name ?? "your organization",
              trialEndsAt,
              daysLeft,
            });
          }
        } catch (emailErr) {
          console.error("[webhook] trial ending email failed:", emailErr);
        }
        break;
      }

      // invoice.payment_succeeded — no referral action needed here any more;
      // the 30-day extension is applied immediately at checkout.session.completed
      case "invoice.payment_succeeded":
        break;

      // ── ACSS PaymentIntent — employer payroll debit ───────────────────────
      // These events fire when Stripe processes (or fails) a PAD debit created
      // by Sky Wire's /api/v1/collections/debit endpoint. We update the
      // employer_debits and pay_runs tables accordingly.
      case "payment_intent.succeeded": {
        const pi = event.data.object as any;
        // Only handle payroll debit PIs (Sky Wire stamps metadata on creation)
        if (pi.payment_method_types?.[0] !== "acss_debit") break;
        if (!pi.metadata?.sky_wire_collection_id && !pi.metadata?.employer_name) break;

        const stripePiId = pi.id;
        // Find the employer debit that used this PI
        const { data: debit } = await supabase
          .from("employer_debits")
          .select("id, pay_run_id, organization_id")
          .eq("stripe_pi_id", stripePiId)
          .maybeSingle();

        if (debit) {
          await supabase
            .from("employer_debits")
            .update({ status: "collected", collected_at: new Date().toISOString() })
            .eq("id", debit.id);

          // Advance pay run status and auto-disburse to employees
          await supabase
            .from("pay_runs")
            .update({ payment_status: "processing" })
            .eq("id", debit.pay_run_id);

          // Auto-generate CPA EFT file + email to org owner
          try {
            await executeEmployeeDisbursement(debit.pay_run_id, debit.organization_id, supabase);
          } catch (disburseErr) {
            console.error("[webhook] executeEmployeeDisbursement failed:", disburseErr);
            // Non-fatal: org owner can still download EFT file from dashboard
          }
        }
        break;
      }

      case "payment_intent.payment_failed": {
        const pi = event.data.object as any;
        if (pi.payment_method_types?.[0] !== "acss_debit") break;

        const stripePiId = pi.id;
        const failureMessage = pi.last_payment_error?.message ?? "Employer bank debit failed.";

        const { data: debit } = await supabase
          .from("employer_debits")
          .select("id, pay_run_id")
          .eq("stripe_pi_id", stripePiId)
          .maybeSingle();

        if (debit) {
          await supabase
            .from("employer_debits")
            .update({ status: "failed", error_message: failureMessage })
            .eq("id", debit.id);

          await supabase
            .from("pay_runs")
            .update({ payment_status: "debit_failed" })
            .eq("id", debit.pay_run_id);
        }
        break;
      }

      case "payment_intent.requires_action": {
        const pi = event.data.object as any;
        if (pi.payment_method_types?.[0] !== "acss_debit") break;
        // Nothing to change in DB — the employer_debits record is already
        // in "processing" with payment_status "requires_verification".
        // This event is informational; the employer completes verification via
        // Stripe-hosted page when they click the link in the verification banner.
        console.info("[webhook] ACSS requires_action for PI:", pi.id);
        break;
      }

      default:
        // Unhandled event — return 200 so Stripe doesn't retry
        break;
    }
  } catch (err: any) {
    console.error("[webhook] handler error:", err);
    // Return 200 anyway — Stripe will retry on 5xx
    return NextResponse.json({ received: true, warning: err.message });
  }

  return NextResponse.json({ received: true });
}

/* ── Referral extension: add 30 free days to both orgs at checkout ───────────
 *
 * Applied immediately when a referred org completes checkout, not on the
 * first paid invoice. Both the referred org and the referrer get their
 * trial_end extended by 30 days. If the referrer is already past trial
 * (active subscription), their current_period_end is extended instead via
 * a Stripe trial extension on the subscription.
 */
async function applyReferralExtension(
  supabase: ReturnType<typeof adminClient>,
  referredOrgId: string,
  referredSub: Stripe.Subscription
) {
  // Check for a pending referral on this org
  const { data: referral } = await supabase
    .from("referrals")
    .select("id, referrer_org_id, status")
    .eq("referred_org_id", referredOrgId)
    .eq("status", "pending")
    .maybeSingle();

  if (!referral) return; // Not a referred org — nothing to do

  const THIRTY_DAYS_SEC = 30 * 24 * 60 * 60;

  // Extend the referred org's trial by 30 days
  const referredTrialEnd = referredSub.trial_end ?? Math.floor(Date.now() / 1000);
  const newReferredTrialEnd = referredTrialEnd + THIRTY_DAYS_SEC;
  await stripe.subscriptions.update(referredSub.id, {
    trial_end: newReferredTrialEnd,
  });
  await supabase
    .from("organizations")
    .update({ trial_ends_at: new Date(newReferredTrialEnd * 1000).toISOString() })
    .eq("id", referredOrgId);

  // Extend the referrer's subscription by 30 days
  const { data: referrerOrg } = await supabase
    .from("organizations")
    .select("stripe_subscription_id, plan_status, trial_ends_at")
    .eq("id", referral.referrer_org_id)
    .maybeSingle();

  if ((referrerOrg as any)?.stripe_subscription_id) {
    try {
      const referrerSub = await stripe.subscriptions.retrieve(
        (referrerOrg as any).stripe_subscription_id
      );
      // Use trial_end if still trialing, or current_period_end if active
      const referrerBase =
        referrerSub.trial_end ?? referrerSub.current_period_end ?? Math.floor(Date.now() / 1000);
      const newReferrerTrialEnd = referrerBase + THIRTY_DAYS_SEC;

      if (referrerSub.status === "trialing") {
        await stripe.subscriptions.update(referrerSub.id, {
          trial_end: newReferrerTrialEnd,
        });
        await supabase
          .from("organizations")
          .update({ trial_ends_at: new Date(newReferrerTrialEnd * 1000).toISOString() })
          .eq("id", referral.referrer_org_id);
      } else {
        // Active subscription — add 30 days via a trial period extension
        await stripe.subscriptions.update(referrerSub.id, {
          trial_end: newReferrerTrialEnd,
          proration_behavior: "none",
        });
      }
    } catch (err) {
      console.error("[referral] failed to extend referrer subscription:", err);
    }
  }

  // Mark referral as credited
  await supabase
    .from("referrals")
    .update({ status: "credited", credited_at: new Date().toISOString() })
    .eq("id", referral.id);

  console.log(
    `[referral] extended 30 days: referred org ${referredOrgId}, referrer ${referral.referrer_org_id}`
  );
}
