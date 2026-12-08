// Server-only Stripe client — never import from client components.
// For plan definitions usable in client components, import from ./plans instead.
import "server-only";
import Stripe from "stripe";
import { PLANS, type PlanId, type BillingInterval } from "./plans";

export { PLANS, monthlyEquivalent, type PlanId, type BillingInterval } from "./plans";

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

export function getPriceId(planId: PlanId, billing: BillingInterval = "monthly"): string {
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) throw new Error(`Unknown plan: ${planId}`);
  const envKey = billing === "annual" ? plan.annual.priceEnvKey : plan.monthly.priceEnvKey;
  const priceId = process.env[envKey];
  if (!priceId) throw new Error(`Missing env var: ${envKey}`);
  return priceId;
}
