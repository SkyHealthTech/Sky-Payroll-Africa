"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createClient } from "../supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { requireCurrentOrg, verifySession } from "../dal";
import { FieldEncryptionError, encryptField } from "../crypto/field-encryption";
import { encryptBankColumns } from "../sensitive-fields";
import { sendPreviewWelcomeEmail, sendSignupNotification } from "../email";

const ENCRYPTION_UNAVAILABLE_MESSAGE =
  "Banking information could not be encrypted because the server's PAYROLL_ENCRYPTION_KEY is missing or invalid. " +
  "Nothing was saved. Ask an administrator to configure it (see docs/field-encryption.md).";

function encryptionError(error: unknown): { error: string } {
  console.error(
    "[organization] sensitive field encryption failed:",
    error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
  );
  return { error: ENCRYPTION_UNAVAILABLE_MESSAGE };
}

function adminClient() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

export interface OrgFormState {
  error?: string;
  success?: boolean;
}

export async function createOrganization(_prevState: OrgFormState, formData: FormData): Promise<OrgFormState> {
  const session = await verifySession(); // redirects to /login if not authenticated

  const name = String(formData.get("name") ?? "").trim();
  const defaultProvince = String(formData.get("default_province") ?? "ON");
  const payFrequency = String(formData.get("pay_frequency") ?? "biweekly");
  const referralCode = String(formData.get("referral_code") ?? "").trim().toUpperCase();

  if (!name) {
    return { error: "Give your business a name." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_organization", {
    org_name: name,
    org_default_province: defaultProvince,
    org_pay_frequency: payFrequency,
  });

  if (error) {
    return { error: error.message };
  }

  // Set 5-day local preview trial on the new org (non-fatal)
  try {
    const admin = adminClient();
    const { data: newMembership } = await admin
      .from("memberships")
      .select("organization_id")
      .eq("user_id", session.userId)
      .eq("role", "owner")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (newMembership?.organization_id) {
      const previewEndsAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
      await admin.from("organizations").update({
        plan_status: "trialing",
        trial_ends_at: previewEndsAt,
      }).eq("id", newMembership.organization_id);

      // Direct signup never reaches /auth/callback on the admin fast path, so
      // the welcome + internal notification belong at organization creation.
      if (session.email) {
        const ownerName = session.email.split("@")[0] || "there";
        // Await the sends. A void promise can be cut off when the server
        // action redirects, which is how welcome/internal mail went missing.
        const sent = await Promise.allSettled([
          sendPreviewWelcomeEmail({
            to: session.email,
            ownerName,
            orgName: name,
            previewEndsAt,
          }),
          sendSignupNotification(session.email, name),
        ]);
        for (const result of sent) {
          if (result.status === "rejected") {
            console.error("[createOrganization] signup email failed:", result.reason);
          }
        }
      }
    }
  } catch (trialErr) {
    console.error("[createOrganization] trial setup failed (non-fatal):", trialErr);
  }

  // If a referral code was provided, record the referral (non-fatal)
  if (referralCode && referralCode.length === 6) {
    try {
      const admin = adminClient();

      // Find the newly created org for this user
      const { data: membership } = await admin
        .from("memberships")
        .select("organization_id")
        .eq("user_id", session.userId)
        .eq("role", "owner")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (membership?.organization_id) {
        const newOrgId = membership.organization_id;

        // Find the referrer org
        const { data: referrer } = await admin
          .from("organizations")
          .select("id")
          .eq("referral_code", referralCode)
          .maybeSingle();

        if (referrer && referrer.id !== newOrgId) {
          // Mark new org as referred
          await admin
            .from("organizations")
            .update({ referred_by: referrer.id })
            .eq("id", newOrgId);

          // Insert referral record
          await admin.from("referrals").upsert(
            {
              referrer_org_id: referrer.id,
              referred_org_id: newOrgId,
              referral_code: referralCode,
              status: "pending",
            },
            { onConflict: "referred_org_id" }
          );
        }
      }
    } catch (refErr) {
      console.error("[createOrganization] referral record failed (non-fatal):", refErr);
    }
  }

  revalidatePath("/dashboard");
  redirect("/dashboard");
}

