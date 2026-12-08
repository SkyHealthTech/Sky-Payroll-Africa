import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "./supabase/server";

/**
 * Data Access Layer — the one place session verification and
 * organization lookup happen. Server Components, Server Actions, and
 * Route Handlers should all go through this rather than querying
 * Supabase auth directly, so an authorization bug can't hide in a page
 * component nobody thought to check.
 *
 * `cache()` memoizes within a single render pass, so calling this from
 * both a layout and a page it wraps costs one round trip, not two.
 */
export const verifySession = cache(async () => {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/login");
  }

  return { userId: user.id, email: user.email };
});

export type PlanStatus = "trialing" | "active" | "past_due" | "paused" | "cancelled" | null;

export interface CurrentOrg {
  organizationId: string;
  role: "owner" | "admin" | "bookkeeper" | "employee";
  organizationName: string;
  payFrequency: "weekly" | "biweekly" | "semimonthly" | "monthly";
  vacationRate: number;
  remitterType: "regular" | "threshold_1" | "threshold_2";
  /** Subscription state synced from Stripe via webhook */
  planStatus: PlanStatus;
  trialEndsAt: string | null;
  stripeSubscriptionId: string | null;
}

export interface OrgSummary {
  organizationId: string;
  organizationName: string;
  role: CurrentOrg["role"];
}

/** All organizations this user belongs to. */
export const getOrgs = cache(async (): Promise<OrgSummary[]> => {
  const session = await verifySession();
  const supabase = await createClient();
  const { data } = await supabase
    .from("memberships")
    .select("organization_id, role, organizations ( name )")
    .eq("user_id", session.userId);

  if (!data) return [];

  return data.map((row) => {
    const org = Array.isArray(row.organizations) ? row.organizations[0] : row.organizations;
    return {
      organizationId: row.organization_id,
      organizationName: org?.name ?? "Untitled",
      role: row.role as CurrentOrg["role"],
    };
  });
});

/**
 * The active organization for the current user.
 * Reads `sp_active_org` cookie to support multi-company switching.
 * Falls back to the first membership if no cookie is set.
 */
export const getCurrentOrg = cache(async (): Promise<CurrentOrg | null> => {
  const session = await verifySession();
  const supabase = await createClient();
  const cookieStore = await cookies();
  const activeOrgId = cookieStore.get("sp_active_org")?.value;

  const query = supabase
    .from("memberships")
    .select("organization_id, role, organizations ( name, pay_frequency, vacation_rate, remitter_type, plan_status, trial_ends_at, stripe_subscription_id )")
    .eq("user_id", session.userId);

  // If a specific org is pinned, filter to it; otherwise grab the first.
  const { data, error } = activeOrgId
    ? await query.eq("organization_id", activeOrgId).maybeSingle()
    : await query.limit(1).maybeSingle();

  if (error || !data) return null;

  const org = Array.isArray(data.organizations) ? data.organizations[0] : data.organizations;

  return {
    organizationId: data.organization_id,
    role: data.role as CurrentOrg["role"],
    organizationName: org?.name ?? "Untitled organization",
    payFrequency: (org?.pay_frequency ?? "biweekly") as CurrentOrg["payFrequency"],
    vacationRate: Number(org?.vacation_rate ?? 4),
    remitterType: (org?.remitter_type ?? "regular") as CurrentOrg["remitterType"],
    planStatus: (org?.plan_status ?? null) as PlanStatus,
    trialEndsAt: org?.trial_ends_at ?? null,
    stripeSubscriptionId: org?.stripe_subscription_id ?? null,
  };
});

/** Like getCurrentOrg(), but redirects to onboarding instead of returning null. */
export async function requireCurrentOrg(): Promise<CurrentOrg> {
  const org = await getCurrentOrg();
  if (!org) redirect("/onboarding");
  return org;
}
