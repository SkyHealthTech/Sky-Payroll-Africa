"use server";

import { headers } from "next/headers";
import { createClient } from "../supabase/server";
import { createAdminClient } from "../supabase/admin";
import { requireCurrentOrg } from "../dal";
import { sendInviteEmail } from "../email";

async function siteOrigin(): Promise<string> {
  const hdrs = await headers();
  const host = hdrs.get("host");
  const proto = hdrs.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : "http://localhost:3000";
}

/**
 * Create a single-use invite link for a given employee AND email it directly
 * to their stored email address via Resend.
 *
 * The link expires in 7 days. Calling this again generates a fresh token
 * (the old one is NOT revoked).
 */
export async function generateInvite(
  employeeId: string
): Promise<{ sent: boolean; email: string | null; emailError?: string } | { error: string }> {
  const org = await requireCurrentOrg();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  // Look up the employee to get their email + name
  const { data: employee } = await supabase
    .from("employees")
    .select("email, first_name, last_name")
    .eq("id", employeeId)
    .eq("organization_id", org.organizationId)
    .maybeSingle();

  if (!employee) return { error: "Employee not found" };

  // Create the invite token
  const { data, error } = await supabase
    .from("organization_invites")
    .insert({
      organization_id: org.organizationId,
      employee_id: employeeId,
      role: "employee",
      created_by: user.id,
    })
    .select("token")
    .single();

  if (error || !data) {
    return { error: error?.message ?? "Failed to create invite" };
  }

  const origin = await siteOrigin();
  const inviteUrl = `${origin}/join?token=${data.token}`;
  const employeeEmail = employee.email ?? null;
  const employeeName = `${employee.first_name} ${employee.last_name}`.trim();

  // Send the invite email if we have an address
  if (employeeEmail) {
    // Look up the inviter's name (best-effort — don't fail if unavailable)
    const { data: profile } = await supabase
      .from("employees")
      .select("first_name, last_name")
      .eq("organization_id", org.organizationId)
      .eq("user_id", user.id)
      .maybeSingle();

    const inviterName =
      profile
        ? `${profile.first_name} ${profile.last_name}`.trim()
        : org.organizationName;

    try {
      await sendInviteEmail({
        to: employeeEmail,
        employeeName,
        orgName: org.organizationName,
        inviterName,
        inviteUrl,
      });
    } catch (emailErr) {
      // Email failure is non-fatal — the invite token is still valid.
      // Surface the actual Resend error so the admin can diagnose it
      // (common causes: RESEND_API_KEY not set, domain not verified).
      const msg = emailErr instanceof Error ? emailErr.message : String(emailErr);
      console.error("[invite] email send failed:", msg);
      return { sent: false, email: employeeEmail, emailError: msg };
    }

    return { sent: true, email: employeeEmail };
  }

  // Employee has no email on file — return the URL so the caller can share it
  return { sent: false, email: null };
}

/**
 * Delete (revoke) an invite by its row id.
 * Only org owners/admins can do this (enforced by RLS).
 */
export async function revokeInvite(inviteId: string): Promise<void> {
  const supabase = await createClient();
  await supabase.from("organization_invites").delete().eq("id", inviteId);
}

/**
 * Redeem the invite identified by `token` for the currently logged-in user.
 * Adds them to `memberships` and marks the invite used.
 */
export async function redeemInvite(
  token: string
): Promise<{ error?: string }> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  // Fetch the invite (public SELECT policy allows this without auth)
  const { data: invite, error: fetchErr } = await supabase
    .from("organization_invites")
    .select("id, organization_id, role, used_at, expires_at, employee_id")
    .eq("token", token)
    .single();

  if (fetchErr || !invite) return { error: "Invite not found or expired." };
  if (invite.used_at) return { error: "This invite has already been used." };
  if (new Date(invite.expires_at) < new Date())
    return { error: "This invite link has expired." };

  // Join the organization — use the admin client so RLS never blocks a brand-new
  // user who has no existing membership from inserting their first row.
  const admin = createAdminClient();
  const { error: memberErr } = await admin.from("memberships").upsert(
    {
      organization_id: invite.organization_id,
      user_id: user.id,
      role: invite.role,
    },
    { onConflict: "organization_id,user_id" }
  );
  if (memberErr) {
    console.error("[redeemInvite] membership upsert failed:", memberErr.message);
    return { error: "Could not join the organization: " + memberErr.message };
  }

  // Link the employee record to this user account (so time tracking / self-service works).
  // Must use the admin client — the employees_update RLS policy only allows owner/admin/
  // bookkeeper roles, so a freshly-joined employee-role user is blocked with the regular client.
  if (invite.employee_id) {
    const { error: empErr } = await admin
      .from("employees")
      .update({ user_id: user.id })
      .eq("id", invite.employee_id)
      .eq("organization_id", invite.organization_id);
    if (empErr) console.error("[redeemInvite] employee link failed:", empErr.message);
  }

  // Mark the invite used — authenticated-user RLS policy allows this
  await admin
    .from("organization_invites")
    .update({ used_at: new Date().toISOString(), used_by: user.id })
    .eq("id", invite.id);

  return {};
}
