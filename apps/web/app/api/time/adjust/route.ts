import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "../../../../lib/supabase/server";
import { requireCurrentOrg } from "../../../../lib/dal";

/**
 * POST /api/time/adjust
 *
 * Allows owners and admins to override the recorded hours on a completed
 * time entry (either up or down) and leave a mandatory note explaining why.
 *
 * The original clocked_in_at / clocked_out_at / total_minutes values are
 * preserved for audit. The pay run picks up COALESCE(adjusted_minutes, total_minutes)
 * when building hourly pay, so the stub reflects what was actually paid.
 *
 * Body: { entry_id: string, adjusted_minutes: number, adjustment_note: string }
 */
export async function POST(req: NextRequest) {
  const org = await requireCurrentOrg();
  if (org.role !== "owner" && org.role !== "admin") {
    return NextResponse.json({ error: "Only owners and admins can adjust time entries." }, { status: 403 });
  }

  const { entry_id, adjusted_minutes, adjustment_note } = await req.json();

  if (!entry_id) {
    return NextResponse.json({ error: "entry_id is required." }, { status: 400 });
  }
  if (typeof adjusted_minutes !== "number" || adjusted_minutes < 0) {
    return NextResponse.json({ error: "adjusted_minutes must be a non-negative number." }, { status: 400 });
  }
  if (!adjustment_note?.trim()) {
    return NextResponse.json({ error: "A note explaining the adjustment is required." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from("time_entries")
    .update({
      adjusted_minutes: Math.round(adjusted_minutes),
      adjustment_note: adjustment_note.trim(),
      adjusted_by: user?.id ?? null,
    })
    .eq("id", entry_id)
    .eq("organization_id", org.organizationId)
    .not("clocked_out_at", "is", null)   // can only adjust completed entries
    .select("id, adjusted_minutes, adjustment_note")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Entry not found or not yet clocked out." }, { status: 404 });
  }

  revalidatePath("/dashboard/time");
  revalidatePath("/dashboard");
  revalidatePath("/employee/time");
  revalidatePath("/employee");
  return NextResponse.json({ ok: true, entry: data });
}
