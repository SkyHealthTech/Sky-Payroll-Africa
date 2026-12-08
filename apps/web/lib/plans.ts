// Plan definitions — no server-side imports, safe for client components.
// Monthly and annual prices live in Stripe as separate Price objects.
// Annual prices represent the full year billed at once (~17% savings).

export const PLANS = [
  {
    id:        "starter" as const,
    label:     "Starter",
    employees: "Up to 5 employees",
    monthly: { price: 7.50,  priceEnvKey: "STRIPE_PRICE_STARTER" },
    annual:  { price: 75.00, priceEnvKey: "STRIPE_PRICE_STARTER_ANNUAL" },
  },
  {
    id:        "growth" as const,
    label:     "Growth",
    employees: "Up to 20 employees",
    monthly: { price: 24.00,  priceEnvKey: "STRIPE_PRICE_GROWTH" },
    annual:  { price: 240.00, priceEnvKey: "STRIPE_PRICE_GROWTH_ANNUAL" },
  },
  {
    id:        "scale" as const,
    label:     "Scale",
    employees: "Unlimited employees",
    monthly: { price: 49.00,  priceEnvKey: "STRIPE_PRICE_SCALE" },
    annual:  { price: 490.00, priceEnvKey: "STRIPE_PRICE_SCALE_ANNUAL" },
  },
] as const;

export type PlanId           = (typeof PLANS)[number]["id"];
export type BillingInterval  = "monthly" | "annual";

/** Monthly-equivalent price for display (annual price / 12, rounded to 2dp) */
export function monthlyEquivalent(planId: PlanId, billing: BillingInterval): number {
  const plan = PLANS.find((p) => p.id === planId)!;
  return billing === "annual"
    ? Math.round((plan.annual.price / 12) * 100) / 100
    : plan.monthly.price;
}
