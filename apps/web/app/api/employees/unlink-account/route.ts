import { NextRequest, NextResponse } from "next/server";
import { requireCurrentOrg } from "../../../../lib/dal";
import { createClient } from "../../../../lib/supabase/server";

/**
 * POST /api/employees/unlink-account
 * Body: { employee_id: string }
 *
 * Clears the user_id on the given employee record so the wrong-account
 * linkage can be corrected. Owner / admin only.
 */
export async function POST(req: NextRequest) {
  try {
    const org = await requireCurrentOrg();
    if (org.role !== "owner" && org.role !== "admin") {
      return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 });
    }

    const { employee_id } = await req.json();
    if (!employee_id) {
      return NextResponse.json({ error: "employee_id is required" }, { status: 400 });
    }

    const supabase = await createClient();

    // Verify the employee belongs to this org
    const { data: employee } = await supabase
      .from("employees")
      .select("id, organization_id, first_name, last_name")
      .eq("id", employee_id)
      .eq("organization_id", org.organizationId)
      .maybeSingle();

    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const { error } = await supabase
      .from("employees")
      .update({ user_id: null })
      .eq("id", employee_id)
      .eq("organization_id", org.organizationId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? "Server error" }, { status: 500 });
  }
}
