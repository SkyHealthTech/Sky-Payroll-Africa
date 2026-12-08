/**
 * GET  /api/referral/code  — fetch or lazily create the org's referral code
 * POST /api/referral/code  — validate a referral code (called during signup)
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

function adminClient() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

/** Unambiguous 6-char code — no I/O/0/1 */
function generateCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () =>
    chars[Math.floor(Math.random() * chars.length)]
  ).join("");
}

// ── GET — fetch or create this org's referral code ───────────────────────────
export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const admin = adminClient();

  // Find the org where this user is owner
  const { data: membership } = await admin
    .from("memberships")
    .select("organization_id")
    .eq("user_id", user.id)
    .eq("role", "owner")
    .maybeSingle();

  if (!membership) {
    return NextResponse.json({ error: "No owner org found" }, { status: 404 });
  }

  const orgId = membership.organization_id;

  const { data: org } = await admin
    .from("organizations")
    .select("id, name, referral_code")
    .eq("id", orgId)
    .maybeSingle();

  if (!org) {
    return NextResponse.json({ error: "Org not found" }, { status: 404 });
  }

  if (org.referral_code) {
    return NextResponse.json({ code: org.referral_code, orgName: org.name });
  }

  // Lazily generate a unique code
  let code = "";
  for (let i = 0; i < 5; i++) {
    code = generateCode();
    const { data: clash } = await admin
      .from("organizations")
      .select("id")
      .eq("referral_code", code)
      .maybeSingle();
    if (!clash) break;
  }

  const { error: updateErr } = await admin
    .from("organizations")
    .update({ referral_code: code })
    .eq("id", orgId);

  if (updateErr) {
    return NextResponse.json({ error: "Could not generate code" }, { status: 500 });
  }

  return NextResponse.json({ code, orgName: org.name });
}

// ── POST — validate a code (called during signup before account creation) ────
export async function POST(req: NextRequest) {
  const body = await req.json();
  const code: string = (body.code ?? "").trim().toUpperCase();

  if (!code || code.length !== 6) {
    return NextResponse.json({ valid: false, error: "Invalid code format" });
  }

  const admin = adminClient();
  const { data: org } = await admin
    .from("organizations")
    .select("id, name")
    .eq("referral_code", code)
    .maybeSingle();

  if (!org) {
    return NextResponse.json({ valid: false, error: "Code not found" });
  }

  return NextResponse.json({ valid: true, referrerName: org.name });
}