/** Switch active company — sets sp_active_org cookie and redirects to dashboard. */
export async function switchOrg(formData: FormData): Promise<void> {
  const orgId = String(formData.get("org_id") ?? "").trim();
  if (!orgId) redirect("/dashboard");

  // Verify user actually belongs to this org
  const session = await verifySession();
  const supabase = await createClient();
  const { data } = await supabase
    .from("memberships")
    .select("organization_id")
    .eq("user_id", session.userId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (data) {
    const cookieStore = await cookies();
    cookieStore.set("sp_active_org", orgId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365, // 1 year
    });
  }

  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export interface RemitterTypeFormState {
  error?: string;
}

/**
 * Owner/admin only -- RLS (organizations_update) enforces this too, so a
 * bookkeeper or employee posting here directly would just get a silent
 * no-op update, not a bypass.
 */
export async function updateRemitterType(
  _prevState: RemitterTypeFormState,
  formData: FormData,
): Promise<RemitterTypeFormState> {
  const org = await requireCurrentOrg();
  if (org.role !== "owner" && org.role !== "admin") {
    return { error: "Only an owner or admin can change this." };
  }

  const remitterType = String(formData.get("remitter_type") ?? "");
  if (!["regular", "threshold_1", "threshold_2"].includes(remitterType)) {
    return { error: "Pick one of the listed remitter types." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organizations")
    .update({ remitter_type: remitterType })
    .eq("id", org.organizationId);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/remittances");
  return {};
}

export async function updatePayFrequency(
  _prevState: RemitterTypeFormState,
  formData: FormData,
): Promise<RemitterTypeFormState> {
  const org = await requireCurrentOrg();
  if (org.role !== "owner" && org.role !== "admin") {
    return { error: "Only an owner or admin can change this." };
  }

  const payFrequency = String(formData.get("pay_frequency") ?? "");
  if (!["weekly", "biweekly", "semimonthly", "monthly"].includes(payFrequency)) {
    return { error: "Pick one of the listed frequencies." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organizations")
    .update({ pay_frequency: payFrequency })
    .eq("id", org.organizationId);

  if (error) return { error: error.message };

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/payroll");
  return {};
}

export interface EftFormState {
  error?: string;
  success?: boolean;
}

export async function updateEftSettings(
  _prevState: EftFormState,
  formData: FormData,
): Promise<EftFormState> {
  const org = await requireCurrentOrg();
  if (org.role !== "owner" && org.role !== "admin") {
    return { error: "Only an owner or admin can change this." };
  }

  const institution = String(formData.get("eft_institution") ?? "").trim();
  const transit = String(formData.get("eft_transit") ?? "").trim();
  const account = String(formData.get("eft_account") ?? "").trim();
  const shortName = String(formData.get("eft_short_name") ?? "").trim();

  if (institution && !/^\d{3}$/.test(institution)) {
    return { error: "Institution number must be exactly 3 digits." };
  }
  if (transit && !/^\d{5}$/.test(transit)) {
    return { error: "Transit number must be exactly 5 digits." };
  }
  if (account && !/^\d{1,12}$/.test(account)) {
    return { error: "Account number must be 1–12 digits." };
  }
  if (shortName.length > 15) {
    return { error: "Short name must be 15 characters or fewer." };
  }

  // Institution / transit / account are encrypted at rest. eft_short_name is
  // not sensitive (it is printed on employee bank statements).
  let bankColumns;
  try {
    bankColumns = encryptBankColumns({
      institution: institution || null,
      transit: transit || null,
      account: account || null,
    });
  } catch (error) {
    return encryptionError(error);
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organizations")
    .update({
      ...bankColumns,
      eft_short_name: shortName || null,
    })
    .eq("id", org.organizationId);

  if (error) return { error: error.message };

  revalidatePath("/dashboard/settings");
  return { success: true };
}

export async function updateCraPayrollAccount(
  _prevState: OrgFormState,
  formData: FormData,
): Promise<OrgFormState> {
  const org = await requireCurrentOrg();
  if (org.role !== "owner" && org.role !== "admin") {
    return { error: "Only an owner or admin can change this." };
  }

  // CRA payroll account format: 9-digit BN + space + RP + 4 digits
  // e.g. "123456789 RP0001"
  const raw = String(formData.get("cra_payroll_account") ?? "").trim();
  if (raw && !/^\d{9}\s?RP\d{4}$/i.test(raw)) {
    return { error: "Use the format: 123456789 RP0001 (9-digit BN, space, RP, 4 digits)." };
  }

  // This is a filing identifier (not a personal SIN), but it is still stored
  // encrypted so a database dump cannot be used to impersonate the employer
  // at CRA. Reads decrypt it in the settings/remittance screens.
  let encryptedAccount: string | null;
  try {
    encryptedAccount = encryptField(raw || null);
  } catch (error) {
    return encryptionError(error);
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organizations")
    .update({ cra_payroll_account: encryptedAccount })
    .eq("id", org.organizationId);

  if (error) return { error: error.message };

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/remittances");
  return { success: true };
}

export async function updateBusinessName(
  _prevState: OrgFormState,
  formData: FormData,
): Promise<OrgFormState> {
  const org = await requireCurrentOrg();
  if (org.role !== "owner") {
    return { error: "Only the owner can change the business name." };
  }

  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Business name can't be blank." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("organizations")
    .update({ name })
    .eq("id", org.organizationId);

  if (error) return { error: error.message };

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/settings");
  return { success: true };
}

export interface GeoFenceFormState {
  error?: string;
  success?: boolean;
}

export async function updateGeoFence(
  _prevState: GeoFenceFormState,
  formData: FormData,
): Promise<GeoFenceFormState> {
  const org = await requireCurrentOrg();
  if (org.role !== "owner" && org.role !== "admin") {
    return { error: "Only owners and admins can change geofence settings." };
  }

  const enabled = formData.get("geo_fence_enabled") === "1";
  const latRaw  = String(formData.get("geo_fence_lat") ?? "").trim();
  const lngRaw  = String(formData.get("geo_fence_lng") ?? "").trim();
  const radius  = Math.max(50, Math.min(5000, Number(formData.get("geo_fence_radius_m") ?? 200)));

  if (enabled) {
    const lat = parseFloat(latRaw);
    const lng = parseFloat(lngRaw);
    if (isNaN(lat) || isNaN(lng)) {
      return { error: "Please set a valid location before enabling the geofence." };
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return { error: "Location coordinates are out of range." };
    }
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organizations")
    .update({
      geo_fence_enabled:  enabled,
      geo_fence_lat:      latRaw  ? parseFloat(latRaw)  : null,
      geo_fence_lng:      lngRaw  ? parseFloat(lngRaw)  : null,
      geo_fence_radius_m: radius,
    })
    .eq("id", org.organizationId);

  if (error) return { error: error.message };

  revalidatePath("/dashboard/settings");
  return { success: true };
}

// ── Sky Wire integration settings ────────────────────────────────────────────

export type SkyWireFormState = { error?: string; success?: boolean };

export async function updateSkyWireSettings(
  _prev: SkyWireFormState,
  formData: FormData,
): Promise<SkyWireFormState> {
  const org = await requireCurrentOrg();
  if (org.role !== "owner" && org.role !== "admin") {
    return { error: "Only an owner or admin can update Sky Wire settings." };
  }

  const apiKey   = String(formData.get("skywire_api_key") ?? "").trim();
  const endpoint = String(formData.get("skywire_endpoint") ?? "https://wire.skyhealthtech.ca").trim();

  if (apiKey && !apiKey.startsWith("sw_")) {
    return { error: "Invalid API key format. Sky Wire keys start with sw_live_..." };
  }

  const supabase = await createClient();
  const updates: Record<string, string> = { skywire_endpoint: endpoint };
  if (apiKey) updates.skywire_api_key = apiKey; // only update if provided (blank = keep existing)

  const { error } = await supabase
    .from("organizations")
    .update(updates)
    .eq("id", org.organizationId);

  if (error) return { error: error.message };

  revalidatePath("/dashboard/settings");
  return { success: true };
}
