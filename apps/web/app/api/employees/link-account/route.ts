import { NextRequest, NextResponse } from "next/server";
import { requireCurrentOrg } from "../../../../lib/dal";
import { createClient } from "../../../../lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export async function POST(req: NextRequest) {
  try {
    const org = await requireCurrentOrg();
    if (org.role !== "owner" && org.role !== "admin") {
      return NextResponse.json({ error: "Only owners and admins can link accounts." }, { status: 403 });
    }

    const { employee_id, email } = await req.json();
    if (!employee_id || !email) {
      return NextResponse.json({ error: "employee_id and email are required." }, { status: 400 });
    }

    // Verify employee belongs to this org
    const supabase = await createClient();
    const { data: emp } = await supabase
      .from("employees")
      .select("id")
      .eq("id", employee_id)
      .eq("organization_id", org.organizationId)
      .maybeSingle();
    if (!emp) return NextResponse.json({ error: "Employee not found." }, { status: 404 });

    // Look up user by email using service role (auth.users is not RLS-accessible otherwise)
    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );
    const { data: { users }, error: listErr } = await admin.auth.admin.listUsers({ perPage: 50000 });
    if (listErr) return NextResponse.json({ error: "Could not search users." }, { status: 500 });
    const match = users?.find((u) => u.email === email) ?? null;

    if (!match) {
      return NextResponse.json({
        error: `No Sky Payroll account found for ${email}. Ask the employee to sign up first.`,
      }, { status: 404 });
    }

    // Link the user_id to the employee record
    const { error: updateErr } = await supabase
      .from("employees")
      .update({ user_id: match.id })
      .eq("id", employee_id);

    if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
